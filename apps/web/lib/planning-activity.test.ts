// @vitest-environment jsdom

import { expect, it, vi } from 'vitest';

import {
  getPlanningActivity,
  startPlanningActivity,
  subscribePlanningActivity,
} from './planning-activity';

it('publishes an active stage, accepts cancellation for its own attempt, and clears on finish', () => {
  const observed = vi.fn();
  const unsubscribe = subscribePlanningActivity(observed);
  const controller = new AbortController();
  const activity = startPlanningActivity('active-attempt', controller);
  const cancelFromAnotherTab = (id: string) =>
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'nutrixx:planning-cancel',
        newValue: id,
      }),
    );
  try {
    activity.report({
      status: 'PROGRESS',
      stage: 'classifying-catalog',
      message: 'Classifying foods',
    });
    expect(observed).toHaveBeenCalled();
    expect(
      JSON.parse(localStorage.getItem('nutrixx:planning-activity') ?? '{}'),
    ).toMatchObject({
      id: 'active-attempt',
      message: 'Classifying foods',
      cancelable: true,
    });
    cancelFromAnotherTab('old-attempt');
    expect(controller.signal.aborted).toBe(false);
    cancelFromAnotherTab('active-attempt');
    expect(controller.signal.reason).toBe('cancelled-by-user');
    expect(getPlanningActivity()?.cancelable).toBe(false);
  } finally {
    activity.stop();
    unsubscribe();
  }
  expect(getPlanningActivity()).toBeNull();
});

it('protects publication from a cancellation request received across tabs', () => {
  const controller = new AbortController();
  const activity = startPlanningActivity('publishing-attempt', controller);
  try {
    activity.report({
      status: 'PROGRESS',
      stage: 'publishing-recommendation',
      message: 'Saving recommendation',
    });
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'nutrixx:planning-cancel',
        newValue: 'publishing-attempt',
      }),
    );
    expect(getPlanningActivity()).toMatchObject({ cancelable: false });
    expect(controller.signal.aborted).toBe(false);
  } finally {
    activity.stop();
  }
});
