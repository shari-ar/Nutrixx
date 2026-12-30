import {
  rankNextMealCandidatesV1,
  reviewNextMealRankingV1,
  type NextMealCandidateSource,
} from '@nutrixx/optimizer-engine';
import {
  CANONICAL_RECORD_STORE,
  openIndexedDb,
} from '@nutrixx/persistence-indexeddb';
import {
  solvePlanningHighsShadowV1,
  type HighsShadowRuntimeV1,
} from '@nutrixx/solver-highs';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BrowserOnboardingStore } from './browser-onboarding';
import { BrowserOutcomeFeedbackStore } from './browser-outcome-feedback';
import { BrowserPlanningStore } from './browser-planning';
import { BrowserPlanningStore as PlanningCore } from './browser-planning-core';
import {
  completeNextMealOutcome,
  initialNextMealCheckpoint,
  NEXT_MEAL_WORKER_LIMIT_MS,
} from './next-meal-outcome';
import { planningRouteLeft } from './planning-activity';
import { LOCAL_USER_DATABASE_NAME } from './storage-constants';

import type { BrowserNutritionSnapshotV1 } from './browser-nutrition-state';
import type { BrowserStageTwoStore } from './browser-stage-two';
import type {
  NextMealPreparationMessageV1,
  NextMealPreparationRequestV1,
} from './next-meal-preparation-client';

const NOW = '2026-10-12T12:00:00.000Z';

const testHighsRuntime = {
  version: {
    major: 1,
    minor: 15,
    patch: 0,
    string: '1.15.0-test',
    gitHash: 'test',
  },
  solve: () => ({
    Status: 'Optimal',
    ObjectiveValue: 0,
    Columns: { x0: { Primal: 1 } },
    Rows: [],
  }),
} as unknown as HighsShadowRuntimeV1;

const solveShadowForTest: ConstructorParameters<
  typeof BrowserPlanningStore
>[5] = (input) =>
  solvePlanningHighsShadowV1({
    ...input,
    loadRuntime: async () => testHighsRuntime,
  });

interface StoredPlanningRecord {
  readonly recordId: string;
  readonly recordType: string;
  readonly payload: Record<string, unknown>;
}

async function planningRecords(): Promise<StoredPlanningRecord[]> {
  const database = await openIndexedDb(indexedDB, LOCAL_USER_DATABASE_NAME);
  try {
    const transaction = database.transaction(
      CANONICAL_RECORD_STORE,
      'readonly',
    );
    const request = transaction.objectStore(CANONICAL_RECORD_STORE).getAll();
    return await new Promise<StoredPlanningRecord[]>((resolve, reject) => {
      request.onsuccess = () =>
        resolve(request.result as StoredPlanningRecord[]);
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
}

async function planningRecordTypes(): Promise<string[]> {
  return (await planningRecords())
    .map((record) => record.recordType)
    .filter((recordType) => recordType.startsWith('planning.'))
    .sort();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: async (
        _name: string,
        optionsOrWork: unknown,
        work?: () => Promise<unknown>,
      ) => (typeof optionsOrWork === 'function' ? optionsOrWork() : work?.()),
    },
  });
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('browser next-meal planning', () => {
  it('keeps recommendation and reload work behind compact worker messages', async () => {
    const onboarding = new BrowserOnboardingStore({
      storage: localStorage,
      indexedDB,
      keyRange: IDBKeyRange,
      createId: () => crypto.randomUUID(),
      now: () => NOW,
      timeZone: () => 'UTC',
    });
    await onboarding.save({
      ageYears: 30,
      heightCentimeters: '170',
      weightKilograms: '70',
      physiologicalReference: 'female',
      primaryGoal: 'maintain',
      foodRestrictions: [],
    });
    const posted: string[] = [];
    let workersCreated = 0;
    class WorkerStub {
      public constructor() {
        workersCreated += 1;
      }
      public onmessage:
        | ((event: MessageEvent<NextMealPreparationMessageV1>) => void)
        | null = null;
      public onerror: ((event: ErrorEvent) => void) | null = null;

      public postMessage(request: NextMealPreparationRequestV1): void {
        posted.push(request.kind);
        if (request.kind === 'LOCAL_RECOMMENDATION') {
          queueMicrotask(() =>
            this.onmessage?.({
              data: {
                status: 'PROGRESS',
                stage: 'ranking-catalog',
                message: 'Ranking the local catalog for your next meal…',
              },
            } as MessageEvent<NextMealPreparationMessageV1>),
          );
        }
        if (request.kind === 'LOCAL_SELECT') {
          queueMicrotask(() =>
            this.onmessage?.({
              data: {
                status: 'PROGRESS',
                stage: 'validating-selection',
                message: 'Validating the current recommendation…',
              },
            } as MessageEvent<NextMealPreparationMessageV1>),
          );
        }
        const response: NextMealPreparationMessageV1 =
          request.kind === 'LOCAL_LOAD'
            ? {
                status: 'SNAPSHOT',
                snapshot: {
                  run: null,
                  fresh: false,
                  intention: null,
                  loggedMealId: null,
                },
              }
            : request.kind === 'LOCAL_EXPLANATION'
              ? {
                  status: 'EXPLANATION',
                  explanation: {
                    candidateKey: request.candidateKey,
                    classification: 'COMPARABLE',
                    displayName: 'Fixture food',
                    reasonCodes: ['validated-comparable'],
                    comparisons: [],
                  },
                }
              : request.kind === 'LOCAL_SELECT'
                ? {
                    status: 'SELECTION',
                    intention: {
                      format: 'nutrixx.next-meal-intention',
                      schemaVersion: 1,
                      intentionId: 'worker-intention',
                      ownerSubjectId: request.profile.ownerSubjectId,
                      runId: request.runId,
                      candidateKey: request.candidateKey,
                      portionId: 'portion-100g',
                      selectedAt: NOW,
                    },
                  }
                : {
                    status: 'RECOMMENDATION',
                    result: completeNextMealOutcome(
                      { requestId: 'worker-request', runId: 'worker-run' },
                      { ...initialNextMealCheckpoint, processed: 1, total: 1 },
                      { status: 'READY', resultHash: 'fixture-hash' },
                    ),
                  };
        queueMicrotask(() =>
          this.onmessage?.({
            data: response,
          } as MessageEvent<NextMealPreparationMessageV1>),
        );
      }

      public terminate(): void {}
    }
    vi.stubGlobal('Worker', WorkerStub);
    const planning = new BrowserPlanningStore(undefined, onboarding);
    const recommendationProgress: string[] = [];
    expect(
      await planning.createRecommendation({ inventory: null }, (update) =>
        recommendationProgress.push(update.stage),
      ),
    ).toMatchObject({ status: 'READY', runId: 'worker-run' });
    expect(recommendationProgress).toEqual(['ranking-catalog']);
    expect(await planning.load()).toEqual({
      run: null,
      fresh: false,
      intention: null,
      loggedMealId: null,
    });
    expect(
      await planning.loadExplanation('worker-run', 'food:fixture'),
    ).toMatchObject({
      candidateKey: 'food:fixture',
      displayName: 'Fixture food',
    });
    const progress: string[] = [];
    expect(
      (
        await planning.selectForDisplay(
          'worker-run',
          'food:fixture',
          (update) => progress.push(update.stage),
        )
      ).intentionId,
    ).toBe('worker-intention');
    expect(progress).toEqual(['validating-selection']);
    expect(posted).toEqual([
      'LOCAL_RECOMMENDATION',
      'LOCAL_LOAD',
      'LOCAL_EXPLANATION',
      'LOCAL_SELECT',
    ]);
    expect(workersCreated).toBe(4);
  });

  it('reuses the ranking when another tab refreshes it first', async () => {
    const queues = new Map<string, Promise<unknown>>();
    const lockRequest = vi.fn(
      (name: string, optionsOrWork: unknown, work?: () => Promise<unknown>) => {
        const action =
          typeof optionsOrWork === 'function' ? optionsOrWork : work;
        const result = (queues.get(name) ?? Promise.resolve()).then(() =>
          action?.(),
        );
        queues.set(
          name,
          result.then(
            () => undefined,
            () => undefined,
          ),
        );
        return result;
      },
    );
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request: lockRequest },
    });
    const onboarding = new BrowserOnboardingStore({
      storage: localStorage,
      indexedDB,
      keyRange: IDBKeyRange,
      createId: () => crypto.randomUUID(),
      now: () => NOW,
      timeZone: () => 'UTC',
    });
    await onboarding.save({
      ageYears: 30,
      heightCentimeters: '170',
      weightKilograms: '70',
      physiologicalReference: 'female',
      primaryGoal: 'maintain',
      foodRestrictions: [],
    });
    let published = false;
    let rankingCount = 0;
    class WorkerStub {
      public onmessage: ((event: { data: unknown }) => void) | null = null;
      public postMessage(request: NextMealPreparationRequestV1): void {
        if (request.kind === 'LOCAL_RECOMMENDATION') {
          rankingCount += 1;
          published = true;
          this.onmessage?.({
            data: {
              status: 'RECOMMENDATION',
              result: { status: 'READY', runId: 'shared-run' },
            },
          });
        } else {
          this.onmessage?.({
            data: {
              status: 'SNAPSHOT',
              snapshot: {
                fresh: published,
                run: published
                  ? { runId: 'shared-run', inventoryOnly: false }
                  : null,
                loggedMealId: null,
              },
            },
          });
        }
      }
      public terminate(): void {}
    }
    vi.stubGlobal('Worker', WorkerStub);
    const firstTab = new BrowserPlanningStore(undefined, onboarding);
    const secondTab = new BrowserPlanningStore(undefined, onboarding);
    const results = await Promise.all([
      firstTab.refreshRecommendation(),
      secondTab.refreshRecommendation(),
    ]);

    expect(results).toEqual([{ status: 'READY', runId: 'shared-run' }, null]);
    expect(rankingCount).toBe(1);
    expect(
      lockRequest.mock.calls.filter(
        ([name]) => name === 'nutrixx:planning-worker',
      ),
    ).toHaveLength(3);
  });

  it('keeps a recommendation running on navigation and terminates it when superseded', async () => {
    const onboarding = new BrowserOnboardingStore({
      storage: localStorage,
      indexedDB,
      keyRange: IDBKeyRange,
      createId: () => crypto.randomUUID(),
      now: () => NOW,
      timeZone: () => 'UTC',
    });
    await onboarding.save({
      ageYears: 30,
      heightCentimeters: '170',
      weightKilograms: '70',
      physiologicalReference: 'female',
      primaryGoal: 'maintain',
      foodRestrictions: [],
    });
    let releaseFirstStart: (() => void) | undefined;
    const firstStarted = new Promise<void>((resolve) => {
      releaseFirstStart = resolve;
    });
    const terminated: number[] = [];
    let workersCreated = 0;
    class WorkerStub {
      private readonly id = ++workersCreated;
      public onmessage:
        | ((event: MessageEvent<NextMealPreparationMessageV1>) => void)
        | null = null;
      public onerror: ((event: ErrorEvent) => void) | null = null;

      public postMessage(request: NextMealPreparationRequestV1): void {
        if (this.id === 1) {
          this.onmessage?.({
            data: {
              status: 'CHECKPOINT',
              checkpoint: {
                ...initialNextMealCheckpoint,
                phase: 'scoring',
                processed: 2,
                total: 9,
              },
            },
          } as MessageEvent<NextMealPreparationMessageV1>);
          releaseFirstStart?.();
          return;
        }
        queueMicrotask(() =>
          this.onmessage?.({
            data: {
              status: 'RECOMMENDATION',
              result: { status: 'READY', runId: 'replacement-run' },
            },
          } as MessageEvent<NextMealPreparationMessageV1>),
        );
        expect(request.kind).toBe('LOCAL_RECOMMENDATION');
      }

      public terminate(): void {
        terminated.push(this.id);
      }
    }
    vi.stubGlobal('Worker', WorkerStub);
    const planning = new BrowserPlanningStore(undefined, onboarding);
    const route = new AbortController();
    const superseded = planning.createRecommendation(
      { inventory: null },
      undefined,
      route.signal,
    );
    await firstStarted;
    route.abort(planningRouteLeft);
    expect(terminated).toEqual([]);
    const replacement = planning.createRecommendation({ inventory: null });
    await expect(superseded).resolves.toMatchObject({
      status: 'CANCELLED',
      reasonCodes: ['superseded'],
      phase: 'scoring',
      processed: 2,
      total: 9,
    });
    await expect(replacement).resolves.toEqual({
      status: 'READY',
      runId: 'replacement-run',
    });
    expect(workersCreated).toBe(2);
    expect(terminated).toEqual([1, 2]);
  });

  it('stops a stalled recommendation with a typed search limit', async () => {
    const onboarding = new BrowserOnboardingStore({
      storage: localStorage,
      indexedDB,
      keyRange: IDBKeyRange,
      createId: () => crypto.randomUUID(),
      now: () => NOW,
      timeZone: () => 'UTC',
    });
    await onboarding.save({
      ageYears: 30,
      heightCentimeters: '170',
      weightKilograms: '70',
      physiologicalReference: 'female',
      primaryGoal: 'maintain',
      foodRestrictions: [],
    });
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date(NOW));
    const terminate = vi.fn();
    const started = Promise.withResolvers<void>();
    vi.stubGlobal(
      'Worker',
      class {
        public onmessage:
          | ((event: MessageEvent<NextMealPreparationMessageV1>) => void)
          | null = null;
        public postMessage() {
          this.onmessage?.(
            new MessageEvent('message', {
              data: {
                status: 'CHECKPOINT',
                checkpoint: {
                  ...initialNextMealCheckpoint,
                  phase: 'scoring',
                  processed: 5,
                  total: 17,
                },
              },
            }),
          );
          started.resolve();
        }
        public terminate = terminate;
      },
    );
    const pending = new BrowserPlanningStore(
      undefined,
      onboarding,
    ).createRecommendation({ inventory: null });
    await started.promise;
    await vi.advanceTimersByTimeAsync(NEXT_MEAL_WORKER_LIMIT_MS);
    await expect(pending).resolves.toMatchObject({
      status: 'SEARCH_LIMIT',
      reasonCodes: ['worker-budget-exhausted'],
      phase: 'scoring',
      processed: 5,
      total: 17,
      limitMs: NEXT_MEAL_WORKER_LIMIT_MS,
    });
    expect(terminate).toHaveBeenCalledTimes(1);
  });

  it('terminates a snapshot worker when its workspace unmounts', async () => {
    const onboarding = new BrowserOnboardingStore({
      storage: localStorage,
      indexedDB,
      keyRange: IDBKeyRange,
      createId: () => crypto.randomUUID(),
      now: () => NOW,
      timeZone: () => 'UTC',
    });
    await onboarding.save({
      ageYears: 30,
      heightCentimeters: '170',
      weightKilograms: '70',
      physiologicalReference: 'female',
      primaryGoal: 'maintain',
      foodRestrictions: [],
    });
    let releaseStart: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      releaseStart = resolve;
    });
    let terminated = 0;
    class WorkerStub {
      public onmessage:
        | ((event: MessageEvent<NextMealPreparationMessageV1>) => void)
        | null = null;
      public onerror: ((event: ErrorEvent) => void) | null = null;

      public postMessage(request: NextMealPreparationRequestV1): void {
        expect(request.kind).toBe('LOCAL_LOAD');
        releaseStart?.();
      }

      public terminate(): void {
        terminated += 1;
      }
    }
    vi.stubGlobal('Worker', WorkerStub);
    const planning = new BrowserPlanningStore(undefined, onboarding);
    const route = new AbortController();
    const loading = planning.load(route.signal);
    await started;
    route.abort(planningRouteLeft);
    await expect(loading).rejects.toMatchObject({ name: 'AbortError' });
    expect(terminated).toBe(1);
  });

  it('terminates a superseded snapshot load before starting its replacement', async () => {
    const onboarding = new BrowserOnboardingStore({
      storage: localStorage,
      indexedDB,
      keyRange: IDBKeyRange,
      createId: () => crypto.randomUUID(),
      now: () => NOW,
      timeZone: () => 'UTC',
    });
    await onboarding.save({
      ageYears: 30,
      heightCentimeters: '170',
      weightKilograms: '70',
      physiologicalReference: 'female',
      primaryGoal: 'maintain',
      foodRestrictions: [],
    });
    let releaseFirstStart: (() => void) | undefined;
    const firstStarted = new Promise<void>((resolve) => {
      releaseFirstStart = resolve;
    });
    const terminated: number[] = [];
    let workersCreated = 0;
    class WorkerStub {
      private readonly id = ++workersCreated;
      public onmessage:
        | ((event: MessageEvent<NextMealPreparationMessageV1>) => void)
        | null = null;
      public onerror: ((event: ErrorEvent) => void) | null = null;

      public postMessage(request: NextMealPreparationRequestV1): void {
        expect(request.kind).toBe('LOCAL_LOAD');
        if (this.id === 1) {
          releaseFirstStart?.();
          return;
        }
        queueMicrotask(() =>
          this.onmessage?.({
            data: {
              status: 'SNAPSHOT',
              snapshot: {
                run: null,
                fresh: false,
                intention: null,
                loggedMealId: null,
              },
            },
          } as MessageEvent<NextMealPreparationMessageV1>),
        );
      }

      public terminate(): void {
        terminated.push(this.id);
      }
    }
    vi.stubGlobal('Worker', WorkerStub);
    const planning = new BrowserPlanningStore(undefined, onboarding);
    const superseded = planning.load();
    await firstStarted;
    const replacement = planning.load();

    await expect(superseded).rejects.toMatchObject({ name: 'AbortError' });
    await expect(replacement).resolves.toMatchObject({ run: null });
    expect(terminated).toEqual([1, 2]);
  });

  it('reuses a conservative device chunk profile on the next recommendation', async () => {
    const onboarding = new BrowserOnboardingStore({
      storage: localStorage,
      indexedDB,
      keyRange: IDBKeyRange,
      createId: () => crypto.randomUUID(),
      now: () => NOW,
      timeZone: () => 'UTC',
    });
    await onboarding.save({
      ageYears: 30,
      heightCentimeters: '170',
      weightKilograms: '70',
      physiologicalReference: 'female',
      primaryGoal: 'maintain',
      foodRestrictions: [],
    });
    localStorage.setItem(
      'nutrixx:next-meal-chunk-profile:v1',
      JSON.stringify({
        schemaVersion: 1,
        updatedAt: Date.now() - 31 * 24 * 60 * 60 * 1_000,
        classifying: 2_048,
        scoring: 2_048,
      }),
    );
    const requests: NextMealPreparationRequestV1[] = [];
    class WorkerStub {
      public onmessage:
        | ((event: MessageEvent<NextMealPreparationMessageV1>) => void)
        | null = null;
      public onerror: ((event: ErrorEvent) => void) | null = null;

      public postMessage(request: NextMealPreparationRequestV1): void {
        requests.push(request);
        queueMicrotask(() => {
          this.onmessage?.({
            data: {
              status: 'PROGRESS',
              stage: 'classifying-catalog',
              message: 'Classifying catalog entries…',
              processed: 256,
              total: 1_000,
              recommendedChunkSize: 512,
            },
          } as MessageEvent<NextMealPreparationMessageV1>);
          this.onmessage?.({
            data: {
              status: 'PROGRESS',
              stage: 'scoring-catalog',
              message: 'Scoring comparable foods…',
              processed: 64,
              total: 1_000,
              recommendedChunkSize: 128,
            },
          } as MessageEvent<NextMealPreparationMessageV1>);
          this.onmessage?.({
            data: {
              status: 'RECOMMENDATION',
              result: { status: 'READY', runId: 'worker-run' },
            },
          } as MessageEvent<NextMealPreparationMessageV1>);
        });
      }

      public terminate(): void {}
    }
    vi.stubGlobal('Worker', WorkerStub);
    const planning = new BrowserPlanningStore(undefined, onboarding);

    await planning.createRecommendation({ inventory: null });
    await planning.createRecommendation({ inventory: null });

    expect(requests[0]).toMatchObject({
      kind: 'LOCAL_RECOMMENDATION',
    });
    expect(requests[0]).not.toHaveProperty('rankingChunkHints');
    expect(requests[1]).toMatchObject({
      kind: 'LOCAL_RECOMMENDATION',
      rankingChunkHints: { classifying: 256, scoring: 64 },
    });
  });

  it('starts without a recommendation and requests a nutrition market', async () => {
    const onboarding = new BrowserOnboardingStore({
      storage: localStorage,
      indexedDB,
      keyRange: IDBKeyRange,
      createId: () => crypto.randomUUID(),
      now: () => NOW,
      timeZone: () => 'UTC',
    });
    await onboarding.save({
      ageYears: 30,
      heightCentimeters: '170',
      weightKilograms: '70',
      physiologicalReference: 'female',
      primaryGoal: 'maintain',
      foodRestrictions: [],
    });
    const planning = new BrowserPlanningStore(
      undefined,
      onboarding,
      undefined,
      undefined,
      false,
    );
    expect(await planning.load()).toEqual({
      run: null,
      fresh: false,
      intention: null,
      loggedMealId: null,
    });
    expect(
      await planning.createRecommendation({ inventory: null }),
    ).toMatchObject({
      status: 'NEEDS_INPUT',
      reasonCodes: ['nutrition-market-required'],
    });
    const original = await onboarding.load();
    if (!original) throw new Error('Fixture must have a local profile.');
    await onboarding.savePlanningPreferences(
      {
        ageYears: 31,
        planningEligibility: 'lactation',
        planningHistory: 'weighted-three-days',
        useProvisionalPlanningLimits: true,
      },
      original.revision,
    );
    expect(await onboarding.load()).toMatchObject({
      revision: original.revision + 1,
      ageYears: 31,
      planningEligibility: 'lactation',
      planningHistory: 'weighted-three-days',
      useProvisionalPlanningLimits: true,
    });
    expect(
      await planning.createRecommendation({ inventory: null }),
    ).toMatchObject({
      status: 'OUT_OF_SCOPE',
      reasonCodes: ['planning-population-out-of-scope'],
    });
    const updated = await onboarding.load();
    if (!updated) throw new Error('Fixture must have a local profile.');
    await onboarding.savePlanningPreferences(
      {
        ageYears: 31,
        planningEligibility: 'undisclosed',
        planningHistory: 'weighted-three-days',
        useProvisionalPlanningLimits: true,
      },
      updated.revision,
    );
    expect(
      await planning.createRecommendation({ inventory: null }),
    ).toMatchObject({
      status: 'OUT_OF_SCOPE',
      reasonCodes: ['planning-eligibility-undisclosed'],
    });
  });

  it('persists reviewed ranking, selection, and an actual meal link', async () => {
    const onboarding = new BrowserOnboardingStore({
      storage: localStorage,
      indexedDB,
      keyRange: IDBKeyRange,
      createId: () => crypto.randomUUID(),
      now: () => NOW,
      timeZone: () => 'UTC',
    });
    await onboarding.save({
      ageYears: 30,
      heightCentimeters: '170',
      weightKilograms: '70',
      physiologicalReference: 'female',
      primaryGoal: 'maintain',
      foodRestrictions: [],
    });
    const evidence = {
      kind: 'dataset',
      sourceId: 'fixture',
      sourceVersion: '1',
    } as const;
    const food: NextMealCandidateSource = {
      reference: {
        kind: 'food',
        catalogReleaseId: 'fixture-release',
        foodId: '00000000-0000-4000-8000-000000000001',
        foodRevision: 1,
      },
      displayName: 'Test food',
      preparationState: 'prepared',
      edibleResolution: 'resolved',
      portions: [
        {
          portionId: '00000000-0000-4000-8000-000000000002',
          edibleGrams: '100',
          source: evidence,
        },
      ],
      nutrientsPer100EdibleGrams: [
        {
          state: 'known',
          nutrientId: 'nutrient.iron',
          amountPer100EdibleGrams: '10',
          unit: { system: 'ucum', code: 'mg' },
          source: evidence,
        },
      ],
      restrictionEvidence: {
        state: 'unknown',
        reasonCode: 'allergen-evidence-unavailable',
      },
    };
    const nutrition = {
      load: async () =>
        ({
          market: 'US',
          meals: [],
          dayPolicy: {
            policyVersion: 'nutrition-day-zone-v1',
            initialTimeZone: 'UTC',
            changes: [],
          },
          window: {
            current: {
              period: {
                startsAt: '2026-10-12T00:00:00.000Z',
                endsAt: '2026-10-13T00:00:00.000Z',
                travelAdjusted: false,
              },
              nutrients: [
                {
                  nutrientId: 'nutrient.iron',
                  unit: 'mg',
                  target: {
                    status: 'READY',
                    policyVersion: '1',
                    releaseId: 'fixture-release',
                    rule: {
                      ruleId: 'iron-current-day',
                      nutrientId: 'nutrient.iron',
                      type: 'RDA',
                      sourceScope: 'all-intake',
                      unit: { system: 'ucum', code: 'mg' },
                      value: { kind: 'point', amount: '18' },
                      population: {
                        minimumAgeYears: 19,
                        maximumAgeYears: 30,
                        physiologicalReference: 'female',
                        lifeStage: 'adult',
                      },
                      effectiveFrom: '2025-01-01T00:00:00.000Z',
                      source: {
                        authority: 'fixture',
                        title: 'Fixture reference',
                        edition: '1',
                        url: 'https://example.org/fixture-reference',
                      },
                    },
                  },
                  upperLimit: { status: 'UNAVAILABLE' },
                },
              ],
            },
          },
        }) as unknown as BrowserNutritionSnapshotV1,
    };
    let linkedIntention: string | undefined;
    let linkedGrams = '0';
    let catalogRelease = 'fixture-release';
    const foods = {
      enumerateNextMealCatalog: async () => ({
        manifest: {
          entryKeys: [
            'food:fixture-release:00000000-0000-4000-8000-000000000001:1',
          ],
        },
        entries: [food],
      }),
      activeCatalogRelease: async () => catalogRelease,
      listMeals: async () =>
        linkedIntention
          ? [
              {
                state: 'recorded',
                planningIntentionId: linkedIntention,
                mealId: '00000000-0000-4000-8000-000000000010',
                occurredAt: new Date().toISOString(),
                recordedAt: new Date().toISOString(),
                items: [
                  {
                    reference: food.reference,
                    edibleGramWeight: linkedGrams,
                  },
                ],
              },
            ]
          : [],
      saveMeal: async (input: {
        planningIntentionId?: string;
        items: readonly { gramWeight: string }[];
      }) => {
        linkedIntention = input.planningIntentionId;
        linkedGrams = input.items[0]!.gramWeight;
        return '00000000-0000-4000-8000-000000000010';
      },
    } as unknown as Pick<
      BrowserStageTwoStore,
      | 'enumerateNextMealCatalog'
      | 'activeCatalogRelease'
      | 'listMeals'
      | 'saveMeal'
    >;
    const planning = new BrowserPlanningStore(
      async (request) =>
        reviewNextMealRankingV1(request, rankNextMealCandidatesV1(request)),
      onboarding,
      nutrition,
      foods,
      false,
      solveShadowForTest,
    );
    const preview = new PlanningCore(
      undefined,
      onboarding,
      nutrition,
      {
        ...foods,
        enumerateNextMealCatalog: async () => ({
          ...(await foods.enumerateNextMealCatalog()),
          missingCatalog: {
            releaseId: 'fixture-release',
            partIndexes: [1],
            foodCount: 1,
          },
        }),
      },
      solveShadowForTest,
    );
    expect(
      await preview.createRecommendation({ inventory: null }),
    ).toMatchObject({
      status: 'PARTIAL',
      processed: 1,
      total: 2,
      reasonCodes: ['catalog-parts-missing'],
      missingCount: 1,
      scope: { missingCatalogParts: [1] },
      ranked: [{ name: 'Test food' }],
    });
    expect(await planningRecordTypes()).toEqual([]);
    const created = await planning.createRecommendation({ inventory: null });
    expect(created.status).toBe('READY');
    if (created.status !== 'READY') return;
    const ranked = await planning.load();
    expect(ranked.run).not.toBeNull();
    if (!ranked.run) return;
    expect(ranked.run.result.ranked).toHaveLength(1);
    const [first] = ranked.run.result.ranked;
    expect(first).toBeDefined();
    if (!first) return;
    expect(Object.keys(first).sort()).toEqual([
      'candidateKey',
      'rank',
      'score',
    ]);
    expect(ranked.run.result).not.toHaveProperty('unranked');
    expect(ranked.run.temporalPolicy.releaseId).toBe(
      'free-next-meal-rolling-24h-baseline-v1',
    );
    expect(ranked.run.appliedTemporalRules).toHaveLength(1);
    expect(ranked.run.decisionModel).toMatchObject({
      modelVersion: 'planning-domain-model-v1',
      adapterVersion: 'next-meal-domain-adapter-v1',
    });
    expect(ranked.run.decisionModel.problemId).toMatch(/^[0-9a-f-]{36}$/);
    expect(ranked.run.decisionModel.decisionChainHash).toMatch(
      /^[0-9a-f]{64}$/,
    );
    expect(ranked.run.shadowEvaluation).toMatchObject({
      comparisonVersion: 'planning-shadow-comparison-v1',
      solverVersion: 'next-meal-highs-milp-shadow-v1+highs-js-1.15.4',
      engine: 'HIGHS',
      engineVersion: '1.15.0-test',
      modelVersion: 'planning-highs-binary-selection-v1',
      outcome: 'MATCH',
      severity: 'NONE',
      recommendationAgreement: true,
      completeOrderAgreement: true,
    });
    expect(ranked.run).not.toHaveProperty('replayArtifact');
    const storedPlanning = await planningRecords();
    const storedRun = storedPlanning.find(
      (record) => record.recordType === 'planning.next-meal-run',
    );
    expect(storedRun?.payload).not.toHaveProperty('replayArtifact');
    expect(storedRun?.payload['replayArtifactId']).toBe(
      ranked.run.decisionModel.problemId,
    );
    expect(storedRun?.payload['feedbackTrialId']).toBe(
      ranked.run.feedbackTrialId,
    );
    expect(
      storedPlanning.find(
        (record) => record.recordId === ranked.run!.feedbackTrialId,
      )?.payload,
    ).toMatchObject({
      format: 'nutrixx.planning-feedback-trial',
      feedbackVersion: 'planning-outcome-feedback-v1',
      runId: ranked.run.runId,
      recommended: { rank: 1 },
    });
    expect(
      storedPlanning.find(
        (record) =>
          record.recordType === 'planning.next-meal-replay' &&
          record.recordId === storedRun?.payload['replayArtifactId'],
      )?.payload,
    ).toMatchObject({
      format: 'nutrixx.planning-replay-artifact',
      schemaVersion: 1,
      versions: {
        replayArtifact: 'planning-replay-artifact-v1',
        independentValidator: 'free-next-meal-independent-validator-v1',
      },
      expected: {
        requestSha256: ranked.run.inputHash,
        decisionChainSha256: ranked.run.decisionModel.decisionChainHash,
      },
    });
    expect(
      storedPlanning.find(
        (record) =>
          record.recordType === 'planning.next-meal-shadow-comparison' &&
          record.recordId === ranked.run!.shadowEvaluation.comparisonId,
      )?.payload,
    ).toMatchObject({
      format: 'nutrixx.planning-shadow-comparison',
      comparisonVersion: 'planning-shadow-comparison-v1',
      publicationAuthority: 'PRIMARY_ONLY',
      shadowAffectsPublication: false,
      outcome: 'MATCH',
      primary: {
        decisionChainSha256: ranked.run.decisionModel.decisionChainHash,
      },
      shadowExecution: {
        modelKind: 'MILP',
        engine: 'HIGHS',
        engineVersion: '1.15.0-test',
        status: 'OPTIMAL',
        selectedActionId: expect.any(String),
      },
      metrics: {
        recommendationAgreement: true,
        completeOrderAgreement: true,
      },
    });
    expect(ranked.fresh).toBe(true);
    expect(ranked.run.validUntil).toBe('2026-10-12T12:15:00.000Z');
    await new BrowserOutcomeFeedbackStore().saveWeight({
      observedOn: '2026-10-12',
      weightKilograms: '69.5',
    });
    expect((await planning.load()).fresh).toBe(true);
    await new BrowserOutcomeFeedbackStore().saveLab({
      observedOn: '2026-10-12',
      testName: 'Ferritin',
      result: '45',
      unit: 'ng/mL',
      laboratory: 'Example Lab',
    });
    expect((await planning.load()).fresh).toBe(true);
    catalogRelease = 'new-fixture-release';
    expect((await planning.load()).fresh).toBe(false);
    catalogRelease = 'fixture-release';
    expect((await planning.load()).fresh).toBe(true);
    vi.setSystemTime(new Date('2026-10-12T12:15:00.000Z'));
    expect((await planning.load()).fresh).toBe(false);
    await expect(
      planning.select(created.runId, first.candidateKey),
    ).rejects.toThrow('Refresh it');
    const refreshed = await planning.createRecommendation({ inventory: null });
    expect(refreshed.status).toBe('READY');
    if (refreshed.status !== 'READY') return;
    expect(refreshed.runId).not.toBe(created.runId);
    expect(await planningRecordTypes()).toEqual([
      'planning.next-meal-feedback-event',
      'planning.next-meal-feedback-trial',
      'planning.next-meal-feedback-trial',
      'planning.next-meal-replay',
      'planning.next-meal-replay',
      'planning.next-meal-run',
      'planning.next-meal-shadow-comparison',
      'planning.next-meal-shadow-comparison',
    ]);
    const replay = await planning.load();
    expect(replay.fresh).toBe(true);
    expect(replay.run?.result).toEqual(ranked.run?.result);
    const candidateKey = replay.run!.result.ranked[0]!.candidateKey;
    const cleared = await planning.select(refreshed.runId, candidateKey);
    await planning.clearIntention(cleared);
    expect(await planning.load()).toMatchObject({
      fresh: true,
      intention: null,
    });
    await expect(
      planning.logAsEaten({
        intentionId: cleared,
        mealType: 'lunch',
        occurredAt: new Date().toISOString(),
        edibleGrams: '90',
      }),
    ).rejects.toThrow('stale');
    vi.setSystemTime(new Date('2026-10-12T12:15:01.000Z'));
    const intentionId = await planning.select(refreshed.runId, candidateKey);
    expect((await planning.load()).intention?.intentionId).toBe(intentionId);
    await planning.logAsEaten({
      intentionId,
      mealType: 'lunch',
      occurredAt: new Date().toISOString(),
      edibleGrams: '90',
    });
    expect((await planning.load()).loggedMealId).toBe(
      '00000000-0000-4000-8000-000000000010',
    );
    expect((await planning.loadCalibrationReport()).cohorts[0]).toMatchObject({
      trialCount: 2,
      finalizedTrialCount: 2,
      finalizedSelectedTrialCount: 1,
      consumedTrialCount: 1,
      selectionRate: { numerator: '1', denominator: '2' },
      followThroughRate: { numerator: '1', denominator: '1' },
      topRecommendationSelectionRate: {
        numerator: '1',
        denominator: '1',
      },
      meanConsumedPortionRatio: { numerator: '9', denominator: '10' },
    });
    await expect(
      planning.select(refreshed.runId, candidateKey),
    ).rejects.toThrow('Refresh it');
    await expect(
      planning.logAsEaten({
        intentionId,
        mealType: 'lunch',
        occurredAt: new Date().toISOString(),
        edibleGrams: '90',
      }),
    ).rejects.toThrow('already logged');
    const confirmed = await planning.confirmInventory({
      revision: 0,
      items: [
        {
          choice: {
            key: candidateKey,
            name: food.displayName,
            description: food.displayName,
            reference: food.reference,
            defaultGramWeight: '100',
            preparationState: food.preparationState,
            provenance: 'fixture',
            completeness: 'source-backed',
          },
          edibleGrams: '120',
          expiryDate: '2026-10-12',
          expiresAt: '2026-10-13T00:00:00.000Z',
        },
      ],
    });
    expect(await planning.loadInventory()).toEqual(confirmed);
    await expect(
      planning.confirmInventory({ revision: 0, items: [] }),
    ).rejects.toThrow('another view');
    expect(await planning.loadInventory()).toEqual(confirmed);
  });
});
