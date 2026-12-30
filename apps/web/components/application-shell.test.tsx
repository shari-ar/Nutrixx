import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { notifyPlanningMealChanged } from '@/lib/planning-events';

import { ApplicationShell } from './application-shell';

const navigation = vi.hoisted(() => ({
  pathname: '/meals',
  replace: vi.fn(),
  load: vi.fn(),
  refreshRecommendation: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ replace: navigation.replace }),
}));

vi.mock('@/lib/browser-onboarding', () => ({
  BrowserOnboardingStore: class {
    load = navigation.load;
  },
}));

vi.mock('@/lib/browser-planning', () => ({
  BrowserPlanningStore: class {
    refreshRecommendation = navigation.refreshRecommendation;
  },
}));

vi.mock('@/components/navbar', () => ({
  Navbar: ({ onboardingComplete }: { onboardingComplete: boolean }) => (
    <nav>{onboardingComplete ? <span>Meals</span> : <span>Start</span>}</nav>
  ),
}));

beforeEach(() => {
  navigation.pathname = '/meals';
  navigation.load.mockReset();
  navigation.replace.mockReset();
  navigation.refreshRecommendation.mockReset().mockResolvedValue(null);
});

describe('ApplicationShell', () => {
  it('keeps private routes unavailable until the starting profile exists', async () => {
    navigation.load.mockResolvedValueOnce(null);
    render(
      <ApplicationShell>
        <p>Private meal content</p>
      </ApplicationShell>,
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      /starting your local profile/i,
    );
    expect(screen.queryByText('Private meal content')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('/start'),
    );
  });

  it('opens private navigation after the one-time profile is present', async () => {
    navigation.load.mockResolvedValueOnce({
      ownerSubjectId: 'profile-present',
    });
    render(
      <ApplicationShell>
        <p>Private meal content</p>
      </ApplicationShell>,
    );

    expect(await screen.findByText('Private meal content')).toBeInTheDocument();
    expect(screen.getByText('Meals')).toBeInTheDocument();
  });

  it('checks Planning on a non-Planning route and again after a meal is committed', async () => {
    navigation.load.mockResolvedValueOnce({
      ownerSubjectId: 'profile-present',
    });
    render(
      <ApplicationShell>
        <p>Meals page</p>
      </ApplicationShell>,
    );

    await waitFor(() =>
      expect(navigation.refreshRecommendation).toHaveBeenCalledTimes(1),
    );
    notifyPlanningMealChanged(false);
    await waitFor(() =>
      expect(navigation.refreshRecommendation).toHaveBeenCalledTimes(2),
    );
  });

  it('unlocks the dashboard immediately after the starting profile is saved', async () => {
    navigation.load.mockResolvedValueOnce(null);
    render(
      <ApplicationShell>
        <p>Private meal content</p>
      </ApplicationShell>,
    );

    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('/start'),
    );
    window.dispatchEvent(new Event('nutrixx:onboarding-profile-saved'));

    expect(await screen.findByText('Private meal content')).toBeInTheDocument();
    expect(screen.getByText('Meals')).toBeInTheDocument();
  });
});
