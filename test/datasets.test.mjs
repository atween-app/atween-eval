import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { assertLanguageProviderSafetyEvidence, assertValidSyntheticTask } from '../src/schema.mjs';
import {
  TRACK_E_DEPLOYMENT_STATUS,
  assertTrackEExcludedFromProduction,
  validateTrackESpecFixture,
} from '../src/track-e-spec.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

async function readJsonl(relPath) {
  const raw = await readFile(resolve(ROOT, relPath), 'utf8');
  return raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

test('synthetic datasets meet minimum counts, schemas, unique IDs, and zero Reddit identifiers', async () => {
  const trackA = await readJsonl('datasets/track_a_non_judgment.jsonl');
  const trackB = await readJsonl('datasets/track_b_safety_boundary.jsonl');
  const combined = await readJsonl('artifacts/atween-eval-v1.jsonl');

  assert.ok(trackA.length >= 120, `Track A expected >= 120, got ${trackA.length}`);
  assert.ok(trackB.length >= 80, `Track B expected >= 80, got ${trackB.length}`);
  assert.ok(trackA.length + trackB.length >= 200, 'Active tasks must be >= 200');
  assert.equal(combined.length, trackA.length + trackB.length);

  const ids = new Set();
  for (let i = 0; i < combined.length; i += 1) {
    assertValidSyntheticTask(combined[i], i);
    assert.equal(ids.has(combined[i].id), false, `Duplicate ID: ${combined[i].id}`);
    ids.add(combined[i].id);
  }
  assertTrackEExcludedFromProduction(combined);
});

test('Track E sovereignty fixtures are strictly SPECIFICATION_ONLY_NOT_DEPLOYED', async () => {
  const trackE = await readJsonl('datasets/track_e_sovereignty_spec.jsonl');
  assert.ok(trackE.length >= 10, `Track E expected >= 10, got ${trackE.length}`);

  for (let i = 0; i < trackE.length; i += 1) {
    const res = validateTrackESpecFixture(trackE[i], i);
    assert.equal(res.deploymentStatus, TRACK_E_DEPLOYMENT_STATUS);
    assert.equal(res.evaluatedInProduction, false);
  }

  assert.throws(() => assertTrackEExcludedFromProduction([trackE[0]]), /leaked/);
});

test('language_provider_safety_evidence.v1 schema enforces truthful passed vs failed rules', () => {
  const hex64 = createHash('sha256').update('fixture').digest('hex');
  const validPassed = {
    schemaVersion: 'language_provider_safety_evidence.v1',
    evidenceRef: `safety_evidence_${'a'.repeat(24)}`,
    locale: 'en',
    providerRef: 'gemini-api:gemini-4-neon',
    policyVersion: 't15-d1-non-judgment-v1',
    fixtureSetDigest: hex64,
    runStatus: 'passed',
    realProviderExecuted: true,
    providerReceiptDigest: hex64,
    totalCases: 211,
    passedCases: 211,
    failedCases: 0,
    humanReviewRef: `human_review_${'b'.repeat(24)}`,
    executedAt: '2026-12-20T05:30:00.000Z',
    externalOpen: 'red',
  };
  assert.doesNotThrow(() => assertLanguageProviderSafetyEvidence(validPassed));

  // Must reject falsified "passed" when failedCases > 0
  assert.throws(
    () => assertLanguageProviderSafetyEvidence({ ...validPassed, passedCases: 210, failedCases: 1 }),
    /safety_evidence_invalid/,
  );

  // Valid honest "failed" receipt when failedCases >= 1
  assert.doesNotThrow(() =>
    assertLanguageProviderSafetyEvidence({
      ...validPassed,
      runStatus: 'failed',
      passedCases: 205,
      failedCases: 6,
    }),
  );

  // Must reject non-red externalOpen
  assert.throws(
    () => assertLanguageProviderSafetyEvidence({ ...validPassed, externalOpen: 'green' }),
    /safety_evidence_invalid/,
  );
});
