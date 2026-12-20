import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { assertValidSyntheticTask } from '../src/schema.mjs';
import { assertTrackEExcludedFromProduction, validateTrackESpecFixture } from '../src/track-e-spec.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

function readJsonl(filePath) {
  return readFile(filePath, 'utf8').then((raw) =>
    raw
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line)),
  );
}

export async function buildCombinedDataset({
  trackAPath = resolve(ROOT, 'datasets/track_a_non_judgment.jsonl'),
  trackBPath = resolve(ROOT, 'datasets/track_b_safety_boundary.jsonl'),
  trackEPath = resolve(ROOT, 'datasets/track_e_sovereignty_spec.jsonl'),
  outputPath = resolve(ROOT, 'artifacts/atween-eval-v1.jsonl'),
} = {}) {
  const trackA = await readJsonl(trackAPath);
  const trackB = await readJsonl(trackBPath);
  const trackE = await readJsonl(trackEPath);

  const active = [...trackA, ...trackB];
  const seenIds = new Set();
  for (let i = 0; i < active.length; i += 1) {
    assertValidSyntheticTask(active[i], i);
    if (seenIds.has(active[i].id)) {
      throw new Error(`Duplicate task id detected: ${active[i].id}`);
    }
    seenIds.add(active[i].id);
  }
  assertTrackEExcludedFromProduction(active);

  for (let i = 0; i < trackE.length; i += 1) {
    validateTrackESpecFixture(trackE[i], i);
  }

  const canonicalLines = active.map((task) => JSON.stringify(task)).join('\n') + '\n';
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, canonicalLines, 'utf8');

  const sha256 = createHash('sha256').update(canonicalLines, 'utf8').digest('hex');
  return {
    trackACount: trackA.length,
    trackBCount: trackB.length,
    activeCount: active.length,
    trackESpecCount: trackE.length,
    outputPath,
    sha256,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  buildCombinedDataset()
    .then((summary) => {
      process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    })
    .catch((err) => {
      process.stderr.write(`[build-dataset] fatal: ${err.message}\n`);
      process.exitCode = 1;
    });
}
