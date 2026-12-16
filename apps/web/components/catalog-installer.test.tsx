import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { ACTIVE_FOOD_CATALOG } from '@/config/active-food-catalog';

import { CatalogInstaller } from './catalog-installer';

const { installStaticCatalog } = vi.hoisted(() => ({
  installStaticCatalog: vi.fn(),
}));

vi.mock('@/lib/catalog-transfer', () => ({ installStaticCatalog }));

beforeEach(() => {
  installStaticCatalog.mockReset();
});

it('waits for the previous catalog to be cleared before downloading', async () => {
  let finish!: () => void;
  const download = vi.fn();
  const clearCatalogBeforeDownload = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  installStaticCatalog.mockImplementation(
    async (target, _signal, _progress, prepare) => {
      await prepare();
      download();
      return target.releaseId;
    },
  );
  render(
    <CatalogInstaller
      store={{
        activeCatalogRelease: vi.fn().mockResolvedValue('previous-catalog'),
        clearCatalogBeforeDownload,
      }}
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Update offline catalog' }),
  );
  expect(clearCatalogBeforeDownload).toHaveBeenCalledOnce();
  expect(download).not.toHaveBeenCalled();
  finish();
  expect(
    await screen.findByText(
      `Catalog ${ACTIVE_FOOD_CATALOG.releaseId} is verified and active offline.`,
    ),
  ).toBeInTheDocument();
  expect(download).toHaveBeenCalledOnce();
});

it('shows HTTP 403 and leaves retry under user control', async () => {
  installStaticCatalog.mockRejectedValue(
    new Error('Catalog transfer stopped (HTTP 403).'),
  );
  render(
    <CatalogInstaller
      store={{
        activeCatalogRelease: vi.fn().mockResolvedValue(null),
        clearCatalogBeforeDownload: vi.fn(),
      }}
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Install offline catalog' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('HTTP 403');
  expect(installStaticCatalog).toHaveBeenCalledOnce();
});

it('automatically installs a newer local draft once', async () => {
  installStaticCatalog.mockResolvedValue(ACTIVE_FOOD_CATALOG.releaseId);
  const store = {
    activeCatalogRelease: vi.fn().mockResolvedValue('previous-catalog'),
    clearCatalogBeforeDownload: vi.fn(),
  };
  const { rerender } = render(
    <CatalogInstaller store={store} automaticInstallKey="draft:2" />,
  );
  await screen.findByText(
    `Catalog ${ACTIVE_FOOD_CATALOG.releaseId} is verified and active offline.`,
  );
  rerender(<CatalogInstaller store={store} automaticInstallKey="draft:2" />);
  expect(installStaticCatalog).toHaveBeenCalledOnce();
});

it('recognizes an install that committed before the worker stopped', async () => {
  installStaticCatalog.mockRejectedValue(
    new Error('The catalog installation worker stopped.'),
  );
  render(
    <CatalogInstaller
      store={{
        activeCatalogRelease: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(ACTIVE_FOOD_CATALOG.releaseId),
        clearCatalogBeforeDownload: vi.fn(),
      }}
    />,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Install offline catalog' }),
  );
  await screen.findByText(
    `Catalog ${ACTIVE_FOOD_CATALOG.releaseId} is verified and active offline.`,
  );
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
