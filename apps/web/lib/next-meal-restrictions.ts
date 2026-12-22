import { CanonicalIdSchema } from '@nutrixx/canonical-schema';

import type { FoodChoice } from './browser-stage-two';
import type { NextMealRankingRequest } from '@nutrixx/optimizer-engine';

type Exclusions = NextMealRankingRequest['candidates']['exclusions'];

const allergyLabels = new Map([
  ['milk allergy', 'milk'],
  ['egg allergy', 'egg'],
  ['fish allergy', 'fish'],
  ['crustacean shellfish allergy', 'crustacean-shellfish'],
  ['tree nut allergy', 'tree-nut'],
  ['peanut allergy', 'peanut'],
  ['wheat allergy', 'wheat'],
  ['soy allergy', 'soy'],
  ['sesame allergy', 'sesame'],
]);

function exactExclusion(value: string) {
  const parts = /^(exclude-food|exclude-recipe):([^ ]+) (.+)$/.exec(value);
  if (!parts) return null;
  const id = CanonicalIdSchema.safeParse(parts[2]);
  if (!id.success) return null;
  return { kind: parts[1], id: id.data, label: parts[3]! };
}

export function exactExclusionLabel(value: string): string | null {
  return exactExclusion(value)?.label ?? null;
}

export function encodeExactExclusion(choice: FoodChoice): string {
  const reference = choice.reference;
  const key =
    reference.kind === 'food'
      ? `exclude-food:${reference.foodId}`
      : `exclude-recipe:${reference.recipeId}`;
  return `${key} ${choice.name.slice(0, 140).trim()}`;
}

export function planningExclusions(
  values: readonly string[],
): Exclusions | null {
  const foodIds = new Set<string>();
  const recipeIds = new Set<string>();
  const allergenCodes = new Set<string>();
  for (const value of values) {
    const exact = exactExclusion(value);
    if (exact) {
      (exact.kind === 'exclude-food' ? foodIds : recipeIds).add(exact.id);
      continue;
    }
    const code = allergyLabels.get(value.trim().toLowerCase());
    if (!code) return null;
    allergenCodes.add(code);
  }
  return {
    foodIds: [],
    recipeIds: [],
    ingredientFoodIds: [],
    allergenCodes: Array.from(allergenCodes).sort(),
    ...(foodIds.size + recipeIds.size > 0
      ? {
          exactCandidates: {
            foodIds: Array.from(foodIds).sort(),
            recipeIds: Array.from(recipeIds).sort(),
          },
        }
      : {}),
  };
}
