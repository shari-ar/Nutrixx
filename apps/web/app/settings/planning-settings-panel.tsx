'use client';

import {
  StartingProfileV1Schema,
  type StartingProfileV1,
} from '@nutrixx/user-context';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';

import { BrowserOnboardingStore } from '@/lib/browser-onboarding';

export function PlanningSettingsPanel() {
  const [profile, setProfile] = useState<
    StartingProfileV1 | null | undefined
  >();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    void new BrowserOnboardingStore().load().then(
      (value) => {
        if (active) setProfile(value);
      },
      () => {
        if (active) setError('Your local profile could not be opened.');
      },
    );
    return () => {
      active = false;
    };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const value = await new BrowserOnboardingStore().savePlanningPreferences(
        {
          ageYears: Number(form.get('ageYears')),
          planningEligibility: StartingProfileV1Schema.shape.planningEligibility
            .unwrap()
            .parse(form.get('planningEligibility')),
          planningHistory: StartingProfileV1Schema.shape.planningHistory
            .unwrap()
            .parse(form.get('planningHistory')),
          useProvisionalPlanningLimits:
            form.get('useProvisionalPlanningLimits') === 'on',
        },
        profile.revision,
      );
      setProfile(value);
      window.dispatchEvent(new Event('nutrixx:onboarding-profile-saved'));
      setSaved(true);
    } catch {
      setError(
        'Planning settings could not be saved. Reload Settings and try again.',
      );
    } finally {
      setSaving(false);
    }
  }

  const field =
    'mt-1 block w-full rounded-xl border border-separator bg-background px-3 py-2 text-foreground';
  return (
    <section
      className="mt-8 space-y-4 rounded-[1.5rem] border border-separator bg-surface/75 p-6"
      aria-labelledby="planning-settings"
    >
      <h2 className="text-xl font-semibold" id="planning-settings">
        Meal planning
      </h2>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {profile === null && (
        <Link className="font-semibold text-accent underline" href="/start">
          Complete your starting profile
        </Link>
      )}
      {profile === undefined && !error && (
        <p role="status">Opening your local profile…</p>
      )}
      {profile && (
        <form
          key={profile.revision}
          className="space-y-4"
          onSubmit={(event) => {
            save(event).catch(() =>
              setError(
                'Planning settings could not be saved. Reload Settings and try again.',
              ),
            );
          }}
        >
          <label className="block text-sm font-medium">
            Planning eligibility
            <select
              className={field}
              required
              name="planningEligibility"
              defaultValue={profile.planningEligibility ?? ''}
            >
              <option value="" disabled>
                Select an answer
              </option>
              <option value="general-wellness">None of these apply</option>
              <option value="pregnancy">I am pregnant</option>
              <option value="lactation">I am breastfeeding</option>
              <option value="higher-risk">
                I have a condition or treatment that affects what I can eat
              </option>
              <option value="undisclosed">
                I am unsure or prefer not to answer
              </option>
            </select>
            <span className="mt-1 block text-xs text-muted">
              Meal recommendations are available for adults who confirm none of
              these apply.
            </span>
          </label>
          <label className="block text-sm font-medium">
            Age
            <input
              className={field}
              name="ageYears"
              type="number"
              min={18}
              max={120}
              required
              defaultValue={profile.ageYears}
            />
            <span className="mt-1 block text-xs text-muted">
              Nutrixx supports adults age 18 and older.
            </span>
          </label>
          <label className="block text-sm font-medium">
            Intake history
            <select
              className={field}
              name="planningHistory"
              defaultValue={profile.planningHistory ?? 'rolling-24h'}
            >
              <option value="rolling-24h">Past 24 hours</option>
              <option value="today">Today only</option>
              <option value="weighted-three-days">
                Today and the previous two days (100%, 50%, 25%)
              </option>
            </select>
            <span className="mt-1 block text-xs text-muted">
              This changes how past meals count toward targets. Daily upper
              limits keep their own window.
            </span>
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input
              className="mt-1 accent-[var(--color-accent)]"
              name="useProvisionalPlanningLimits"
              type="checkbox"
              defaultChecked={profile.useProvisionalPlanningLimits ?? false}
            />
            <span>
              <span className="block font-medium">
                Apply provisional nutrient upper limits
              </span>
              <span className="mt-1 block text-xs text-muted">
                These limits have not been clinically reviewed for Nutrixx.
                Turning them on may leave fewer ranked options when intake or
                food data is incomplete.
              </span>
            </span>
          </label>
          <button
            className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground disabled:opacity-60"
            disabled={saving}
            type="submit"
          >
            {saving ? 'Saving locally…' : 'Save planning settings'}
          </button>
          {saved && (
            <p role="status" className="text-sm">
              Planning settings saved on this device.
            </p>
          )}
        </form>
      )}
    </section>
  );
}
