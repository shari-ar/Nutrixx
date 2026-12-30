import type { NextMealPreparationProgressV1 } from './next-meal-preparation-client';

const activityKey = 'nutrixx:planning-activity';
const cancelKey = 'nutrixx:planning-cancel';
export const planningRefreshLock = 'nutrixx:planning-refresh';
export const planningRouteLeft = 'planning-route-left';

interface PlanningActivity {
  readonly id: string;
  readonly message: string;
  readonly cancelable: boolean;
}

let owner: { activity: PlanningActivity; cancel: () => void } | null = null;
let lastRaw: string | null = null;
let lastActivity: PlanningActivity | null = null;

export function getPlanningActivity(): PlanningActivity | null {
  if (owner) return owner.activity;
  try {
    const raw = window.localStorage.getItem(activityKey);
    if (raw === lastRaw) return lastActivity;
    const value: unknown = raw === null ? null : JSON.parse(raw);
    lastRaw = raw;
    lastActivity =
      value &&
      typeof value === 'object' &&
      'id' in value &&
      typeof value.id === 'string' &&
      'message' in value &&
      typeof value.message === 'string' &&
      'cancelable' in value &&
      typeof value.cancelable === 'boolean'
        ? { id: value.id, message: value.message, cancelable: value.cancelable }
        : null;
    return lastActivity;
  } catch {
    return null;
  }
}

export function subscribePlanningActivity(listener: () => void): () => void {
  let observed: string | undefined;
  let observer: AbortController | undefined;
  const update = () => {
    const activity = getPlanningActivity();
    if (!owner && activity && activity.id !== observed && navigator.locks) {
      observed = activity.id;
      observer?.abort();
      observer = new AbortController();
      void navigator.locks
        .request(
          planningRefreshLock,
          { mode: 'shared', signal: observer.signal },
          () => {
            if (getPlanningActivity()?.id === activity.id) writeActivity(null);
          },
        )
        .catch(() => undefined);
    }
    listener();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === activityKey || event.key === null) update();
  };
  window.addEventListener(activityKey, update);
  window.addEventListener('storage', onStorage);
  update();
  return () => {
    observer?.abort();
    window.removeEventListener(activityKey, update);
    window.removeEventListener('storage', onStorage);
  };
}

function writeActivity(activity: PlanningActivity | null) {
  try {
    if (activity)
      window.localStorage.setItem(activityKey, JSON.stringify(activity));
    else window.localStorage.removeItem(activityKey);
  } catch {}
  window.dispatchEvent(new Event(activityKey));
}

export function cancelPlanningActivity(id: string): void {
  const activity = getPlanningActivity();
  if (activity?.id !== id || !activity.cancelable) return;
  if (owner) owner.cancel();
  else {
    try {
      window.localStorage.setItem(cancelKey, id);
      window.localStorage.removeItem(cancelKey);
    } catch {}
  }
}

export function startPlanningActivity(id: string, controller: AbortController) {
  const update = (message: string, cancelable: boolean) => {
    if (owner?.activity.id !== id) return;
    if (
      owner.activity.message === message &&
      owner.activity.cancelable === cancelable
    )
      return;
    owner.activity = { id, message, cancelable };
    writeActivity(owner.activity);
  };
  const cancel = () => {
    if (!owner?.activity.cancelable || owner.activity.id !== id) return;
    update('Canceling the next-meal search…', false);
    controller.abort('cancelled-by-user');
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === cancelKey && event.newValue === id) cancel();
  };
  const stop = () => {
    window.removeEventListener('storage', onStorage);
    if (owner?.activity.id !== id) return;
    owner = null;
    if (getPlanningActivity()?.id === id) writeActivity(null);
    else window.dispatchEvent(new Event(activityKey));
  };
  owner = {
    activity: {
      id,
      message: 'Starting the local ranking worker…',
      cancelable: true,
    },
    cancel,
  };
  window.addEventListener('storage', onStorage);
  writeActivity(owner.activity);
  return {
    report(progress: NextMealPreparationProgressV1) {
      if (!controller.signal.aborted)
        update(
          progress.message,
          progress.stage !== 'publishing-recommendation',
        );
    },
    stop,
  };
}
