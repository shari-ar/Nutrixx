import {
  completeNextMealOutcome,
  initialNextMealCheckpoint,
  NEXT_MEAL_WORKER_LIMIT_MS,
  type NextMealAttemptV1,
  type NextMealOutcomeCheckpointV1,
  type NextMealOutcomeV1,
} from './next-meal-outcome';

import type {
  NextMealIntentionV1,
  NextMealRankingChunkHintsV1,
} from './browser-planning-core';
import type { NextMealDisplaySnapshotV1 } from './next-meal-display-cache';
import type { DeclaredInventoryItemV1 } from './next-meal-input';
import type {
  NextMealCandidateExplanationV1,
  PlanningCalibrationReportV1,
} from '@nutrixx/optimizer-engine';
import type { StartingProfileV1 } from '@nutrixx/user-context';

export type NextMealPreparationRequestV1 =
  | {
      readonly kind: 'LOCAL_RECOMMENDATION';
      readonly attempt: NextMealAttemptV1;
      readonly profile: StartingProfileV1;
      readonly inventory: readonly DeclaredInventoryItemV1[] | null;
      readonly inventoryRevision?: number;
      readonly rankingChunkHints?: NextMealRankingChunkHintsV1;
    }
  | { readonly kind: 'LOCAL_LOAD'; readonly profile: StartingProfileV1 }
  | { readonly kind: 'LOCAL_CALIBRATION'; readonly profile: StartingProfileV1 }
  | {
      readonly kind: 'LOCAL_EXPLANATION';
      readonly profile: StartingProfileV1;
      readonly runId: string;
      readonly candidateKey: string;
    }
  | {
      readonly kind: 'LOCAL_SELECT';
      readonly profile: StartingProfileV1;
      readonly runId: string;
      readonly candidateKey: string;
    };

export interface NextMealPreparationProgressV1 {
  readonly status: 'PROGRESS';
  readonly stage:
    | 'clearing-prior-run'
    | 'loading-planning-inputs'
    | 'ranking-catalog'
    | 'classifying-catalog'
    | 'scoring-catalog'
    | 'solving-shadow-milp'
    | 'saving-recommendation'
    | 'publishing-recommendation'
    | 'validating-selection'
    | 'saving-selection'
    | 'preparing-meal-form';
  readonly message: string;
  readonly processed?: number;
  readonly total?: number;
  readonly recommendedChunkSize?: number;
}

export type NextMealPreparationResultV1 =
  | {
      readonly status: 'RECOMMENDATION';
      readonly result: NextMealOutcomeV1;
    }
  | {
      readonly status: 'SNAPSHOT';
      readonly snapshot: NextMealDisplaySnapshotV1;
    }
  | {
      readonly status: 'CALIBRATION';
      readonly report: PlanningCalibrationReportV1;
    }
  | {
      readonly status: 'EXPLANATION';
      readonly explanation: NextMealCandidateExplanationV1;
    }
  | {
      readonly status: 'SELECTION';
      readonly intention: NextMealIntentionV1;
    }
  | { readonly status: 'FAILED'; readonly reasonCode: string };

export type NextMealPreparationMessageV1 =
  | NextMealPreparationProgressV1
  | { readonly status: 'PUBLISH' }
  | {
      readonly status: 'CHECKPOINT';
      readonly checkpoint: NextMealOutcomeCheckpointV1;
    }
  | NextMealPreparationResultV1;

let pending = Promise.resolve();
const CHUNK_PROFILE_KEY = 'nutrixx:next-meal-chunk-profile:v1';
const MINIMUM_CHUNK_SIZE = 4;
const MAXIMUM_CHUNK_SIZE = 2_048;
const CHUNK_PROFILE_TTL_MS = 30 * 24 * 60 * 60 * 1_000;

interface StoredChunkProfileV1 {
  readonly schemaVersion: 1;
  readonly updatedAt: number;
  readonly classifying?: number;
  readonly scoring?: number;
}

function validChunkSize(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= MINIMUM_CHUNK_SIZE &&
    value <= MAXIMUM_CHUNK_SIZE
  );
}

function browserStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readStoredChunkProfile(storage: Storage): StoredChunkProfileV1 | null {
  try {
    const raw = storage.getItem(CHUNK_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed['schemaVersion'] !== 1) return null;
    const updatedAt = parsed['updatedAt'];
    if (
      typeof updatedAt !== 'number' ||
      !Number.isSafeInteger(updatedAt) ||
      updatedAt > Date.now() ||
      Date.now() - updatedAt > CHUNK_PROFILE_TTL_MS
    ) {
      storage.removeItem(CHUNK_PROFILE_KEY);
      return null;
    }
    const classifying = parsed['classifying'];
    const scoring = parsed['scoring'];
    if (
      (classifying !== undefined && !validChunkSize(classifying)) ||
      (scoring !== undefined && !validChunkSize(scoring))
    )
      return null;
    return {
      schemaVersion: 1,
      updatedAt,
      ...(classifying === undefined ? {} : { classifying }),
      ...(scoring === undefined ? {} : { scoring }),
    };
  } catch {
    return null;
  }
}

function initialChunkHints(): NextMealRankingChunkHintsV1 | undefined {
  const storage = browserStorage();
  if (!storage) return undefined;
  const profile = readStoredChunkProfile(storage);
  if (!profile) return undefined;
  const conservative = (size: number) =>
    Math.max(MINIMUM_CHUNK_SIZE, Math.floor(size / 2));
  return {
    ...(profile.classifying === undefined
      ? {}
      : { classifying: conservative(profile.classifying) }),
    ...(profile.scoring === undefined
      ? {}
      : { scoring: conservative(profile.scoring) }),
  };
}

function retainChunkRecommendation(
  stage: 'classifying-catalog' | 'scoring-catalog',
  size: number,
): void {
  if (!validChunkSize(size)) return;
  const storage = browserStorage();
  if (!storage) return;
  const current = readStoredChunkProfile(storage) ?? {
    schemaVersion: 1,
    updatedAt: Date.now(),
  };
  const phase = stage === 'classifying-catalog' ? 'classifying' : 'scoring';
  try {
    storage.setItem(
      CHUNK_PROFILE_KEY,
      JSON.stringify({ ...current, updatedAt: Date.now(), [phase]: size }),
    );
  } catch {
    // Performance hints are disposable; planning continues without persistence.
  }
}

function cancellationError(): Error {
  const error = new Error('The previous local planning request was replaced.');
  error.name = 'AbortError';
  return error;
}

/** Runs one bounded operation per worker so large catalog graphs are released immediately. */
export function prepareNextMealInWorker(
  request: NextMealPreparationRequestV1,
  onProgress?: (progress: NextMealPreparationProgressV1) => void,
  signal?: AbortSignal,
): Promise<NextMealPreparationResultV1> {
  const run = () => {
    let checkpoint = initialNextMealCheckpoint;
    const cancelled = (attempt: NextMealAttemptV1) => ({
      status: 'RECOMMENDATION' as const,
      result: completeNextMealOutcome(attempt, checkpoint, {
        status: 'CANCELLED',
        reasonCodes: [
          signal?.reason === 'superseded' ||
          signal?.reason === 'cancelled-by-user'
            ? signal.reason
            : 'cancelled-by-application',
        ],
      }),
    });
    if (signal?.aborted) {
      if (request.kind === 'LOCAL_RECOMMENDATION')
        return cancelled(request.attempt);
      throw cancellationError();
    }
    return new Promise<NextMealPreparationResultV1>((resolve, reject) => {
      const worker = new Worker(
        new URL('../workers/next-meal-preparation.worker.ts', import.meta.url),
        { type: 'module' },
      );
      let settled = false;
      let publishing = false;
      const finish = (completion: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        worker.onmessage = null;
        worker.onerror = null;
        worker.terminate();
        completion();
      };
      const fail = (message: string) =>
        finish(() => reject(new TypeError(message)));
      const abort = () => {
        if (publishing) return;
        finish(() =>
          request.kind === 'LOCAL_RECOMMENDATION'
            ? resolve(cancelled(request.attempt))
            : reject(cancellationError()),
        );
      };
      const timer = setTimeout(() => {
        if (request.kind !== 'LOCAL_RECOMMENDATION') {
          fail('Local preparation exceeded its 5-minute limit.');
          return;
        }
        finish(() =>
          resolve({
            status: 'RECOMMENDATION',
            result: completeNextMealOutcome(request.attempt, checkpoint, {
              status: 'SEARCH_LIMIT',
              reasonCodes: ['worker-budget-exhausted'],
              limitMs: NEXT_MEAL_WORKER_LIMIT_MS,
            }),
          }),
        );
      }, NEXT_MEAL_WORKER_LIMIT_MS);
      signal?.addEventListener('abort', abort, { once: true });
      worker.onmessage = (
        event: MessageEvent<NextMealPreparationMessageV1>,
      ) => {
        if (settled) return;
        const message = event.data;
        if (message.status === 'PUBLISH') {
          if (request.kind !== 'LOCAL_RECOMMENDATION' || publishing) return;
          publishing = true;
          clearTimeout(timer);
          try {
            worker.postMessage('PUBLISH');
          } catch {
            workerFailed();
            return;
          }
          onProgress?.({
            status: 'PROGRESS',
            stage: 'publishing-recommendation',
            message: 'Publishing the validated local recommendation…',
          });
          return;
        }
        if (message.status === 'CHECKPOINT') {
          checkpoint = message.checkpoint;
          return;
        }
        if (message.status === 'PROGRESS') {
          if (
            (message.stage === 'classifying-catalog' ||
              message.stage === 'scoring-catalog') &&
            message.processed !== undefined &&
            message.processed > 0 &&
            message.recommendedChunkSize !== undefined
          )
            retainChunkRecommendation(
              message.stage,
              message.recommendedChunkSize,
            );
          onProgress?.(message);
          return;
        }
        if (
          request.kind === 'LOCAL_RECOMMENDATION' &&
          message.status === 'FAILED'
        ) {
          finish(() =>
            resolve({
              status: 'RECOMMENDATION',
              result: completeNextMealOutcome(request.attempt, checkpoint, {
                status: 'ERROR',
                reasonCodes: [message.reasonCode],
              }),
            }),
          );
          return;
        }
        finish(() => resolve(message));
      };
      const workerFailed = () => {
        if (request.kind !== 'LOCAL_RECOMMENDATION') {
          fail('The local preparation worker could not complete.');
          return;
        }
        finish(() =>
          resolve({
            status: 'RECOMMENDATION',
            result: completeNextMealOutcome(request.attempt, checkpoint, {
              status: 'ERROR',
              reasonCodes: ['worker-failed'],
            }),
          }),
        );
      };
      worker.onerror = workerFailed;
      const hints =
        request.kind === 'LOCAL_RECOMMENDATION'
          ? initialChunkHints()
          : undefined;
      try {
        worker.postMessage(
          request.kind === 'LOCAL_RECOMMENDATION' && hints
            ? { ...request, rankingChunkHints: hints }
            : request,
        );
      } catch {
        workerFailed();
      }
    });
  };
  const result = pending.then(() => {
    if (!navigator.locks)
      throw new TypeError(
        'Local planning requires Web Locks in a secure browser context.',
      );
    return navigator.locks.request('nutrixx:planning-worker', () => run());
  });
  pending = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
