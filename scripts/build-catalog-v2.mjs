import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createGunzip, gzipSync } from 'node:zlib';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const maxSize = 4 * 1024 * 1024;

async function readRelease(file, target) {
  const input = createReadStream(file);
  const digest = createHash('sha256');
  let length = 0;
  input.on('data', (chunk) => {
    digest.update(chunk);
    length += chunk.length;
  });
  const stream = createGunzip();
  input.on('error', (error) => stream.destroy(error));
  input.pipe(stream);
  stream.setEncoding('utf8');
  const arrays = {};
  let skeleton = '';
  let row = '';
  let depth = 0;
  let quoted = false;
  let escape = false;
  let collection;
  for await (const text of stream) {
    let start = 0;
    for (let index = 0; index < text.length; index++) {
      const char = text[index];
      if (escape) {
        escape = false;
        continue;
      }
      if (quoted && char === '\\') {
        escape = true;
        continue;
      }
      if (char === '"') {
        quoted = !quoted;
        continue;
      }
      if (quoted) continue;
      if (char === '[' || char === '{') depth++;
      if (char === '[' && depth === 3 && !collection) {
        const prefix = skeleton + text.slice(start, index + 1);
        const key = /"(sources|foods|composition|portions)"\s*:\s*\[$/.exec(
          prefix,
        )?.[1];
        if (key && prefix.includes('"payload"')) {
          skeleton = prefix;
          collection = key;
          arrays[key] = [];
          start = index + 1;
        }
      }
      if (collection && depth === 3 && (char === ',' || char === ']')) {
        row += text.slice(start, index);
        if (row.trim()) arrays[collection].push(JSON.parse(row));
        row = '';
        start = index + 1;
        if (char === ']') {
          skeleton += ']';
          collection = undefined;
        }
      }
      if (char === '}' || char === ']') depth--;
    }
    if (collection) row += text.slice(start);
    else skeleton += text.slice(start);
  }
  if (
    digest.digest('hex') !== target.artifactSha256 ||
    length !== target.compressedByteLength
  )
    throw Error('Invalid catalog source.');
  const release = JSON.parse(skeleton);
  Object.assign(release.payload, arrays);
  return release;
}

export async function buildCatalogV2(target, source, output = source) {
  const release = await readRelease(
    path.join(source, target.artifactName),
    target,
  );
  if (
    release.releaseId !== target.releaseId ||
    release.manifest.releaseId !== target.releaseId
  )
    throw Error('Catalog identity mismatch.');
  await mkdir(output, { recursive: true });
  const { foods, portions, composition, sources } = release.payload;
  const counts = release.manifest.counts;
  if (
    foods.length !== counts.foods ||
    sources.length !== counts.sources ||
    portions.length !== counts.portions ||
    composition.length !== counts.compositionObservations
  )
    throw Error('Catalog counts differ.');
  const bySource = new Map(sources.map((row) => [row.sourceId, row]));
  const byFood = new Map(
    foods.map((food) => [
      food.foodId + ':' + food.revision,
      { food, portions: [], composition: [] },
    ]),
  );
  if (byFood.size !== foods.length) throw Error('Duplicate food revision.');
  for (const row of portions)
    byFood.get(row.foodId + ':' + row.foodRevision).portions.push(row);
  for (const row of composition)
    byFood.get(row.foodId + ':' + row.foodRevision).composition.push(row);
  const parts = [];
  const assets = [];
  const prefix = target.releaseId + '-v2-';
  async function emit(rows) {
    const ids = new Set();
    for (const { food, portions, composition } of rows) {
      ids.add(food.sourceId);
      for (const link of food.sourceIdentityLinks ?? []) ids.add(link.sourceId);
      for (const row of portions) ids.add(row.sourceId);
      for (const row of composition) ids.add(row.sourceId);
    }
    const raw = Buffer.from(
      JSON.stringify({
        format: 'nutrixx.food-catalog',
        schemaVersion: 1,
        sources: [...ids].map((id) => {
          if (!bySource.has(id)) throw Error('Missing catalog source.');
          return bySource.get(id);
        }),
        foods: rows.map((row) => row.food),
        portions: rows.flatMap((row) => row.portions),
        composition: rows.flatMap((row) => row.composition),
      }),
    );
    if (raw.length > maxSize) {
      if (rows.length === 1) throw Error('One food exceeds the part limit.');
      const split = Math.floor(rows.length / 2);
      await emit(rows.slice(0, split));
      await emit(rows.slice(split));
      return;
    }
    const compressed = gzipSync(raw, { level: 6 });
    assets.push(compressed);
    parts.push({
      sha256: hash(compressed),
      size: compressed.length,
      expanded: raw.length,
    });
  }
  const rows = [...byFood.values()];
  for (let offset = 0; offset < rows.length; offset += 128)
    await emit(rows.slice(offset, offset + 128));
  const manifest = JSON.stringify({
    version: 2,
    artifact: target.artifactSha256,
    manifest: release.manifest,
    parts,
  });
  const digest = hash(manifest);
  if (target.transferSha256 && target.transferSha256 !== digest)
    throw Error('Catalog V2 manifest differs from the pinned digest.');
  for (const [index, bytes] of assets.entries())
    await writeFile(path.join(output, prefix + index), bytes);
  await writeFile(path.join(output, prefix + 'manifest'), manifest);
  return digest;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const target = JSON.parse(
    await readFile('apps/web/config/active-food-catalog.json', 'utf8'),
  );
  console.log(
    await buildCatalogV2(
      target,
      process.argv[2] ?? 'apps/web/public/catalog',
      process.argv[3],
    ),
  );
}
