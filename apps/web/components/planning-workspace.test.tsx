import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PlanningWorkspace } from './planning-workspace';

const planning = vi.hoisted(() => ({
  cancelActiveWorkers: vi.fn(),
  clearIntention: vi.fn(),
  createRecommendation: vi.fn(),
  load: vi.fn(),
  loadInventory: vi.fn(() => Promise.resolve({ revision: 0, items: [] })),
  loadCalibrationReport: vi.fn(),
  logAsEaten: vi.fn(),
  recommendationIsPending: true,
  receivedSignals: [] as AbortSignal[],
}));

vi.mock('@/components/food-picker', () => ({
  FoodPicker: ({
    onSelect,
  }: {
    onSelect: (choice: { name: string; defaultGramWeight: string }) => void;
  }) => (
    <button
      type="button"
      onClick={() =>
        onSelect({ name: 'Actual recipe', defaultGramWeight: '120' })
      }
    >
      Pick actual recipe
    </button>
  ),
}));

vi.mock('@/lib/browser-planning', () => ({
  BrowserPlanningStore: class {
    public load() {
      return planning.load();
    }

    public loadInventory() {
      return planning.loadInventory();
    }

    public refreshRecommendation(
      onProgress: (progress: { readonly message: string }) => void,
      signal: AbortSignal,
    ) {
      return this.createRecommendation({ inventory: null }, onProgress, signal);
    }

    public createRecommendation(
      _options: unknown,
      onProgress: (progress: { readonly message: string }) => void,
      signal: AbortSignal,
    ) {
      planning.receivedSignals.push(signal);
      onProgress({ message: 'Ranking catalog…' });
      const outcome = planning.createRecommendation();
      if (outcome) return Promise.resolve(outcome);
      if (!planning.recommendationIsPending)
        return Promise.resolve({ status: 'READY', runId: 'recalculated-run' });
      return new Promise<never>((_resolve, reject) => {
        signal.addEventListener(
          'abort',
          () => {
            const error = new Error('Canceled');
            error.name = 'AbortError';
            reject(error);
          },
          { once: true },
        );
      });
    }

    public loadCalibrationReport() {
      return planning.loadCalibrationReport();
    }

    public cancelActiveWorkers() {
      planning.cancelActiveWorkers();
    }

    public clearIntention(intentionId: string) {
      return planning.clearIntention(intentionId);
    }

    public logAsEaten(options: unknown) {
      planning.logAsEaten(options);
      return Promise.resolve('00000000-0000-4000-8000-000000000010');
    }
  },
}));

function selectedSnapshot() {
  const candidateKey =
    'food:fixture-release:00000000-0000-4000-8000-000000000001:1';
  return {
    fresh: true,
    loggedMealId: null,
    intention: {
      intentionId: '00000000-0000-4000-8000-000000000020',
      candidateKey,
    },
    run: {
      runId: 'fixture-run',
      validUntil: new Date(Date.now() + 60_000).toISOString(),
      shadowEvaluation: {
        engine: 'HIGHS',
        engineVersion: '1.15.0',
        outcome: 'MATCH',
        recommendationAgreement: true,
        completeOrderAgreement: true,
      },
      input: {
        planningPolicy: {
          horizonDays: 3,
          opportunitiesPerDay: 3,
          robustScenarios: [
            { scenarioId: 'expected-schedule', missedFutureOpportunities: 0 },
            {
              scenarioId: 'one-opportunity-lost',
              missedFutureOpportunities: 1,
            },
          ],
        },
        candidates: { requestedAt: '2026-10-12T12:00:00.000Z' },
        temporalRules: [{ ruleId: 'iron-current-day' }],
      },
      appliedTemporalRules: [
        {
          ruleId: 'iron-current-day',
          decision: 'FULL_HORIZON_AVAILABLE',
        },
      ],
      result: {
        processed: 1,
        total: 1,
        ranked: [
          {
            candidateKey,
            rank: 1,
            score: { numerator: '1', denominator: '2' },
          },
        ],
      },
      explanations: [
        {
          candidateKey,
          classification: 'COMPARABLE',
          displayName: 'Test food',
          reasonCodes: ['validated-comparable'],
          edibleGrams: '100',
          comparisonCount: 0,
        },
      ],
    },
  };
}

function mockEmptySnapshot() {
  planning.load.mockResolvedValue({
    run: null,
    fresh: false,
    intention: null,
    loggedMealId: null,
  });
  planning.loadCalibrationReport.mockResolvedValue({ cohorts: [] });
}

describe('planning workspace guidance', () => {
  it('explains confirmed upper-limit and restriction conflicts with links to review them', async () => {
    mockEmptySnapshot();
    planning.createRecommendation.mockReturnValueOnce({
      status: 'INFEASIBLE',
      reasonCodes: ['hard-limit-exceeded:sodium-day', 'excluded-allergen'],
    });
    render(<PlanningWorkspace />);

    expect(
      await screen.findByText(
        'None of the evaluated options meet the active constraints.',
      ),
    ).toBeInTheDocument();
    const reasons = screen.getByRole('list', {
      name: 'Why no meal was recommended',
    });
    expect(reasons).toHaveTextContent('above an active nutrient upper limit');
    expect(reasons).toHaveTextContent(
      'match a food, recipe, ingredient, or allergen restriction',
    );
    expect(reasons).not.toHaveTextContent('sodium-day');
    expect(
      screen.getByRole('link', { name: 'Review recorded meals' }),
    ).toHaveAttribute('href', '/meals');
    expect(screen.getByRole('link', { name: 'Edit profile' })).toHaveAttribute(
      'href',
      '/start',
    );
  });

  it('separates missing evidence from confirmed conflicts and keeps unknown codes out of the message', async () => {
    mockEmptySnapshot();
    planning.createRecommendation.mockReturnValueOnce({
      status: 'NEEDS_INPUT',
      reasonCodes: [
        'hard-limit-evidence-unresolved:sodium-day',
        'hard-limit-evidence-unresolved:iron-day',
        'internal-reason',
      ],
    });
    render(<PlanningWorkspace />);

    const reasons = await screen.findByRole('list', {
      name: 'Why no meal was recommended',
    });
    expect(reasons).toHaveTextContent('did not have enough nutrient data');
    expect(reasons).not.toHaveTextContent(
      'above an active nutrient upper limit',
    );
    expect(reasons).not.toHaveTextContent(
      /sodium-day|iron-day|internal-reason/,
    );
    expect(
      await screen.findAllByText(/did not have enough nutrient data/),
    ).toHaveLength(1);
    expect(
      screen.getByRole('link', { name: 'Open Dashboard' }),
    ).toHaveAttribute('href', '/dashboard');
  });

  it.each([
    ['planning-eligibility-undisclosed', /eligibility is unanswered/],
    [
      'planning-population-out-of-scope',
      /not available for the age or circumstances/,
    ],
  ])(
    'explains %s and links to eligibility settings',
    async (reason, message) => {
      mockEmptySnapshot();
      planning.createRecommendation.mockReturnValueOnce({
        status: 'OUT_OF_SCOPE',
        reasonCodes: [reason],
      });
      render(<PlanningWorkspace />);

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: 'Open planning settings' }),
      ).toHaveAttribute('href', '/settings#planning-settings');
    },
  );

  it('reports a saved inventory read failure without blaming the saved recommendation', async () => {
    mockEmptySnapshot();
    planning.loadInventory.mockRejectedValueOnce(
      new Error('Internal storage details'),
    );
    planning.createRecommendation.mockClear();
    render(<PlanningWorkspace />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('could not read your saved inventory');
    expect(alert).not.toHaveTextContent(
      /saved recommendation|Internal storage details/,
    );
    expect(
      screen.getByRole('link', { name: 'Open Storage Settings' }),
    ).toHaveAttribute('href', '/settings');
    expect(planning.createRecommendation).not.toHaveBeenCalled();
  });
});

describe('planning workspace lifecycle', () => {
  it('starts automatically without a current run and lets the user cancel', async () => {
    planning.recommendationIsPending = true;
    planning.load.mockResolvedValue({
      run: null,
      fresh: false,
      intention: null,
      loggedMealId: null,
    });
    planning.loadCalibrationReport.mockResolvedValue({
      cohorts: [],
    });
    planning.cancelActiveWorkers.mockClear();
    planning.createRecommendation.mockClear();
    planning.receivedSignals.length = 0;
    render(<PlanningWorkspace />);

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

    expect(planning.receivedSignals[0]?.aborted).toBe(true);
    expect(planning.cancelActiveWorkers).toHaveBeenCalled();
    expect(await screen.findByText('Operation canceled.')).toBeInTheDocument();
  });

  it('reuses a fresh selection and clears it without ranking or logging', async () => {
    planning.load.mockResolvedValue(selectedSnapshot());
    planning.loadCalibrationReport.mockResolvedValue({ cohorts: [] });
    planning.createRecommendation.mockClear();
    planning.logAsEaten.mockClear();
    planning.clearIntention.mockResolvedValue(undefined);
    render(<PlanningWorkspace />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Clear selection' }),
    );
    expect(await screen.findByText(/Selection cleared/)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Record as eaten' }),
    ).toBeNull();
    expect(planning.createRecommendation).not.toHaveBeenCalled();
    expect(planning.logAsEaten).not.toHaveBeenCalled();
  });

  it('directs the user to the dashboard when local inputs cannot be read', async () => {
    planning.load.mockResolvedValue({
      run: null,
      fresh: false,
      intention: null,
      loggedMealId: null,
    });
    planning.loadCalibrationReport.mockResolvedValue({ cohorts: [] });
    planning.createRecommendation.mockReturnValueOnce({
      status: 'ERROR',
      reasonCodes: ['planning-inputs-unreadable'],
    });
    render(<PlanningWorkspace />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Planning could not read your local meals or food catalog.',
    );
    expect(
      screen.getByRole('link', { name: 'Open Dashboard' }),
    ).toHaveAttribute('href', '/dashboard');
  });

  it('recalculates immediately after the actual meal is recorded', async () => {
    planning.recommendationIsPending = false;
    planning.load.mockResolvedValue(selectedSnapshot());
    planning.loadCalibrationReport.mockResolvedValue({
      cohorts: [],
    });
    planning.createRecommendation.mockClear();
    planning.logAsEaten.mockClear();
    render(<PlanningWorkspace />);

    fireEvent.click(
      await screen.findByRole('button', { name: 'Change food or recipe' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Pick actual recipe' }));
    fireEvent.change(screen.getByLabelText('Actual edible grams'), {
      target: { value: '85' },
    });
    fireEvent.change(screen.getByLabelText('Actual date and time'), {
      target: { value: '2026-10-12T10:30' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Record as eaten' }));

    await waitFor(() => expect(planning.logAsEaten).toHaveBeenCalledOnce());
    expect(planning.logAsEaten).toHaveBeenCalledWith(
      expect.objectContaining({
        actualChoice: expect.objectContaining({ name: 'Actual recipe' }),
        edibleGrams: '85',
        occurredAt: new Date('2026-10-12T10:30').toISOString(),
      }),
    );
    await waitFor(() =>
      expect(planning.createRecommendation).toHaveBeenCalledOnce(),
    );
    expect(
      await screen.findByText(/Your next recommendation is ready\./),
    ).toBeInTheDocument();
    expect(screen.getByText('Shadow solver review')).toBeInTheDocument();
    expect(screen.getByText('HIGHS 1.15.0')).toBeInTheDocument();
    expect(screen.getAllByText('Agreement')).toHaveLength(2);
  });

  it('keeps the recorded meal accessible when recalculation is canceled', async () => {
    planning.recommendationIsPending = true;
    planning.load.mockResolvedValue(selectedSnapshot());
    planning.loadCalibrationReport.mockResolvedValue({ cohorts: [] });
    render(<PlanningWorkspace />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Use current time' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Record as eaten' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(
      await screen.findByText(/Recalculation canceled/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View the meal' })).toHaveAttribute(
      'href',
      '/meals/00000000-0000-4000-8000-000000000010',
    );
    expect(
      screen.queryByRole('button', { name: 'Record as eaten' }),
    ).toBeNull();
  });
});
