export const planningMealChanged = 'nutrixx:planning-meal-changed';
export const planningRecommendationReady =
  'nutrixx:planning-recommendation-ready';

export function notifyPlanningMealChanged(fromPlanning: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(planningMealChanged, { detail: fromPlanning }),
  );
}

export function notifyPlanningRecommendationReady(runId: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(planningRecommendationReady));
  try {
    window.localStorage.setItem(planningRecommendationReady, runId);
  } catch {}
}
