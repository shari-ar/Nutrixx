import type { PlanningFeasibilityDiagnosisV1 } from '@nutrixx/optimizer-engine';

const NEXT_MEAL_WORKER_BUDGET_VERSION = 'next-meal-worker-budget-v1';
export const NEXT_MEAL_WORKER_LIMIT_MS = 300_000;
export const NEXT_MEAL_PARTIAL_AFTER_MS = 240_000;

type ReasonedOutcome<Status extends string> = {
  [Key in Status]: {
    readonly status: Key;
    readonly reasonCodes: readonly string[];
  };
}[Status];

export type NextMealOutcomeValueV1 =
  | { readonly status: 'READY'; readonly resultHash: string }
  | {
      readonly status: 'NEEDS_INPUT';
      readonly reasonCodes: readonly string[];
      readonly diagnosis?: PlanningFeasibilityDiagnosisV1;
    }
  | (ReasonedOutcome<'INFEASIBLE'> & {
      readonly diagnosis: PlanningFeasibilityDiagnosisV1;
    })
  | {
      readonly status: 'PARTIAL';
      readonly reasonCodes: readonly string[];
      readonly missingCount: number;
      readonly scope: {
        readonly evaluatedCandidateKeys: readonly string[];
        readonly missingCatalogParts?: readonly number[];
        readonly catalogReleaseId?: string;
      };
      readonly ranked: readonly {
        readonly candidateKey: string;
        readonly name: string;
        readonly edibleGrams: string;
      }[];
    }
  | {
      readonly status: 'SEARCH_LIMIT';
      readonly reasonCodes: readonly string[];
      readonly limitMs: number;
    }
  | ReasonedOutcome<'OUT_OF_SCOPE' | 'CANCELLED' | 'ERROR'>;

export interface NextMealOutcomeCheckpointV1 {
  readonly phase:
    | 'preparing'
    | 'classifying'
    | 'scoring'
    | 'validating'
    | 'publishing';
  readonly processed: number;
  readonly total: number | null;
  readonly inputFingerprint: string | null;
  readonly policyVersions: Readonly<Record<string, string>>;
}

export interface NextMealAttemptV1 {
  readonly requestId: string;
  readonly runId: string;
}

export type NextMealOutcomeV1 = NextMealOutcomeValueV1 &
  NextMealOutcomeCheckpointV1 &
  NextMealAttemptV1 & {
    readonly completedAt: string;
    readonly reasonCodes: readonly string[];
  };

export const initialNextMealCheckpoint: NextMealOutcomeCheckpointV1 = {
  phase: 'preparing',
  processed: 0,
  total: null,
  inputFingerprint: null,
  policyVersions: { workerBudget: NEXT_MEAL_WORKER_BUDGET_VERSION },
};

export function completeNextMealOutcome(
  attempt: NextMealAttemptV1,
  checkpoint: NextMealOutcomeCheckpointV1,
  value: NextMealOutcomeValueV1,
): NextMealOutcomeV1 {
  return {
    ...attempt,
    ...checkpoint,
    ...value,
    reasonCodes: value.status === 'READY' ? [] : value.reasonCodes,
    completedAt: new Date().toISOString(),
  };
}
