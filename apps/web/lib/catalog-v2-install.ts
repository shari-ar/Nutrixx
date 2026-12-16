import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex } from '@noble/hashes/utils';
import {
  FoodCatalogManifestV1Schema,
  FoodCatalogPayloadV1Schema,
} from '@nutrixx/food-knowledge';
import { z } from 'zod';

import type { ActiveFoodCatalog } from '@/config/active-food-catalog';

import { withCatalogV2 } from './catalog-v2-cache';

const partLimit = 4 * 1024 * 1024;
const digestSchema = z.string().regex(/^[a-f0-9]{64}$/);
const transferSchema = z.object({
  version: z.literal(2),
  artifact: digestSchema,
  manifest: FoodCatalogManifestV1Schema,
  parts: z
    .array(
      z.object({
        sha256: digestSchema,
        size: z.number().int().min(1).max(partLimit),
        expanded: z.number().int().min(1).max(partLimit),
      }),
    )
    .max(20000),
});

async function boundedBytes(
  stream: ReadableStream<Uint8Array> | null,
  limit: number,
): Promise<Uint8Array> {
  if (!stream) throw new Error('Catalog download returned no data.');
  const reader = stream.getReader();
  const bytes = new Uint8Array(limit);
  let position = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return bytes.subarray(0, position);
      if (position + value.length > limit) {
        await reader.cancel();
        throw new Error('Catalog part exceeds its size limit.');
      }
      bytes.set(value, position);
      position += value.length;
    }
  } finally {
    reader.releaseLock();
  }
}

async function fetchAsset(path: string, limit: number, signal: AbortSignal) {
  const response = await fetch(path, { signal, redirect: 'error' });
  if (!response.ok)
    throw new Error(`Catalog transfer stopped (HTTP ${response.status}).`);
  return boundedBytes(response.body, limit);
}

export async function installCatalogV2(
  target: ActiveFoodCatalog,
  signal: AbortSignal,
  progress: (percent: number) => void,
): Promise<string> {
  if (!target.transferSha256)
    throw new Error('This catalog does not have a pinned browser package.');
  const prefix = `/catalog/${target.releaseId}-v2-`;
  return withCatalogV2(indexedDB, async (cache) => {
    let state = await cache.state();
    const pin = target.transferSha256!;
    if (state?.digest !== pin) {
      await cache.write(undefined);
      state = undefined;
    }
    signal.throwIfAborted();
    if (state?.active) return target.releaseId;
    const manifestBytes = await fetchAsset(
      `${prefix}manifest`,
      partLimit,
      signal,
    );
    if (bytesToHex(sha256(manifestBytes)) !== pin)
      throw new Error('The catalog manifest failed verification.');
    const { artifact, manifest, parts } = transferSchema.parse(
      JSON.parse(new TextDecoder().decode(manifestBytes)),
    );
    if (
      artifact !== target.artifactSha256 ||
      manifest.releaseId !== target.releaseId
    )
      throw new Error('Catalog identity mismatch.');
    const total = parts.reduce((sum, part) => sum + part.size, 0);
    const start = state?.next ?? 0;
    let transferred = parts
      .slice(0, start)
      .reduce((sum, part) => sum + part.size, 0);
    for (let index = start; index < parts.length; index++) {
      signal.throwIfAborted();
      const part = parts[index]!;
      const bytes = await fetchAsset(`${prefix}${index}`, part.size, signal);
      if (
        bytes.length !== part.size ||
        bytesToHex(sha256(bytes)) !== part.sha256
      )
        throw new Error(
          `Catalog part ${index + 1} failed verification. Retry to resume.`,
        );
      const stream = new Blob([bytes])
        .stream()
        .pipeThrough(new DecompressionStream('gzip'));
      const expanded = await boundedBytes(stream, part.expanded);
      if (expanded.length !== part.expanded)
        throw new Error('The expanded catalog part has an unexpected size.');
      const payload = FoodCatalogPayloadV1Schema.parse(
        JSON.parse(new TextDecoder().decode(expanded)),
      );
      signal.throwIfAborted();
      await cache.write(
        { digest: pin, manifest, next: index + 1, active: false },
        payload,
      );
      transferred += part.size;
      progress(Math.floor((100 * transferred) / total));
    }
    signal.throwIfAborted();
    await cache.write({
      digest: pin,
      manifest,
      next: parts.length,
      active: true,
    });
    return target.releaseId;
  });
}
