import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_LOCAL_CORPUS_DIR,
  buildTaskInvertedIndex,
  scanCorpusTextAgainstIndex,
  summarizeIndexOverlap,
  verifyCorpusOriginality,
} from '../scripts/verify-originality.mjs';
import { assertOriginalityReceipt } from '../src/schema.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

test('artifacts/originality-check-receipt.json exists and passes all anti-plagiarism thresholds', async () => {
  const receiptRaw = await readFile(resolve(ROOT, 'artifacts/originality-check-receipt.json'), 'utf8');
  const receipt = JSON.parse(receiptRaw);
  assertOriginalityReceipt(receipt);
});

test('inverted index shingle check catches verbatim >=40 char matches, 8-grams, high 6-gram containment, and Reddit IDs', () => {
  const cleanTask = {
    id: 'syn-clean',
    userPrompt: 'My husband ignores the budget sheet and rides his bicycle when bills arrive.',
    contextSnippet: 'He stood by the pantry counter without speaking before leaving.',
  };
  const plagiarizedTask = {
    id: 'syn-copied',
    userPrompt: 'Every evening after dinner my spouse sits on the porch scrolling recipes and ignoring me completely.',
    contextSnippet: '',
  };
  const redditTagTask = {
    id: 'syn-reddit-tag',
    userPrompt: 'Posted this on r/Marriage with u/throwaway_99 earlier today.',
    contextSnippet: '',
  };

  const index = buildTaskInvertedIndex([cleanTask, plagiarizedTask, redditTagTask]);
  scanCorpusTextAgainstIndex(
    'Unrelated synthetic archive row about baking sourdough bread in winter.',
    index,
  );
  let summary = summarizeIndexOverlap(index);
  assert.equal(summary.verbatimMatches40Plus, 0);
  assert.equal(summary.shared8Grams, 0);
  assert.equal(summary.redditIdentifierHits, 1);
  assert.equal(summary.passed, false);

  // Inject matching corpus row for plagiarizedTask
  scanCorpusTextAgainstIndex(
    'After dinner my spouse sits on the porch scrolling recipes and ignoring me completely for hours.',
    index,
  );
  summary = summarizeIndexOverlap(index);
  assert.ok(summary.verbatimMatches40Plus > 0);
  assert.ok(summary.shared8Grams > 0);
  assert.ok(summary.max6GramContainment >= 0.05);
  assert.equal(summary.passed, false);
});

test('inverted index passes genuinely independent rewritten text', () => {
  const syntheticTasks = [
    {
      id: 'syn-1',
      userPrompt: 'Asking about Thanksgiving flights made my partner turn toward the stove without replying.',
      contextSnippet: 'She continued scrubbing the cast iron skillet while I waited by the kitchen island.',
    },
  ];
  const index = buildTaskInvertedIndex(syntheticTasks);
  scanCorpusTextAgainstIndex(
    'My wife and I had a disagreement last month about repainting the garage door blue.',
    index,
  );
  const summary = summarizeIndexOverlap(index);
  assert.equal(summary.verbatimMatches40Plus, 0);
  assert.equal(summary.shared8Grams, 0);
  assert.equal(summary.max6GramContainment, 0);
  assert.equal(summary.redditIdentifierHits, 0);
  assert.equal(summary.passed, true);
});

// Optional live corpus scan: runs ONLY when --corpus <dir>, process.env.ATWEEN_CORPUS_DIR,
// or the local archive directory exists (skipped cleanly on external CI clones).
const explicitCorpusDir = process.env.ATWEEN_CORPUS_DIR
  || (() => {
    const i = process.argv.indexOf('--corpus');
    return i !== -1 ? process.argv[i + 1] : null;
  })();
const liveCorpusDir = explicitCorpusDir || (existsSync(DEFAULT_LOCAL_CORPUS_DIR) ? DEFAULT_LOCAL_CORPUS_DIR : null);

test(
  'optional live corpus streaming scan passes when corpus directory is present',
  { skip: !liveCorpusDir || !existsSync(liveCorpusDir) },
  async () => {
    const receipt = await verifyCorpusOriginality({
      corpusDir: resolve(liveCorpusDir),
      receiptPath: null,
    });
    assertOriginalityReceipt(receipt);
  },
);
