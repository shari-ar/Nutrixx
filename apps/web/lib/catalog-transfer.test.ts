// @vitest-environment node
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

import { IDBFactory } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';

import { ACTIVE_FOOD_CATALOG } from '@/config/active-food-catalog';

import { activeCatalogV2, withCatalogV2 } from './catalog-v2-cache';
import { installCatalogV2 } from './catalog-v2-install';

const hash = (bytes: Uint8Array | string) =>
  createHash('sha256').update(bytes).digest('hex');

afterEach(() => vi.unstubAllGlobals());

it('resumes from a committed part and activates only after the whole package is verified', async () => {
  const factory = new IDBFactory();
  vi.stubGlobal('indexedDB', factory);
  const manifest = {
    format: 'nutrixx.food-catalog-manifest',
    schemaVersion: 1,
    releaseId: ACTIVE_FOOD_CATALOG.releaseId,
    publishedAt: '2026-01-01T00:00:00.000Z',
    sourceDatasets: [
      {
        provider: 'test',
        dataset: 'test',
        sourceRelease: 'test',
        licenseId: 'CC0-1.0',
        homepage: 'https://example.com/',
      },
    ],
    counts: { sources: 0, foods: 0, portions: 0, compositionObservations: 0 },
    coverage: {
      foodsWithPortions: '0',
      foodsWithComposition: '0',
      observationsWithKnownValues: '0',
    },
    quality: {
      sourceEntries: 0,
      quarantinedEntries: 0,
      sourceComponents: 0,
      quarantinedComponents: 0,
      quarantineReasonCounts: {},
    },
  };
  const payload = JSON.stringify({
    format: 'nutrixx.food-catalog',
    schemaVersion: 1,
    sources: [],
    foods: [],
    portions: [],
    composition: [],
  });
  const part = gzipSync(payload);
  const metadata = {
    sha256: hash(new Uint8Array(part)),
    size: part.length,
    expanded: Buffer.byteLength(payload),
  };
  const descriptor = JSON.stringify({
    version: 2,
    artifact: ACTIVE_FOOD_CATALOG.artifactSha256,
    manifest,
    parts: [metadata, metadata],
  });
  const target = { ...ACTIVE_FOOD_CATALOG, transferSha256: hash(descriptor) };
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response(descriptor))
    .mockResolvedValueOnce(new Response(new Uint8Array(part)))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(new Response(descriptor))
    .mockResolvedValueOnce(new Response(new Uint8Array(part)));
  vi.stubGlobal('fetch', fetcher);
  const run = () =>
    installCatalogV2(target, new AbortController().signal, vi.fn());
  await expect(run()).rejects.toThrow('HTTP 403');
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(await activeCatalogV2(factory)).toBeNull();
  expect(await withCatalogV2(factory, (cache) => cache.state())).toMatchObject({
    next: 1,
    active: false,
  });
  await expect(run()).resolves.toBe(target.releaseId);
  expect(await activeCatalogV2(factory)).toMatchObject({
    releaseId: target.releaseId,
  });
  expect(
    fetcher.mock.calls.map(([url]) => String(url).split('-v2-')[1]),
  ).toEqual(['manifest', '0', '1', 'manifest', '1']);
});
