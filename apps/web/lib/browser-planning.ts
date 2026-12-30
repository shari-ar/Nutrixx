import { BrowserNutritionStateStore } from './browser-nutrition-state';
import { BrowserOnboardingStore } from './browser-onboarding';
import { BrowserPlanningStore as InProcessPlanningStore } from './browser-planning-core';
import { BrowserStageTwoStore } from './browser-stage-two';
import {
  completeNextMealOutcome,
  initialNextMealCheckpoint,
  type NextMealOutcomeCheckpointV1,
  type NextMealOutcomeV1,
} from './next-meal-outcome';
import {
  prepareNextMealInWorker,
  type NextMealPreparationProgressV1,
} from './next-meal-preparation-client';
import {
  planningRefreshLock,
  planningRouteLeft,
  startPlanningActivity,
} from './planning-activity';
import { notifyPlanningRecommendationReady } from './planning-events';

import type {
  LogNextMealInput,
  NextMealIntentionV1,
} from './browser-planning-core';
import type { NextMealDisplaySnapshotV1 } from './next-meal-display-cache';
import type {
  ConfirmedInventoryV1,
  DeclaredInventoryItemV1,
} from './next-meal-input';
import type {
  NextMealCandidateExplanationV1,
  PlanningCalibrationReportV1,
} from '@nutrixx/optimizer-engine';

export type {
  NextMealDisplayExplanationV1,
  NextMealDisplayRunV1,
  NextMealDisplaySnapshotV1,
} from './next-meal-display-cache';
export type LocalPlanningSnapshotV1 = NextMealDisplaySnapshotV1;

type RecommendationOptions = {
  readonly inventory: readonly DeclaredInventoryItemV1[] | null;
  readonly inventoryRevision?: number;
};

/** The UI only receives a compact outcome; the worker owns the full run. */
export class BrowserPlanningStore {
  private readonly core: InProcessPlanningStore;
  private recommendationController: AbortController | null = null;
  private loadController: AbortController | null = null;
  private readonly workerControllers = new Set<AbortController>();
  public constructor(
    compute?: ConstructorParameters<typeof InProcessPlanningStore>[0],
    private readonly browserOnboarding: Pick<
      BrowserOnboardingStore,
      'load'
    > = new BrowserOnboardingStore(),
    browserNutrition: Pick<
      BrowserNutritionStateStore,
      'load'
    > = new BrowserNutritionStateStore(),
    foods: ConstructorParameters<
      typeof InProcessPlanningStore
    >[3] = new BrowserStageTwoStore(),
    private readonly runOffThread = true,
    solveShadow?: ConstructorParameters<typeof InProcessPlanningStore>[4],
  ) {
    this.core = new InProcessPlanningStore(
      compute,
      browserOnboarding,
      browserNutrition,
      foods,
      solveShadow,
    );
  }

  private startWorkerOperation(
    signal?: AbortSignal,
    keepOnNavigation = false,
  ): {
    readonly controller: AbortController;
    readonly release: () => void;
  } {
    const controller = new AbortController();
    const abort = () => {
      if (!keepOnNavigation || signal?.reason !== planningRouteLeft)
        controller.abort(signal?.reason);
    };
    if (signal?.aborted) controller.abort(signal.reason);
    else signal?.addEventListener('abort', abort, { once: true });
    this.workerControllers.add(controller);
    return {
      controller,
      release: () => {
        signal?.removeEventListener('abort', abort);
        this.workerControllers.delete(controller);
      },
    };
  }

  public cancelActiveWorkers(): void {
    this.workerControllers.forEach((controller) => controller.abort());
    this.workerControllers.clear();
    this.recommendationController = null;
    this.loadController = null;
  }

  public async refreshRecommendation(
    onProgress?: (progress: NextMealPreparationProgressV1) => void,
    signal?: AbortSignal,
  ): Promise<NextMealOutcomeV1 | null> {
    if (!(await this.browserOnboarding.load()))
      return this.createRecommendation({ inventory: null }, onProgress, signal);
    const refresh = async () => {
      signal?.throwIfAborted();
      const snapshot = await this.load(signal);
      if (snapshot.fresh && snapshot.run && !snapshot.loggedMealId) return null;
      const stock = snapshot.run?.inventoryOnly
        ? await this.loadInventory()
        : null;
      return this.runRecommendation(
        stock && stock.revision > 0
          ? { inventory: stock.items, inventoryRevision: stock.revision }
          : { inventory: null },
        onProgress,
        signal,
      );
    };
    if (!this.runOffThread) return refresh();
    return this.withRefreshLock(refresh, signal);
  }

  private withRefreshLock<T>(
    action: () => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    if (!navigator.locks)
      throw new TypeError(
        'Local planning requires Web Locks in a secure browser context.',
      );
    return navigator.locks.request(
      planningRefreshLock,
      { ...(signal ? { signal } : {}) },
      action,
    );
  }

  public createRecommendation(
    options: RecommendationOptions,
    onProgress?: (progress: NextMealPreparationProgressV1) => void,
    signal?: AbortSignal,
  ): Promise<NextMealOutcomeV1> {
    this.recommendationController?.abort('superseded');
    const run = () => this.runRecommendation(options, onProgress, signal);
    return this.runOffThread ? this.withRefreshLock(run, signal) : run();
  }

  private async runRecommendation(
    options: RecommendationOptions,
    onProgress?: (progress: NextMealPreparationProgressV1) => void,
    signal?: AbortSignal,
  ): Promise<NextMealOutcomeV1> {
    const attempt = {
      requestId: crypto.randomUUID(),
      runId: crypto.randomUUID(),
    };
    let checkpoint: NextMealOutcomeCheckpointV1 = initialNextMealCheckpoint;
    this.recommendationController?.abort('superseded');
    this.loadController?.abort();
    const operation = this.startWorkerOperation(signal, true);
    const { controller } = operation;
    this.recommendationController = controller;
    let activity: ReturnType<typeof startPlanningActivity> | undefined;
    try {
      controller.signal.throwIfAborted();
      if (!this.runOffThread)
        return await this.core.createRecommendation({
          ...options,
          attempt,
          onCheckpoint: (value) => {
            checkpoint = value;
          },
        });
      const profile = await this.browserOnboarding.load();
      controller.signal.throwIfAborted();
      if (!profile)
        return completeNextMealOutcome(attempt, checkpoint, {
          status: 'NEEDS_INPUT',
          reasonCodes: ['starting-profile-required'],
        });
      if (typeof window !== 'undefined')
        activity = startPlanningActivity(attempt.requestId, controller);
      const completed = await prepareNextMealInWorker(
        {
          kind: 'LOCAL_RECOMMENDATION',
          attempt,
          profile,
          inventory: options.inventory,
          ...(options.inventoryRevision === undefined
            ? {}
            : { inventoryRevision: options.inventoryRevision }),
        },
        (progress) => {
          activity?.report(progress);
          onProgress?.(progress);
        },
        controller.signal,
      );
      if (completed.status !== 'RECOMMENDATION')
        throw new TypeError('Local recommendation could not complete.');
      if (completed.result.status === 'READY')
        notifyPlanningRecommendationReady(completed.result.runId);
      return completed.result;
    } catch {
      return completeNextMealOutcome(
        attempt,
        checkpoint,
        controller.signal.aborted
          ? {
              status: 'CANCELLED',
              reasonCodes: [
                controller.signal.reason === 'superseded' ||
                controller.signal.reason === 'cancelled-by-user'
                  ? controller.signal.reason
                  : 'cancelled-by-application',
              ],
            }
          : { status: 'ERROR', reasonCodes: ['preparation-error'] },
      );
    } finally {
      activity?.stop();
      operation.release();
      if (this.recommendationController === controller)
        this.recommendationController = null;
    }
  }

  public async load(signal?: AbortSignal): Promise<NextMealDisplaySnapshotV1> {
    if (!this.runOffThread) {
      signal?.throwIfAborted();
      const { projectPlanningSnapshot } = await import(
        './next-meal-display-cache'
      );
      return projectPlanningSnapshot(await this.core.load());
    }
    this.loadController?.abort();
    const operation = this.startWorkerOperation(signal);
    const { controller } = operation;
    this.loadController = controller;
    try {
      const profile = await this.browserOnboarding.load();
      if (!profile) throw new TypeError('Complete the starting profile first.');
      const loaded = await prepareNextMealInWorker(
        {
          kind: 'LOCAL_LOAD',
          profile,
        },
        undefined,
        controller.signal,
      );
      if (loaded.status !== 'SNAPSHOT')
        throw new TypeError('The saved local recommendation could not open.');
      return loaded.snapshot;
    } finally {
      operation.release();
      if (this.loadController === controller) this.loadController = null;
    }
  }

  public async loadCalibrationReport(
    signal?: AbortSignal,
  ): Promise<PlanningCalibrationReportV1> {
    if (!this.runOffThread) {
      signal?.throwIfAborted();
      return this.core.loadCalibrationReport();
    }
    const operation = this.startWorkerOperation(signal);
    try {
      const profile = await this.browserOnboarding.load();
      if (!profile) throw new TypeError('Complete the starting profile first.');
      const completed = await prepareNextMealInWorker(
        { kind: 'LOCAL_CALIBRATION', profile },
        undefined,
        operation.controller.signal,
      );
      if (completed.status !== 'CALIBRATION')
        throw new TypeError('Planning calibration evidence could not open.');
      return completed.report;
    } finally {
      operation.release();
    }
  }

  public async selectForDisplay(
    runId: string,
    candidateKey: string,
    onProgress?: (progress: NextMealPreparationProgressV1) => void,
    signal?: AbortSignal,
  ): Promise<NextMealIntentionV1> {
    if (!this.runOffThread) {
      signal?.throwIfAborted();
      return this.core.selectIntention(runId, candidateKey);
    }
    const operation = this.startWorkerOperation(signal);
    try {
      const profile = await this.browserOnboarding.load();
      if (!profile) throw new TypeError('Complete the starting profile first.');
      const completed = await prepareNextMealInWorker(
        {
          kind: 'LOCAL_SELECT',
          profile,
          runId,
          candidateKey,
        },
        onProgress,
        operation.controller.signal,
      );
      if (completed.status !== 'SELECTION')
        throw new TypeError('The selected recommendation could not be saved.');
      return completed.intention;
    } finally {
      operation.release();
    }
  }

  public async loadExplanation(
    runId: string,
    candidateKey: string,
    signal?: AbortSignal,
  ): Promise<NextMealCandidateExplanationV1> {
    if (!this.runOffThread) {
      signal?.throwIfAborted();
      return this.core.loadExplanation(runId, candidateKey);
    }
    const operation = this.startWorkerOperation(signal);
    try {
      const profile = await this.browserOnboarding.load();
      if (!profile) throw new TypeError('Complete the starting profile first.');
      const completed = await prepareNextMealInWorker(
        {
          kind: 'LOCAL_EXPLANATION',
          profile,
          runId,
          candidateKey,
        },
        undefined,
        operation.controller.signal,
      );
      if (completed.status !== 'EXPLANATION')
        throw new TypeError('The ranking explanation could not be loaded.');
      return completed.explanation;
    } finally {
      operation.release();
    }
  }

  public async select(runId: string, candidateKey: string): Promise<string> {
    return (await this.selectForDisplay(runId, candidateKey)).intentionId;
  }

  public clearIntention(intentionId: string): Promise<void> {
    return this.core.clearIntention(intentionId);
  }

  public loadInventory(): Promise<ConfirmedInventoryV1> {
    return this.core.loadInventory();
  }

  public confirmInventory(
    draft: ConfirmedInventoryV1,
  ): Promise<ConfirmedInventoryV1> {
    return this.core.confirmInventory(draft);
  }

  public logAsEaten(options: LogNextMealInput): Promise<string> {
    return this.core.logAsEaten(options);
  }
}
