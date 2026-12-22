import type { NextMealOutcomeV1 } from '@/lib/next-meal-outcome';

export const planningRecoveryLinks = {
  dashboard: { href: '/dashboard', label: 'Open Dashboard' },
  meals: { href: '/meals', label: 'Review recorded meals' },
  nutrition: { href: '/nutrition', label: 'Open Nutrition' },
  profile: { href: '/start', label: 'Edit profile' },
  settings: {
    href: '/settings#planning-settings',
    label: 'Open planning settings',
  },
  storage: { href: '/settings', label: 'Open Storage Settings' },
} as const;

export type PlanningRecoveryLink = keyof typeof planningRecoveryLinks;

export interface PlanningGuidance {
  readonly text: string;
  readonly links?: readonly PlanningRecoveryLink[];
}

const inputGuidance = new Map<string, PlanningGuidance>([
  [
    'starting-profile-required',
    {
      text: 'Complete your starting profile before requesting a recommendation.',
      links: ['profile'],
    },
  ],
  [
    'nutrition-market-required',
    {
      text: 'Choose your nutrition reference region before requesting a recommendation.',
      links: ['nutrition'],
    },
  ],
  [
    'local-catalog-required',
    {
      text: 'Install the offline food catalog from the dashboard before ranking foods.',
      links: ['dashboard'],
    },
  ],
  [
    'catalog-parts-missing',
    {
      text: 'Parts of the offline food catalog are missing. Open the dashboard to check the installation.',
      links: ['dashboard'],
    },
  ],
  [
    'planning-inputs-changed',
    {
      text: 'Your planning data changed during the search. Select Find my next meal to use the latest data.',
    },
  ],
  [
    'unverified-food-restrictions',
    {
      text: 'Planning could not verify a saved food restriction. Check that your restrictions are recorded accurately under Edit profile.',
      links: ['profile'],
    },
  ],
  [
    'restriction-evidence-unresolved',
    {
      text: 'Some options could not be checked against your restrictions because verified ingredient or allergen information was missing. Check the catalog for updates.',
      links: ['dashboard'],
    },
  ],
  [
    'travel-day-reference-unavailable',
    {
      text: 'A change of time zone left a nutrition reference day unresolved. Review the pending day in Nutrition.',
      links: ['nutrition'],
    },
  ],
  [
    'comparable-nutrient-evidence-required',
    {
      text: 'Planning needs enough comparable nutrient data to rank options. Review your recorded meals and check that the offline catalog is installed.',
      links: ['meals', 'dashboard'],
    },
  ],
  [
    'temporal-policy-not-effective',
    {
      text: 'The saved nutrition time rules are not available for this search date. Check your device date and time, then try again.',
    },
  ],
  [
    'inventory-source-changed',
    {
      text: 'An ingredient in your inventory no longer matches the current catalog. Select it again and confirm your inventory changes.',
    },
  ],
  [
    'inventory-revision-changed',
    {
      text: 'Inventory changed in another view. Reload Planning to use the latest confirmed stock.',
    },
  ],
  [
    'inventory-insufficient',
    {
      text: 'Some options need more stock than you confirmed. Update your inventory or turn off Use only ingredients I have available to search the full catalog.',
    },
  ],
  [
    'edible-portion-unresolved',
    {
      text: 'Some foods lack the preparation or edible portion information needed to compare them. Check the catalog for updates.',
      links: ['dashboard'],
    },
  ],
  [
    'candidate-corpus-empty',
    {
      text: 'There are no catalog options available to rank. Open the dashboard to check the offline food catalog.',
      links: ['dashboard'],
    },
  ],
  [
    'continuation-search-infeasible',
    {
      text: 'Some options could not lead to a meal plan that satisfies the active constraints. Review your recorded meals and confirm your inventory is current.',
      links: ['meals'],
    },
  ],
  [
    'planning-eligibility-undisclosed',
    {
      text: 'Planning eligibility is unanswered. Review the eligibility question in Settings if you want to provide an answer.',
      links: ['settings'],
    },
  ],
  [
    'planning-population-out-of-scope',
    {
      text: 'Planning is not available for the age or circumstances recorded in your profile. Review your eligibility details in Settings if they are inaccurate or out of date.',
      links: ['settings'],
    },
  ],
]);

const inputGuidanceByPrefix: readonly (readonly [string, PlanningGuidance])[] =
  [
    [
      'hard-limit-exceeded:',
      {
        text: 'Some options would put the recorded intake above an active nutrient upper limit. Check that your recorded foods and amounts are accurate.',
        links: ['meals'],
      },
    ],
    [
      'hard-limit-evidence-unresolved:',
      {
        text: 'Planning did not have enough nutrient data to check some options against an active upper limit. Review your recorded meals and check the offline catalog for updates.',
        links: ['meals', 'dashboard'],
      },
    ],
    [
      'history-evidence-unresolved:',
      {
        text: 'There is not enough usable meal history for the current comparison window. Review your recorded meals and the history window selected in Settings.',
        links: ['meals', 'settings'],
      },
    ],
    [
      'comparison-evidence-unresolved:',
      {
        text: 'Some options lack the nutrient values needed to compare them. Check the catalog for updates.',
        links: ['dashboard'],
      },
    ],
    [
      'excluded-',
      {
        text: 'Some options match a food, recipe, ingredient, or allergen restriction on your profile. Review your restrictions if they are inaccurate or out of date.',
        links: ['profile'],
      },
    ],
  ];

export function planningInputMessages(
  result: Extract<
    NextMealOutcomeV1,
    { status: 'NEEDS_INPUT' | 'INFEASIBLE' | 'OUT_OF_SCOPE' }
  >,
): readonly PlanningGuidance[] {
  const messages = new Map<string, PlanningGuidance>();
  for (const code of result.reasonCodes) {
    const message = inputGuidance.get(code) ??
      inputGuidanceByPrefix.find(([prefix]) =>
        code.startsWith(prefix),
      )?.[1] ?? {
        text: 'Planning could not identify a specific fix for every option. Review your inputs before requesting another search.',
      };
    messages.set(message.text, message);
  }
  return messages.size > 0
    ? Array.from(messages.values())
    : [
        {
          text: 'Review your planning settings before requesting another search.',
          links: ['settings'],
        },
      ];
}

const rankingFailures = new Map<string, PlanningGuidance>([
  [
    'http-403',
    {
      text: 'Access to a required planning file was denied. Check the catalog on the dashboard before trying again.',
      links: ['dashboard'],
    },
  ],
  [
    'local-storage-full',
    {
      text: 'Browser storage is full. Free up space on your device, then request a new ranking.',
      links: ['storage'],
    },
  ],
  [
    'planning-inputs-unreadable',
    {
      text: 'Planning could not read your local meals or food catalog. Check the catalog on the dashboard and review Storage Settings.',
      links: ['dashboard', 'storage'],
    },
  ],
  [
    'catalog-ranking-failed',
    {
      text: 'Planning could not rank the installed catalog. Reload the page and request a new ranking.',
    },
  ],
  [
    'planning-review-failed',
    {
      text: 'Planning could not verify the ranking, so no recommendation was shown. Reload the page and request a new ranking.',
    },
  ],
  [
    'recommendation-write-failed',
    {
      text: 'Planning could not save the recommendation. Review Storage Settings, then request a new ranking.',
      links: ['storage'],
    },
  ],
  [
    'worker-failed',
    {
      text: 'The browser could not run the planning worker. Reload the page and request a new ranking.',
    },
  ],
]);

export function planningRankingFailure(
  reasonCodes: readonly string[] = [],
): PlanningGuidance {
  return (
    reasonCodes.map((code) => rankingFailures.get(code)).find(Boolean) ?? {
      text: 'Planning could not complete the search. Reload the page and try Find my next meal again.',
    }
  );
}
