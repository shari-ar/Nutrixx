'use client';

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';

import {
  ACTIVE_FOOD_CATALOG,
  type ActiveFoodCatalog,
} from '@/config/active-food-catalog';
import { BrowserStageTwoStore } from '@/lib/browser-stage-two';
import { installStaticCatalog } from '@/lib/catalog-transfer';

import type { ReactNode } from 'react';

export type CatalogStore = Pick<
  BrowserStageTwoStore,
  'activeCatalogRelease' | 'clearCatalogBeforeDownload'
>;

interface CatalogInstallerState {
  readonly release: string | null;
  readonly target: ActiveFoodCatalog;
  readonly installing: boolean;
  readonly error: string | null;
  readonly canceled: boolean;
}

export interface CatalogInstallerPresentation {
  readonly status?: (state: CatalogInstallerState) => ReactNode;
  readonly pendingTitle?: (state: CatalogInstallerState) => ReactNode;
  readonly pendingDescription?: (state: CatalogInstallerState) => ReactNode;
  readonly buttonLabel?: (state: CatalogInstallerState) => ReactNode;
  readonly disableButton?: (state: CatalogInstallerState) => boolean;
}

export function CatalogInstaller({
  store,
  target = ACTIVE_FOOD_CATALOG,
  automaticInstallKey = null,
  presentation,
}: {
  store?: CatalogStore;
  target?: ActiveFoodCatalog;
  automaticInstallKey?: string | null;
  presentation?: CatalogInstallerPresentation;
}) {
  const runtime = useMemo<CatalogStore>(
    () =>
      store ?? {
        activeCatalogRelease: () =>
          new BrowserStageTwoStore().activeCatalogRelease(),
        clearCatalogBeforeDownload: () =>
          new BrowserStageTwoStore().clearCatalogBeforeDownload(),
      },
    [store],
  );
  const [release, setRelease] = useState<string | null>(null);
  const [catalogStatusReady, setCatalogStatusReady] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [canceled, setCanceled] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [installationPhase, setInstallationPhase] = useState<string | null>(
    null,
  );
  const activeInstallation = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    runtime
      .activeCatalogRelease()
      .then((installedRelease) => {
        if (!active) return;
        setRelease(installedRelease);
        setCatalogStatusReady(true);
      })
      .catch(() => {
        if (active) {
          setCatalogStatusReady(true);
          setError('Catalog status is unavailable.');
        }
      });
    return () => {
      active = false;
      activeInstallation.current?.abort();
      activeInstallation.current = null;
    };
  }, [runtime]);

  async function installBundledCatalog(selectedCatalog = target) {
    activeInstallation.current?.abort();
    const controller = new AbortController();
    activeInstallation.current = controller;
    setInstalling(true);
    setCanceled(false);
    setError(null);
    setStatus(null);
    setDownloadProgress(null);
    try {
      setInstallationPhase('Preparing the offline catalog…');
      const releaseId = await installStaticCatalog(
        selectedCatalog,
        controller.signal,
        setDownloadProgress,
        async () => {
          await runtime.clearCatalogBeforeDownload();
          setRelease(null);
          setInstallationPhase(
            'Downloading, verifying, and saving catalog parts…',
          );
        },
      );
      setRelease(releaseId);
      setStatus(`Catalog ${releaseId} is verified and active offline.`);
    } catch (cause) {
      const installedRelease = await runtime
        .activeCatalogRelease()
        .catch(() => null);
      if (installedRelease === selectedCatalog.releaseId) {
        setRelease(installedRelease);
        setStatus(
          `Catalog ${installedRelease} is verified and active offline.`,
        );
        return;
      }
      if (
        typeof cause === 'object' &&
        cause !== null &&
        'name' in cause &&
        cause.name === 'AbortError'
      ) {
        setCanceled(true);
        setStatus(
          'Catalog installation canceled. Retry to resume saved parts.',
        );
        return;
      }
      if (cause instanceof Error) {
        setError(cause.message);
        return;
      }
      setError(
        'Check your connection and browser storage, then retry. Verified parts saved in this browser will be reused.',
      );
    } finally {
      if (activeInstallation.current === controller) {
        activeInstallation.current = null;
        setInstalling(false);
        setInstallationPhase(null);
      }
    }
  }

  const synchronizeTarget = useEffectEvent((selected: ActiveFoodCatalog) => {
    installBundledCatalog(selected).catch(() => undefined);
  });
  const automaticAttempt = useRef<string | null>(null);
  useEffect(() => {
    if (
      !catalogStatusReady ||
      automaticInstallKey === null ||
      installing ||
      release === target.releaseId ||
      automaticAttempt.current === automaticInstallKey
    )
      return;
    automaticAttempt.current = automaticInstallKey;
    synchronizeTarget(target);
  }, [automaticInstallKey, catalogStatusReady, installing, release, target]);

  const viewState: CatalogInstallerState = {
    release,
    target,
    installing,
    error,
    canceled,
  };

  return (
    <section
      aria-labelledby="catalog-installation-heading"
      className="mt-6 rounded-[2rem] border border-separator bg-surface/75 p-6 sm:p-8"
    >
      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
        Offline food knowledge
      </p>
      <h2
        className="mt-3 text-2xl font-semibold tracking-tight"
        id="catalog-installation-heading"
      >
        Reference catalog
      </h2>
      <p className="mt-2 text-sm text-muted">
        Active release: {release ?? 'No catalog installed'}
      </p>

      {presentation?.status?.(viewState)}

      {release !== target.releaseId ? (
        <div className="mt-5 rounded-2xl bg-background/60 p-4">
          <p className="font-semibold">
            {presentation?.pendingTitle?.(viewState) ??
              (release === null
                ? 'Install the offline food catalog'
                : 'Update the offline food catalog')}
          </p>
          <p className="mt-1 text-sm leading-6 text-muted">
            {presentation?.pendingDescription?.(viewState) ?? (
              <>
                Installing replaces the previous offline catalog. Retry an
                interrupted install to continue from the last saved part.
              </>
            )}
          </p>
          <button
            className="mt-4 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground disabled:opacity-60"
            disabled={
              installing || (presentation?.disableButton?.(viewState) ?? false)
            }
            onClick={() => {
              installBundledCatalog().catch(() => undefined);
            }}
            type="button"
          >
            {presentation?.buttonLabel?.(viewState) ??
              (installing
                ? 'Installing locally…'
                : error || canceled
                  ? 'Resume catalog installation'
                  : release === null
                    ? 'Install offline catalog'
                    : 'Update offline catalog')}
          </button>
          {installing ? (
            <button
              className="ml-3 mt-4 rounded-xl border border-separator px-4 py-2.5 text-sm font-semibold"
              onClick={() => activeInstallation.current?.abort()}
              type="button"
            >
              Cancel
            </button>
          ) : null}
          {installationPhase ? (
            <div className="mt-4 text-sm" role="status">
              <p>{installationPhase}</p>
              {downloadProgress !== null ? (
                <div className="mt-2 flex items-center gap-3">
                  <progress
                    aria-label="Catalog download progress"
                    className="h-2 w-52 overflow-hidden rounded-full"
                    max={100}
                    value={downloadProgress}
                  />
                  <span className="font-semibold tabular-nums">
                    {downloadProgress}%
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {status ? (
        <p className="mt-5 rounded-xl bg-success/10 p-4 text-sm" role="status">
          {status}
        </p>
      ) : null}
      {error ? (
        <p className="mt-5 rounded-xl bg-danger/10 p-4 text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
