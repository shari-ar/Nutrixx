import { verifyCanonicalRecordV1 } from '@nutrixx/canonical-schema';
import { nextMealIsCurrentV1 } from '@nutrixx/optimizer-engine';
import {
  IndexedDbCanonicalRecordRepository,
  sha256Canonical,
} from '@nutrixx/persistence-indexeddb';

import { BrowserNutritionStateStore } from '../lib/browser-nutrition-state';
import { BrowserPlanningStore } from '../lib/browser-planning-core';
import { BrowserStageTwoStore } from '../lib/browser-stage-two';
import {
  projectPlanningSnapshot,
  readPlanningView,
  savePlanningView,
} from '../lib/next-meal-display-cache';
import { LOCAL_USER_DATABASE_NAME } from '../lib/storage-constants';

import type {
  NextMealPreparationMessageV1,
  NextMealPreparationProgressV1,
  NextMealPreparationRequestV1,
  NextMealPreparationResultV1,
} from '../lib/next-meal-preparation-client';

let confirmPublication: (() => void) | undefined;

async function prepare(
  request: NextMealPreparationRequestV1,
  report: (progress: NextMealPreparationMessageV1) => void,
): Promise<NextMealPreparationResultV1> {
  if (request.kind === 'LOCAL_RECOMMENDATION') {
    const onboarding = { load: async () => request.profile };
    const store = new BrowserStageTwoStore({
      indexedDB,
      keyRange: IDBKeyRange,
      createId: () => crypto.randomUUID(),
      now: () => new Date().toISOString(),
      timeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      onboarding,
    });
    const planning = new BrowserPlanningStore(
      undefined,
      onboarding,
      new BrowserNutritionStateStore({
        indexedDB,
        keyRange: IDBKeyRange,
        createId: () => crypto.randomUUID(),
        now: () => new Date().toISOString(),
        timeZone: () =>
          Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        onboarding,
      }),
      store,
    );
    return {
      status: 'RECOMMENDATION',
      result: await planning.createRecommendation(
        {
          inventory: request.inventory,
          ...(request.inventoryRevision === undefined
            ? {}
            : { inventoryRevision: request.inventoryRevision }),
          attempt: request.attempt,
          onCheckpoint: (checkpoint) =>
            report({ status: 'CHECKPOINT', checkpoint }),
          beforePublish: () =>
            new Promise<void>((resolve) => {
              confirmPublication = resolve;
              report({ status: 'PUBLISH' });
            }),
          ...(request.rankingChunkHints
            ? { rankingChunkHints: request.rankingChunkHints }
            : {}),
        },
        (stage, detail) => {
          if (stage === 'classifying-catalog' || stage === 'scoring-catalog') {
            const processed = detail?.processed ?? 0;
            const total = detail?.total ?? 0;
            const percent =
              total === 0 ? 100 : Math.floor((processed / total) * 100);
            report({
              status: 'PROGRESS',
              stage,
              processed,
              total,
              ...(detail
                ? { recommendedChunkSize: detail.recommendedChunkSize }
                : {}),
              message: `${stage === 'classifying-catalog' ? 'Classifying catalog entries' : 'Simulating robust multi-day continuations'}… ${processed.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} (${percent}%).`,
            });
            return;
          }
          if (stage === 'clearing-prior-run')
            report({
              status: 'PROGRESS',
              stage: 'clearing-prior-run',
              message: 'Replacing the previous recommendation…',
            });
          else if (stage === 'loading-inputs')
            report({
              status: 'PROGRESS',
              stage: 'loading-planning-inputs',
              message: 'Loading your recorded meals and local catalog…',
            });
          else if (stage === 'ranking-catalog')
            report({
              status: 'PROGRESS',
              stage: 'ranking-catalog',
              message: 'Ranking the local catalog for your next meal…',
            });
          else if (stage === 'solving-shadow-milp')
            report({
              status: 'PROGRESS',
              stage: 'solving-shadow-milp',
              message:
                'Running the independent HiGHS mixed-integer shadow model…',
            });
          else
            report({
              status: 'PROGRESS',
              stage: 'saving-recommendation',
              message: 'Saving the compact recommendation locally…',
            });
        },
      ),
    };
  }

  const onboarding = { load: async () => request.profile };
  const foods = new BrowserStageTwoStore({
    indexedDB,
    keyRange: IDBKeyRange,
    createId: () => crypto.randomUUID(),
    now: () => new Date().toISOString(),
    timeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    onboarding,
  });
  const planning = new BrowserPlanningStore(
    undefined,
    onboarding,
    {
      load: async () => {
        throw new TypeError('Unused nutrition read.');
      },
    },
    foods,
  );
  if (request.kind === 'LOCAL_CALIBRATION')
    return {
      status: 'CALIBRATION',
      report: await planning.loadCalibrationReport(),
    };
  if (request.kind === 'LOCAL_EXPLANATION')
    return {
      status: 'EXPLANATION',
      explanation: await planning.loadExplanation(
        request.runId,
        request.candidateKey,
      ),
    };
  if (request.kind === 'LOCAL_SELECT') {
    const beforeRepository = await IndexedDbCanonicalRecordRepository.create({
      databaseName: LOCAL_USER_DATABASE_NAME,
      indexedDB,
      keyRange: IDBKeyRange,
      verifyRecord: (record) =>
        verifyCanonicalRecordV1(record, sha256Canonical),
    });
    let beforeSequence: number;
    let activeReleaseId: string | null;
    let cached: Awaited<ReturnType<typeof readPlanningView>>;
    try {
      beforeSequence = await beforeRepository.latestTransactionSequence();
      activeReleaseId = await foods.activeCatalogRelease();
      cached = await readPlanningView(
        indexedDB,
        request.profile.ownerSubjectId,
        beforeSequence,
        activeReleaseId,
      );
    } finally {
      await beforeRepository.close();
    }
    const intention = await planning.selectIntention(
      request.runId,
      request.candidateKey,
      (stage) =>
        report(
          stage === 'validating'
            ? {
                status: 'PROGRESS',
                stage: 'validating-selection',
                message: 'Validating the current recommendation…',
              }
            : {
                status: 'PROGRESS',
                stage: 'saving-selection',
                message: 'Saving your selection locally…',
              },
        ),
    );
    report({
      status: 'PROGRESS',
      stage: 'preparing-meal-form',
      message: 'Preparing the meal recording form…',
    });
    const afterRepository = await IndexedDbCanonicalRecordRepository.create({
      databaseName: LOCAL_USER_DATABASE_NAME,
      indexedDB,
      keyRange: IDBKeyRange,
      verifyRecord: (record) =>
        verifyCanonicalRecordV1(record, sha256Canonical),
    });
    try {
      const afterSequence = await afterRepository.latestTransactionSequence();
      const currentReleaseId = await foods.activeCatalogRelease();
      if (
        cached?.run?.runId === request.runId &&
        currentReleaseId === activeReleaseId
      ) {
        await savePlanningView(indexedDB, {
          owner: request.profile.ownerSubjectId,
          sequence: afterSequence,
          activeReleaseId: currentReleaseId,
          snapshot: {
            ...cached,
            intention,
            loggedMealId: null,
          },
        });
      }
    } finally {
      await afterRepository.close();
    }
    return { status: 'SELECTION', intention };
  }
  const repository = await IndexedDbCanonicalRecordRepository.create({
    databaseName: LOCAL_USER_DATABASE_NAME,
    indexedDB,
    keyRange: IDBKeyRange,
    verifyRecord: (record) => verifyCanonicalRecordV1(record, sha256Canonical),
  });
  try {
    const sequence = await repository.latestTransactionSequence();
    const activeReleaseId = await foods.activeCatalogRelease();
    const cached = await readPlanningView(
      indexedDB,
      request.profile.ownerSubjectId,
      sequence,
      activeReleaseId,
    );
    if (
      cached !== null &&
      sequence === (await repository.latestTransactionSequence()) &&
      activeReleaseId === (await foods.activeCatalogRelease())
    ) {
      const run = cached.run;
      return {
        status: 'SNAPSHOT',
        snapshot: {
          ...cached,
          fresh:
            cached.fresh &&
            run !== null &&
            nextMealIsCurrentV1(
              run.input.candidates.requestedAt,
              run.validUntil,
              new Date().toISOString(),
            ),
        },
      };
    }
    const before = await repository.latestTransactionSequence();
    const full = await planning.load();
    const snapshot = projectPlanningSnapshot(full);
    const after = await repository.latestTransactionSequence();
    if (before === after) {
      try {
        await savePlanningView(indexedDB, {
          owner: request.profile.ownerSubjectId,
          sequence: after,
          activeReleaseId: await foods.activeCatalogRelease(),
          snapshot,
        });
      } catch {
        // A disposable view can always be rebuilt from the canonical run.
      }
    }
    return { status: 'SNAPSHOT', snapshot };
  } finally {
    await repository.close();
  }
}

const scope = globalThis as unknown as {
  onmessage: (
    event: MessageEvent<NextMealPreparationRequestV1 | 'PUBLISH'>,
  ) => void;
  postMessage: (result: NextMealPreparationMessageV1) => void;
};

function failureReason(
  stage: NextMealPreparationProgressV1['stage'] | undefined,
  error: unknown,
): string {
  if (error instanceof Error && error.message.includes('HTTP 403'))
    return 'http-403';
  if (error instanceof DOMException && error.name === 'QuotaExceededError')
    return 'local-storage-full';
  switch (stage) {
    case 'loading-planning-inputs':
      return 'planning-inputs-unreadable';
    case 'ranking-catalog':
    case 'classifying-catalog':
    case 'scoring-catalog':
      return 'catalog-ranking-failed';
    case 'solving-shadow-milp':
      return 'planning-review-failed';
    case 'clearing-prior-run':
    case 'saving-recommendation':
    case 'publishing-recommendation':
      return 'recommendation-write-failed';
    case 'validating-selection':
    case 'saving-selection':
    case 'preparing-meal-form':
    case undefined:
      return 'preparation-error';
  }
}

scope.onmessage = (event) => {
  if (event.data === 'PUBLISH') {
    confirmPublication?.();
    confirmPublication = undefined;
    return;
  }
  let stage: NextMealPreparationProgressV1['stage'] | undefined;
  void prepare(event.data, (progress) => {
    if (progress.status === 'PROGRESS') stage = progress.stage;
    if (progress.status === 'PUBLISH') stage = 'publishing-recommendation';
    scope.postMessage(progress);
  }).then(
    (result) => scope.postMessage(result),
    (error: unknown) =>
      scope.postMessage({
        status: 'FAILED',
        reasonCode: failureReason(stage, error),
      }),
  );
};
