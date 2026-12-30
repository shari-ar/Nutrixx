'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { FoodPhoto } from '@/components/food-photo';
import { FoodPicker } from '@/components/food-picker';
import {
  NextMealExplanation,
  NextMealRunOverview,
} from '@/components/next-meal-explanation';
import { PaginationControls } from '@/components/pagination-controls';
import {
  planningInputMessages,
  planningRankingFailure,
  planningRecoveryLinks,
  type PlanningGuidance,
  type PlanningRecoveryLink,
} from '@/components/planning-guidance';
import { usePlanningActivity } from '@/components/planning-indicator';
import {
  BrowserPlanningStore,
  type LocalPlanningSnapshotV1,
} from '@/lib/browser-planning';
import { BrowserStageTwoStore, type FoodChoice } from '@/lib/browser-stage-two';
import {
  inventoryExpiryAfterLocalDate,
  type ConfirmedInventoryV1,
  type DeclaredInventoryItemV1,
} from '@/lib/next-meal-input';
import type { NextMealOutcomeV1 } from '@/lib/next-meal-outcome';
import type { NextMealPreparationProgressV1 } from '@/lib/next-meal-preparation-client';
import {
  cancelPlanningActivity,
  getPlanningActivity,
  planningRouteLeft,
} from '@/lib/planning-activity';
import {
  notifyPlanningMealChanged,
  planningRecommendationReady,
} from '@/lib/planning-events';

import type { LocalFoodPhotoV1 } from '@nutrixx/food-knowledge';
import type {
  NextMealCandidateExplanationV1,
  PlanningCalibrationReportV1,
} from '@nutrixx/optimizer-engine';

const PAGE_SIZE = 30;

function localTimeNow(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 19);
}

function explanationLabel(explanation: NextMealCandidateExplanationV1): string {
  return explanation.reasonCodes.join(', ').replaceAll('-', ' ');
}

class PlanningReadFailure extends Error {
  constructor(
    readonly guidance: PlanningGuidance,
    cause: unknown,
  ) {
    super(guidance.text, { cause });
  }
}

async function readPlanningData<T>(
  read: () => Promise<T>,
  failureText: string,
): Promise<T> {
  try {
    return await read();
  } catch (failure) {
    if (failure instanceof Error && failure.name === 'AbortError')
      throw failure;
    throw new PlanningReadFailure(
      { text: failureText, links: ['storage'] },
      failure,
    );
  }
}

function storedRecommendation(
  planning: BrowserPlanningStore,
  signal?: AbortSignal,
) {
  return readPlanningData(
    () => planning.load(signal),
    'Planning could not open the saved recommendation. Review Storage Settings, then try again.',
  );
}

function RecoveryLinks({
  links,
}: {
  readonly links?: readonly PlanningRecoveryLink[];
}) {
  if (!links?.length) return null;
  return (
    <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
      {links.map((key) => (
        <Link
          className="underline"
          href={planningRecoveryLinks[key].href}
          key={key}
        >
          {planningRecoveryLinks[key].label}
        </Link>
      ))}
    </span>
  );
}

function percent(
  ratio: { readonly numerator: string; readonly denominator: string } | null,
): string {
  if (!ratio) return 'Collecting';
  return `${Math.round((Number(ratio.numerator) / Number(ratio.denominator)) * 100)}%`;
}

function EvidenceMetric({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string;
}) {
  return (
    <div className="rounded-xl border border-separator bg-background/60 p-3">
      <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-semibold">{value}</dd>
    </div>
  );
}

export function PlanningWorkspace() {
  const planning = useMemo(() => new BrowserPlanningStore(), []);
  const activity = usePlanningActivity();
  const foods = useMemo(
    () => ({
      searchFoods: (query: string, includeRecipes?: boolean) =>
        new BrowserStageTwoStore().searchFoods(query, includeRecipes),
    }),
    [],
  );
  const [snapshot, setSnapshot] = useState<LocalPlanningSnapshotV1 | null>(
    null,
  );
  const [calibration, setCalibration] =
    useState<PlanningCalibrationReportV1 | null>(null);
  const [inventoryOnly, setInventoryOnly] = useState(false);
  const [inventory, setInventory] = useState<
    readonly DeclaredInventoryItemV1[]
  >([]);
  const [confirmedInventory, setConfirmedInventory] =
    useState<ConfirmedInventoryV1>({ revision: 0, items: [] });
  const [showInventory, setShowInventory] = useState(false);
  const [pagination, setPagination] = useState<{
    readonly runId: string | null;
    readonly ranked: number;
    readonly unranked: number;
  }>({ runId: null, ranked: 0, unranked: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | PlanningGuidance | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [outcomeMessages, setOutcomeMessages] = useState<
    readonly PlanningGuidance[]
  >([]);
  const [partial, setPartial] = useState<Extract<
    NextMealOutcomeV1,
    { status: 'PARTIAL' }
  > | null>(null);
  const [planningProgress, setPlanningProgress] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  const [mealType, setMealType] = useState<
    'breakfast' | 'lunch' | 'dinner' | 'snack' | 'other'
  >('other');
  const [actualGrams, setActualGrams] = useState<string | null>(null);
  const [actualChoice, setActualChoice] = useState<FoodChoice | null>(null);
  const [actualTime, setActualTime] = useState('');
  const [changingFood, setChangingFood] = useState(false);
  const [recordedMealId, setRecordedMealId] = useState<string | null>(null);
  const activeOperation = useRef<AbortController | null>(null);

  useEffect(() => {
    const validUntil = snapshot?.run?.validUntil;
    if (!validUntil || !snapshot?.fresh) return;
    const timer = window.setTimeout(
      () =>
        setSnapshot((current) =>
          current?.run?.validUntil === validUntil
            ? { ...current, fresh: false }
            : current,
        ),
      Math.max(0, Date.parse(validUntil) - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [snapshot?.fresh, snapshot?.run?.validUntil]);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      if (activeOperation.current || document.visibilityState !== 'visible')
        return;
      void storedRecommendation(planning, controller.signal)
        .then((value) => {
          if (!activeOperation.current) setSnapshot(value);
        })
        .catch((failure: unknown) => {
          if (
            !activeOperation.current &&
            failure instanceof PlanningReadFailure
          )
            setError(failure.guidance);
        });
      void planning
        .loadCalibrationReport(controller.signal)
        .then((report) => {
          if (!activeOperation.current) setCalibration(report);
        })
        .catch(() => undefined);
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const onStorage = (event: StorageEvent) => {
      if (event.key === planningRecommendationReady) refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(planningRecommendationReady, refresh);
    return () => {
      controller.abort();
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(planningRecommendationReady, refresh);
    };
  }, [planning]);

  async function perform(
    action: (signal: AbortSignal) => Promise<void>,
    fallback?: PlanningGuidance,
  ): Promise<void> {
    activeOperation.current?.abort();
    const controller = new AbortController();
    activeOperation.current = controller;
    setBusy(true);
    setPublishing(false);
    setError(null);
    setNotice(null);
    setOutcomeMessages([]);
    setPartial(null);
    try {
      await action(controller.signal);
    } catch (failure) {
      if (failure instanceof Error && failure.name === 'AbortError') {
        setPlanningProgress('Operation canceled.');
        return;
      }
      setPlanningProgress(null);
      setError(
        failure instanceof PlanningReadFailure
          ? failure.guidance
          : (fallback ??
              (failure instanceof Error
                ? failure.message
                : 'Local planning is unavailable.')),
      );
    } finally {
      if (activeOperation.current === controller) {
        activeOperation.current = null;
        setBusy(false);
        setPublishing(false);
      }
    }
  }

  function cancelActiveOperation(): void {
    if (activity) {
      cancelPlanningActivity(activity.id);
      return;
    }
    activeOperation.current?.abort('cancelled-by-user');
    planning.cancelActiveWorkers();
    setPlanningProgress('Canceling the active operation…');
  }

  const presentOutcome = useCallback(function presentOutcome(
    result: NextMealOutcomeV1,
  ): void {
    const coverage =
      result.total === null || result.total === undefined
        ? 'The search stopped before catalog coverage was known.'
        : `Last reported progress: ${result.processed} of ${result.total} catalog entries processed.`;
    switch (result.status) {
      case 'READY':
        setPlanningProgress('Ranking ready. Review the ordered foods below.');
        break;
      case 'NEEDS_INPUT':
      case 'INFEASIBLE':
        setOutcomeMessages(planningInputMessages(result));
        setPlanningProgress(
          result.status === 'INFEASIBLE'
            ? 'None of the evaluated options meet the active constraints.'
            : 'Planning does not have enough information to give a recommendation.',
        );
        break;
      case 'PARTIAL':
        setSnapshot(null);
        setPartial(result);
        setPlanningProgress(null);
        break;
      case 'SEARCH_LIMIT':
        setPlanningProgress(
          `The search reached its time limit before it could publish a recommendation. ${coverage} Select Find my next meal to try again.`,
        );
        break;
      case 'OUT_OF_SCOPE':
        setOutcomeMessages(planningInputMessages(result));
        setPlanningProgress(
          'Planning could not recommend a meal for this profile.',
        );
        break;
      case 'CANCELLED':
        setPlanningProgress(
          `${result.reasonCodes.includes('cancelled-by-application') ? 'The app stopped the search.' : 'Operation canceled.'} ${coverage} Select Find my next meal to start a new search.`,
        );
        break;
      case 'ERROR':
        setError(planningRankingFailure(result.reasonCodes));
        setPlanningProgress(null);
        break;
    }
  }, []);

  const reportPlanningProgress = useCallback(function reportPlanningProgress(
    progress: NextMealPreparationProgressV1,
  ): void {
    if (!activeOperation.current) return;
    setPublishing(progress.stage === 'publishing-recommendation');
    setPlanningProgress(progress.message);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const existingActivity = getPlanningActivity();
    activeOperation.current = controller;
    void Promise.resolve()
      .then(async () => {
        if (signal.aborted) return;
        setBusy(true);
        setPlanningProgress('Checking for a current recommendation…');
        const [saved, stock] = await Promise.all([
          storedRecommendation(planning, signal),
          readPlanningData(
            () => planning.loadInventory(),
            'Planning could not read your saved inventory. Review Storage Settings, then reload Planning.',
          ),
        ]);
        if (signal.aborted) return;
        setConfirmedInventory(stock);
        setInventory(stock.items);
        const restricted =
          saved.run?.inventoryOnly === true && stock.revision > 0;
        setInventoryOnly(restricted);
        setSnapshot(saved);
        if (
          (saved.fresh && saved.run && !saved.loggedMealId) ||
          existingActivity ||
          getPlanningActivity()
        ) {
          setPlanningProgress(null);
        } else {
          setPlanningProgress('Starting the local ranking worker…');
          const result = await planning.refreshRecommendation(
            reportPlanningProgress,
            signal,
          );
          if (signal.aborted && activeOperation.current !== controller) return;
          if (!result || result.status === 'READY')
            setSnapshot(await storedRecommendation(planning, signal));
          if (result) presentOutcome(result);
          else setPlanningProgress(null);
        }
      })
      .catch((failure: unknown) => {
        if (activeOperation.current !== controller) return;
        if (signal.aborted) {
          setPlanningProgress('Operation canceled.');
        } else {
          setPlanningProgress(null);
          setError(
            failure instanceof PlanningReadFailure
              ? failure.guidance
              : planningRankingFailure(),
          );
        }
      })
      .finally(() => {
        if (activeOperation.current !== controller) return;
        activeOperation.current = null;
        setBusy(false);
        setPublishing(false);
        if (!signal.aborted)
          void planning
            .loadCalibrationReport(signal)
            .then((report) => {
              if (!signal.aborted) setCalibration(report);
            })
            .catch(() => undefined);
      });
    return () => {
      controller.abort(planningRouteLeft);
      activeOperation.current?.abort(planningRouteLeft);
      activeOperation.current = null;
    };
  }, [planning, presentOutcome, reportPlanningProgress]);

  const run = snapshot?.fresh && !snapshot.loggedMealId ? snapshot.run : null;
  const [planningPhotos, setPlanningPhotos] = useState<
    ReadonlyMap<string, LocalFoodPhotoV1>
  >(() => new Map());
  useEffect(() => {
    if (!run) return;
    let active = true;
    Promise.resolve()
      .then(() => new BrowserStageTwoStore().planningPhotos())
      .then((photos) => {
        if (active) setPlanningPhotos(photos);
      })
      .catch(() => {
        if (active) setPlanningPhotos(new Map());
      });
    return () => {
      active = false;
    };
  }, [run]);
  const ranked = run?.result.ranked ?? [];
  const explanations = new Map(
    run?.explanations.map((item) => [item.candidateKey, item]) ?? [],
  );
  const unranked =
    run?.explanations.filter((item) => item.classification !== 'COMPARABLE') ??
    [];
  const rankedPageCount = Math.max(1, Math.ceil(ranked.length / PAGE_SIZE));
  const unrankedPageCount = Math.max(1, Math.ceil(unranked.length / PAGE_SIZE));
  const currentPages =
    pagination.runId === (run?.runId ?? null)
      ? pagination
      : { runId: run?.runId ?? null, ranked: 0, unranked: 0 };
  const activeRankedPage = Math.min(currentPages.ranked, rankedPageCount - 1);
  const activeUnrankedPage = Math.min(
    currentPages.unranked,
    unrankedPageCount - 1,
  );
  const rankedPageRows = ranked.slice(
    activeRankedPage * PAGE_SIZE,
    (activeRankedPage + 1) * PAGE_SIZE,
  );
  const unrankedPageRows = unranked.slice(
    activeUnrankedPage * PAGE_SIZE,
    (activeUnrankedPage + 1) * PAGE_SIZE,
  );
  const selected = ranked.find(
    (row) => row.candidateKey === snapshot?.intention?.candidateKey,
  );
  const selectedExplanation = selected
    ? explanations.get(selected.candidateKey)
    : undefined;
  const confirmedGrams = actualGrams ?? selectedExplanation?.edibleGrams ?? '';

  function resetActualMeal(): void {
    setActualGrams(null);
    setActualChoice(null);
    setActualTime('');
    setChangingFood(false);
    setMealType('other');
  }
  const activeCalibration = calibration?.cohorts.at(-1) ?? null;
  const inventoryEdited = inventory !== confirmedInventory.items;
  const inventoryRequest = inventoryOnly
    ? {
        inventory: confirmedInventory.items,
        inventoryRevision: confirmedInventory.revision,
      }
    : { inventory: null };

  function changePage(kind: 'ranked' | 'unranked', pageIndex: number): void {
    setPagination((current) => {
      const sameRun = current.runId === (run?.runId ?? null);
      return {
        runId: run?.runId ?? null,
        ranked: kind === 'ranked' ? pageIndex : sameRun ? current.ranked : 0,
        unranked:
          kind === 'unranked' ? pageIndex : sameRun ? current.unranked : 0,
      };
    });
  }

  return (
    <div className="space-y-8">
      <section className="rounded-[2rem] border border-separator bg-surface p-6 sm:p-8">
        <h2 className="text-2xl font-semibold">Find your next meal</h2>
        <p className="mt-2 text-sm text-muted">
          Nutrixx ranks the installed local catalog using your recorded meals
          and available reference targets.
        </p>
        <label className="mt-5 flex items-center gap-3 text-sm">
          <input
            checked={inventoryOnly}
            disabled={busy}
            onChange={(event) => {
              setInventoryOnly(event.target.checked);
              setSnapshot(null);
            }}
            type="checkbox"
          />
          Use only ingredients I have available
        </label>
        <button
          className="mt-3 text-sm underline"
          type="button"
          onClick={() => setShowInventory((current) => !current)}
        >
          {showInventory ? 'Hide inventory editor' : 'Edit personal inventory'}
        </button>
        {inventoryOnly || showInventory ? (
          <div className="mt-5 space-y-4">
            <FoodPicker
              includeRecipes
              label="Add a food or ingredient you have"
              onSelect={(choice) =>
                !busy &&
                setInventory((current) =>
                  current.some((item) => item.choice.key === choice.key)
                    ? current
                    : [
                        ...current,
                        { choice, edibleGrams: choice.defaultGramWeight },
                      ],
                )
              }
              store={foods}
            />
            <ul className="space-y-2" aria-label="Available ingredients">
              {inventory.map((item) => (
                <li
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-separator p-3"
                  key={item.choice.key}
                >
                  <span className="min-w-32 flex-1">{item.choice.name}</span>
                  <label className="text-sm">
                    Available edible grams
                    <input
                      className="ml-2 w-28 rounded-lg border border-separator bg-background px-2 py-1"
                      inputMode="decimal"
                      disabled={busy}
                      value={item.edibleGrams}
                      onChange={(event) =>
                        setInventory((current) =>
                          current.map((entry) =>
                            entry.choice.key === item.choice.key
                              ? { ...entry, edibleGrams: event.target.value }
                              : entry,
                          ),
                        )
                      }
                    />
                  </label>
                  <label className="text-sm">
                    Expiration date (optional)
                    <input
                      className="ml-2 rounded-lg border border-separator bg-background px-2 py-1"
                      type="date"
                      disabled={busy}
                      value={item.expiryDate ?? ''}
                      onChange={(event) => {
                        const expiryDate = event.target.value;
                        setInventory((current) =>
                          current.map((entry) => {
                            if (entry.choice.key !== item.choice.key)
                              return entry;
                            const {
                              expiryDate: _oldDate,
                              expiresAt: _oldExpiry,
                              ...rest
                            } = entry;
                            return expiryDate
                              ? {
                                  ...rest,
                                  expiryDate,
                                  expiresAt:
                                    inventoryExpiryAfterLocalDate(expiryDate),
                                }
                              : rest;
                          }),
                        );
                      }}
                    />
                  </label>
                  <button
                    className="text-sm text-muted underline"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setInventory((current) =>
                        current.filter(
                          (entry) => entry.choice.key !== item.choice.key,
                        ),
                      )
                    }
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted">
              Stock is available through the expiration date. Update quantities
              here after preparation or eating, then confirm to save. Recording
              a meal leaves inventory unchanged.
            </p>
            {inventoryEdited ? (
              <div className="flex flex-wrap gap-4">
                <button
                  type="button"
                  className="rounded-xl border border-separator px-4 py-2 text-sm"
                  disabled={busy}
                  onClick={() => {
                    perform(async () => {
                      const saved = await planning.confirmInventory({
                        ...confirmedInventory,
                        items: inventory,
                      });
                      setConfirmedInventory(saved);
                      setInventory(saved.items);
                      setSnapshot(null);
                      setNotice(
                        'Inventory confirmed. Find your next meal to use the updated stock.',
                      );
                    }).catch(() =>
                      setError('Inventory could not be confirmed.'),
                    );
                  }}
                >
                  Confirm inventory changes
                </button>
                <button
                  type="button"
                  className="text-sm underline"
                  disabled={busy}
                  onClick={() => setInventory(confirmedInventory.items)}
                >
                  Discard inventory changes
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
        <button
          className="mt-6 rounded-xl bg-accent px-5 py-3 font-semibold text-accent-foreground disabled:opacity-50"
          disabled={
            busy ||
            activity !== null ||
            (inventoryOnly &&
              (inventoryEdited || confirmedInventory.revision === 0))
          }
          type="button"
          onClick={() => {
            setPlanningProgress('Starting the local ranking worker…');
            perform(async (signal) => {
              const result = await planning.createRecommendation(
                inventoryRequest,
                reportPlanningProgress,
                signal,
              );
              if (signal.aborted && activeOperation.current?.signal !== signal)
                return;
              setSnapshot(
                result.status === 'READY'
                  ? await storedRecommendation(planning, signal)
                  : null,
              );
              resetActualMeal();
              presentOutcome(result);
              setPagination({ runId: null, ranked: 0, unranked: 0 });
            }, planningRankingFailure()).catch(() =>
              setError(planningRankingFailure()),
            );
          }}
        >
          {busy || activity
            ? 'Ranking the local catalog…'
            : 'Find my next meal'}
        </button>
        {inventoryOnly &&
        (inventoryEdited || confirmedInventory.revision === 0) ? (
          <p className="mt-3 text-sm text-muted" role="status">
            {inventoryEdited
              ? 'Confirm your inventory changes before searching, or turn off the inventory filter.'
              : 'Add and confirm stock before searching with the inventory filter, or turn off the filter.'}
          </p>
        ) : null}
        <p className="mt-3 text-xs text-muted">
          Nutrixx assumes you have logged everything consumed. A short or
          incomplete history makes the general-wellness estimate less reliable;
          more recorded history can improve it. Review the actual food and
          amount before recording a meal.
        </p>
      </section>

      {error ? (
        <p
          className="rounded-xl border border-danger/30 p-4 text-danger"
          role="alert"
        >
          {typeof error === 'string' ? error : error.text}
          {typeof error === 'string' ? null : (
            <RecoveryLinks links={error.links ?? []} />
          )}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-xl border border-separator p-4" role="status">
          {notice}
        </p>
      ) : null}
      {outcomeMessages.length > 0 ? (
        <div className="rounded-xl border border-separator p-4" role="status">
          <ul aria-label="Why no meal was recommended" className="space-y-2">
            {outcomeMessages.map((message) => (
              <li key={message.text}>{message.text}</li>
            ))}
          </ul>
          <RecoveryLinks
            links={Array.from(
              new Set(outcomeMessages.flatMap(({ links }) => links ?? [])),
            )}
          />
        </div>
      ) : null}
      {activity || planningProgress ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/30 bg-accent/10 p-4 text-sm">
          <p role="status">{activity?.message ?? planningProgress}</p>
          {(activity ? activity.cancelable : busy && !publishing) ? (
            <button
              className="rounded-lg border border-separator px-3 py-1.5 font-semibold"
              onClick={cancelActiveOperation}
              type="button"
            >
              Cancel
            </button>
          ) : null}
        </div>
      ) : null}

      {partial ? (
        <section className="rounded-[2rem] border border-separator bg-surface p-6">
          <h2 className="text-xl font-semibold">Partial catalog ranking</h2>
          <p>
            {partial.reasonCodes.includes('catalog-parts-missing')
              ? 'Some installed catalog parts are missing.'
              : 'The search reached its time limit.'}{' '}
            {partial.processed} of {partial.total} entries were independently
            reviewed for this preview. The order applies only to those entries.
            A complete ranking is needed to select a suggestion.
          </p>
          {partial.reasonCodes.includes('catalog-parts-missing') ? (
            <p className="mt-2">
              Check the offline catalog on the dashboard before trying again.
              <RecoveryLinks links={['dashboard']} />
            </p>
          ) : (
            <p className="mt-2">Select Find my next meal to try again.</p>
          )}
          <ol className="mt-3 list-decimal space-y-1 pl-6">
            {partial.ranked.map(({ candidateKey, name, edibleGrams }) => (
              <li key={candidateKey}>
                {name} · {edibleGrams} g edible
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {run ? (
        <section className="rounded-[2rem] border border-separator bg-surface p-6 sm:p-8">
          <h2 className="text-2xl font-semibold">
            Ranked foods for your next meal
          </h2>
          <p className="mt-2 text-sm text-muted">
            {run.result.processed} of {run.result.total} catalog entries
            reviewed · {ranked.length} comparable.
          </p>
          <NextMealRunOverview run={run} />
          {ranked.length === 0 ? (
            <p className="mt-4 text-sm text-muted">
              Available evidence did not support a comparable option. Review the
              reasons below.
            </p>
          ) : null}
          <ol className="mt-5 space-y-3">
            {rankedPageRows.map((row) => {
              const explanation = explanations.get(row.candidateKey);
              return (
                <li
                  className="rounded-xl border border-separator bg-background/60 p-4"
                  key={row.candidateKey}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <FoodPhoto
                        photo={planningPhotos.get(row.candidateKey)}
                        photoKey={row.candidateKey}
                      />
                      <div>
                        <h3 className="font-semibold">
                          {row.rank}.{' '}
                          {explanation?.displayName ?? row.candidateKey}
                        </h3>
                        <p className="mt-1 text-sm text-muted">
                          Suggested portion: {explanation?.edibleGrams ?? '—'} g
                          edible
                        </p>
                      </div>
                    </div>
                    <button
                      className="rounded-xl border border-separator px-4 py-2 text-sm font-semibold disabled:opacity-50"
                      disabled={
                        busy ||
                        !snapshot?.fresh ||
                        snapshot.loggedMealId !== null
                      }
                      onClick={() => {
                        setPlanningProgress(
                          'Starting the local selection worker…',
                        );
                        perform(async (signal) => {
                          const intention = await planning.selectForDisplay(
                            run.runId,
                            row.candidateKey,
                            (progress) => setPlanningProgress(progress.message),
                            signal,
                          );
                          setSnapshot((current) =>
                            current?.run?.runId === run.runId
                              ? { ...current, intention }
                              : current,
                          );
                          resetActualMeal();
                          setPlanningProgress(
                            'Selection saved. Confirm what you actually ate below.',
                          );
                        }).catch(() =>
                          setError('The selected food could not be saved.'),
                        );
                      }}
                      type="button"
                    >
                      {snapshot?.intention?.candidateKey === row.candidateKey
                        ? 'Selected'
                        : 'Choose this food'}
                    </button>
                  </div>
                  {explanation?.comparisonCount ? (
                    <NextMealExplanation
                      explanation={explanation}
                      loadExplanation={(signal) =>
                        planning.loadExplanation(
                          run.runId,
                          row.candidateKey,
                          signal,
                        )
                      }
                      row={row}
                      run={run}
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
          <PaginationControls
            label="Ranked foods"
            onPageChange={(pageIndex) => changePage('ranked', pageIndex)}
            pageIndex={activeRankedPage}
            pageSize={PAGE_SIZE}
            total={ranked.length}
          />
          {unranked.length ? (
            <details className="mt-6">
              <summary className="cursor-pointer font-semibold">
                Other catalog entries and evidence limits ({unranked.length})
              </summary>
              <ul className="mt-3 max-h-80 space-y-2 overflow-y-auto text-sm">
                {unrankedPageRows.map((item) => (
                  <li
                    key={item.candidateKey}
                    className="rounded-lg border border-separator p-3"
                  >
                    {explanations.get(item.candidateKey)?.displayName ??
                      item.candidateKey}{' '}
                    · {item.classification.toLowerCase().replaceAll('_', ' ')}
                    <span className="ml-2 text-muted">
                      {explanationLabel(
                        explanations.get(item.candidateKey) ?? {
                          candidateKey: item.candidateKey,
                          displayName: item.candidateKey,
                          classification: item.classification,
                          reasonCodes: item.reasonCodes,
                        },
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <PaginationControls
                label="Other catalog entries"
                onPageChange={(pageIndex) => changePage('unranked', pageIndex)}
                pageIndex={activeUnrankedPage}
                pageSize={PAGE_SIZE}
                total={unranked.length}
              />
            </details>
          ) : null}
        </section>
      ) : null}

      {selected &&
      snapshot?.intention &&
      snapshot.fresh &&
      !snapshot.loggedMealId ? (
        <section className="rounded-[2rem] border border-accent/40 bg-surface p-6 sm:p-8">
          <h2 className="text-xl font-semibold">
            Record what you actually ate
          </h2>
          <p className="mt-2 text-sm text-muted">
            Selected: {explanations.get(selected.candidateKey)?.displayName} ·
            suggested {explanations.get(selected.candidateKey)?.edibleGrams} g.
          </p>
          <button
            className="mt-2 text-sm underline disabled:opacity-50"
            disabled={busy}
            type="button"
            onClick={() => {
              const intentionId = snapshot.intention!.intentionId;
              perform(async () => {
                await planning.clearIntention(intentionId);
                setSnapshot((current) =>
                  current?.intention?.intentionId === intentionId
                    ? { ...current, intention: null }
                    : current,
                );
                resetActualMeal();
                setPlanningProgress(
                  'Selection cleared. You can choose any ranked option.',
                );
              }).catch(() => setError('The selection could not be cleared.'));
            }}
          >
            Clear selection
          </button>
          <p className="mt-4 text-sm">
            Actual food or recipe:{' '}
            <strong>
              {actualChoice?.name ?? selectedExplanation?.displayName}
            </strong>
          </p>
          <button
            className="mt-2 text-sm underline disabled:opacity-50"
            disabled={busy}
            type="button"
            onClick={() => setChangingFood((current) => !current)}
          >
            {changingFood ? 'Close food search' : 'Change food or recipe'}
          </button>
          {changingFood ? (
            <FoodPicker
              includeRecipes
              label="Find what you ate"
              onSelect={(choice) => {
                setActualChoice(choice);
                setActualGrams(choice.defaultGramWeight);
                setChangingFood(false);
              }}
              store={foods}
            />
          ) : null}
          <div className="mt-4 flex flex-wrap gap-3">
            <label className="text-sm">
              Meal type
              <select
                className="mt-1 block rounded-xl border border-separator bg-background px-3 py-2"
                value={mealType}
                onChange={(event) =>
                  setMealType(event.target.value as typeof mealType)
                }
              >
                {['breakfast', 'lunch', 'dinner', 'snack', 'other'].map(
                  (kind) => (
                    <option key={kind} value={kind}>
                      {kind}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label className="text-sm">
              Actual edible grams
              <input
                className="mt-1 block rounded-xl border border-separator bg-background px-3 py-2"
                inputMode="decimal"
                value={confirmedGrams}
                onChange={(event) => setActualGrams(event.target.value)}
              />
            </label>
            <label className="text-sm">
              Actual date and time
              <input
                className="mt-1 block rounded-xl border border-separator bg-background px-3 py-2"
                type="datetime-local"
                step={1}
                value={actualTime}
                onChange={(event) => setActualTime(event.target.value)}
              />
            </label>
            <button
              className="self-end px-3 py-2 text-sm underline"
              type="button"
              onClick={() => setActualTime(localTimeNow())}
            >
              Use current time
            </button>
          </div>
          <button
            className="mt-5 rounded-xl bg-accent px-5 py-3 font-semibold text-accent-foreground disabled:opacity-50"
            disabled={busy || !confirmedGrams || !actualTime || changingFood}
            onClick={() => {
              perform(async (signal) => {
                const mealId = await planning.logAsEaten({
                  intentionId: snapshot.intention!.intentionId,
                  mealType,
                  occurredAt: new Date(actualTime).toISOString(),
                  edibleGrams: confirmedGrams,
                  ...(actualChoice ? { actualChoice } : {}),
                });
                setRecordedMealId(mealId);
                setSnapshot(null);
                resetActualMeal();
                if (signal.aborted) {
                  if (signal.reason !== 'cancelled-by-user')
                    notifyPlanningMealChanged(false);
                  return;
                }
                planning
                  .loadCalibrationReport(signal)
                  .then((report) => {
                    if (!signal.aborted) setCalibration(report);
                  })
                  .catch(() => undefined);
                setPlanningProgress(
                  'Meal recorded. Recalculating the next recommendation…',
                );
                let result;
                try {
                  result = await planning.refreshRecommendation(
                    reportPlanningProgress,
                    signal,
                  );
                  if (signal.aborted) {
                    if (signal.reason === 'cancelled-by-user')
                      setPlanningProgress(
                        'Recalculation canceled. Find your next meal when ready.',
                      );
                    else if (
                      result?.status === 'CANCELLED' &&
                      result.reasonCodes.includes('cancelled-by-application')
                    )
                      notifyPlanningMealChanged(false);
                    return;
                  }
                } catch {
                  if (signal.aborted) {
                    if (signal.reason !== 'cancelled-by-user')
                      notifyPlanningMealChanged(false);
                    else
                      setPlanningProgress(
                        'Recalculation canceled. Find your next meal when ready.',
                      );
                    return;
                  }
                  setError(
                    'The meal was recorded, but the next recommendation could not be recalculated.',
                  );
                  setPlanningProgress(null);
                  return;
                }
                if (!result || result.status === 'READY') {
                  setSnapshot(await storedRecommendation(planning, signal));
                  setNotice(
                    'Meal recorded. Your next recommendation is ready.',
                  );
                  setPlanningProgress(
                    'Feedback applied. Review the recalculated ranking below.',
                  );
                  setPagination({ runId: null, ranked: 0, unranked: 0 });
                  return;
                }
                presentOutcome(result);
              }).catch(() =>
                setError('The meal operation could not be completed.'),
              );
            }}
            type="button"
          >
            Record as eaten
          </button>
        </section>
      ) : null}
      {!busy && snapshot?.run && !snapshot.fresh && !snapshot.loggedMealId ? (
        <p
          role="status"
          className="rounded-xl border border-separator p-4 text-sm"
        >
          This recommendation expired or its inputs changed. Find your next meal
          to refresh it.
        </p>
      ) : null}
      {recordedMealId || snapshot?.loggedMealId ? (
        <p
          className="rounded-xl border border-separator p-4 text-sm"
          role="status"
        >
          Your actual meal was recorded.{' '}
          <Link
            className="underline"
            href={`/meals/${recordedMealId ?? snapshot?.loggedMealId}`}
          >
            View the meal
          </Link>
        </p>
      ) : null}
      {run ? (
        <section
          aria-labelledby="planning-shadow-heading"
          className="rounded-[2rem] border border-separator bg-surface p-6 sm:p-8"
        >
          <p className="text-sm font-semibold uppercase tracking-wider text-accent">
            Independent comparison
          </p>
          <h2
            className="mt-2 text-xl font-semibold"
            id="planning-shadow-heading"
          >
            Shadow solver review
          </h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
            A separate HiGHS mixed-integer model solved the next-action choice
            and reconstructed the complete hierarchy. The primary solver
            retained exclusive publication authority.
          </p>
          <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                [
                  'Solver',
                  `${run.shadowEvaluation.engine} ${run.shadowEvaluation.engineVersion}`,
                ],
                ['Review', run.shadowEvaluation.outcome.replaceAll('_', ' ')],
                [
                  'Top recommendation',
                  run.shadowEvaluation.recommendationAgreement
                    ? 'Agreement'
                    : 'Divergence',
                ],
                [
                  'Complete order',
                  run.shadowEvaluation.completeOrderAgreement
                    ? 'Agreement'
                    : 'Review required',
                ],
              ] as const
            ).map(([label, value]) => (
              <EvidenceMetric key={label} label={label} value={value} />
            ))}
          </dl>
        </section>
      ) : null}
      <section
        aria-labelledby="planning-calibration-heading"
        className="rounded-[2rem] border border-separator bg-surface p-6 sm:p-8"
      >
        <p className="text-sm font-semibold uppercase tracking-wider text-accent">
          Outcome evidence
        </p>
        <h2
          className="mt-2 text-xl font-semibold"
          id="planning-calibration-heading"
        >
          Planning feedback calibration
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted">
          Nutrixx links each recommendation to selection and recorded
          consumption. Metrics stay separated by engine and policy version. They
          provide evaluation evidence and never change planning policy
          automatically.
        </p>
        {activeCalibration ? (
          <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {(
              [
                ['Trials', String(activeCalibration.trialCount)],
                [
                  'Finalized',
                  `${activeCalibration.finalizedTrialCount}/${activeCalibration.requiredFinalizedTrials}`,
                ],
                ['Selection rate', percent(activeCalibration.selectionRate)],
                [
                  'Follow-through',
                  percent(activeCalibration.followThroughRate),
                ],
                [
                  'Top choice selected',
                  percent(activeCalibration.topRecommendationSelectionRate),
                ],
              ] as const
            ).map(([label, value]) => (
              <EvidenceMetric key={label} label={label} value={value} />
            ))}
          </dl>
        ) : (
          <p className="mt-4 text-sm text-muted">
            Your first completed planning trial will start this report.
          </p>
        )}
      </section>
    </div>
  );
}
