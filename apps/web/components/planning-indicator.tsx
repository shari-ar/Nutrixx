'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncExternalStore } from 'react';

import {
  getPlanningActivity,
  subscribePlanningActivity,
} from '@/lib/planning-activity';

export function usePlanningActivity() {
  return useSyncExternalStore(
    subscribePlanningActivity,
    getPlanningActivity,
    () => null,
  );
}

export function PlanningIndicator() {
  const activity = usePlanningActivity();
  const pathname = usePathname();
  if (!activity) return null;
  return (
    <div className="border-t border-separator">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-6 py-2 text-xs">
        <Link
          className="shrink-0 font-semibold text-accent underline"
          href="/planning"
        >
          Next meal planning
        </Link>
        <span
          className="text-muted"
          role={pathname === '/planning' ? undefined : 'status'}
        >
          {activity.message}
        </span>
      </div>
    </div>
  );
}
