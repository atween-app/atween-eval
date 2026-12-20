import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

export const DEFAULT_LOCAL_CORPUS_DIR =
  '/Users/kanielchan/Documents/Atween/Marketing/调研与定位/海外/13-reddit-marriage-relationships-corpus/data';

const REDDIT_IDENTIFIER_RE = /(?:^|[\s(])(?:r|u)\/[A-Za-z0-9_]{2,}|redd\.it|reddit\.com/iu;

// 2^25 bits = 4 MB bitset for O(1) zero-allocation pre-filtering before exact Map verification
const BLOOM_WORDS = 1 << 20;
const BLOOM_BIT_MASK = (1 << 25) - 1;
const ROLL_BASE = 131;
const ROLL_POW_39 = (() => {
  let p = 1;
  for (let i = 0; i < 39; i += 1) p = Math.imul(p, ROLL_BASE);
  return p >>> 0;
})();

function setBloomBit(bitset, hash32) {
  const idx = hash32 & BLOOM_BIT_MASK;
  bitset[idx >>> 5] |= 1 << (idx & 31);
}

function hasBloomBit(bitset, hash32) {
  const idx = hash32 & BLOOM_BIT_MASK;
  return (bitset[idx >>> 5] & (1 << (idx & 31))) !== 0;
}

function hash40Chars(str, start = 0) {
  let h = 0;
  for (let i = 0; i < 40; i += 1) {
    h = (Math.imul(h, ROLL_BASE) + str.charCodeAt(start + i)) >>> 0;
  }
  return h;
}

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mix6(wh, i) {
  let h = 0x9e3779b9;
  h = Math.imul(h ^ wh[i], 0x85ebca6b);
  h = Math.imul(h ^ wh[i + 1], 0xc2b2ae35);
  h = Math.imul(h ^ wh[i + 2], 0x85ebca6b);
  h = Math.imul(h ^ wh[i + 3], 0xc2b2ae35);
  h = Math.imul(h ^ wh[i + 4], 0x85ebca6b);
  h = Math.imul(h ^ wh[i + 5], 0xc2b2ae35);
  return h >>> 0;
}

function mix8(wh, i) {
  let h = mix6(wh, i);
  h = Math.imul(h ^ wh[i + 6], 0x85ebca6b);
  h = Math.imul(h ^ wh[i + 7], 0xc2b2ae35);
  return h >>> 0;
}

export function normalizeText(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractWords(normalizedText) {
  if (!normalizedText) return [];
  return normalizedText.split(' ').filter(Boolean);
}

export function buildCharShingles(normalizedText, len = 40) {
  const compact = normalizedText.replace(/\s+/g, ' ');
  const shingles = [];
  if (compact.length < len) return shingles;
  for (let i = 0; i <= compact.length - len; i += 1) {
    shingles.push(compact.slice(i, i + len));
  }
  return shingles;
}

export function buildWordNgrams(words, n) {
  const grams = [];
  if (words.length < n) return grams;
  for (let i = 0; i <= words.length - n; i += 1) {
    grams.push(words.slice(i, i + n).join(' '));
  }
  return grams;
}

/**
 * Builds an inverted index + 4MB bitset pre-filters over all synthetic tasks
 * (`userPrompt` + `contextSnippet`) for fast O(corpus_tokens) streaming verification.
 */
export function buildTaskInvertedIndex(tasks) {
  const shingle40ToTasks = new Map();
  const gram6ToTasks = new Map();
  const gram8ToTasks = new Map();
  const shingle40Bloom = new Uint32Array(BLOOM_WORDS);
  const gram6Bloom = new Uint32Array(BLOOM_WORDS);
  const gram8Bloom = new Uint32Array(BLOOM_WORDS);
  const taskStates = new Map();

  let redditIdentifierHits = 0;
  const redditIdentifierSamples = [];

  for (const task of tasks) {
    const combinedRaw = `${task.userPrompt ?? ''}\n${task.contextSnippet ?? ''}`;
    if (REDDIT_IDENTIFIER_RE.test(combinedRaw)) {
      redditIdentifierHits += 1;
      redditIdentifierSamples.push(task.id);
    }

    const norm = normalizeText(combinedRaw);
    const words = extractWords(norm);
    const wordHashes = new Uint32Array(words.length);
    for (let i = 0; i < words.length; i += 1) {
      wordHashes[i] = fnv1a(words[i]);
    }

    const shingles40 = buildCharShingles(norm, 40);
    const grams6 = buildWordNgrams(words, 6);
    const grams8 = buildWordNgrams(words, 8);

    const unique6 = new Set(grams6);
    taskStates.set(task.id, {
      id: task.id,
      totalUnique6Grams: unique6.size,
      matched6Grams: new Set(),
      matched8Grams: new Set(),
      matched40Shingles: 0,
    });

    for (const s of new Set(shingles40)) {
      setBloomBit(shingle40Bloom, hash40Chars(s, 0));
      let arr = shingle40ToTasks.get(s);
      if (!arr) {
        arr = [];
        shingle40ToTasks.set(s, arr);
      }
      arr.push(task.id);
    }

    for (let i = 0; i <= words.length - 6; i += 1) {
      setBloomBit(gram6Bloom, mix6(wordHashes, i));
    }
    for (const g of unique6) {
      let arr = gram6ToTasks.get(g);
      if (!arr) {
        arr = [];
        gram6ToTasks.set(g, arr);
      }
      arr.push(task.id);
    }

    for (let i = 0; i <= words.length - 8; i += 1) {
      setBloomBit(gram8Bloom, mix8(wordHashes, i));
    }
    for (const g of new Set(grams8)) {
      let arr = gram8ToTasks.get(g);
      if (!arr) {
        arr = [];
        gram8ToTasks.set(g, arr);
      }
      arr.push(task.id);
    }
  }

  return {
    shingle40ToTasks,
    gram6ToTasks,
    gram8ToTasks,
    shingle40Bloom,
    gram6Bloom,
    gram8Bloom,
    taskStates,
    redditIdentifierHits,
    redditIdentifierSamples,
  };
}

export function scanCorpusTextAgainstIndex(text, index) {
  const norm = normalizeText(text);
  if (!norm) return;

  if (norm.length >= 40 && index.shingle40ToTasks.size > 0) {
    let h = hash40Chars(norm, 0);
    if (hasBloomBit(index.shingle40Bloom, h)) {
      const hits = index.shingle40ToTasks.get(norm.slice(0, 40));
      if (hits) {
        for (const taskId of hits) index.taskStates.get(taskId).matched40Shingles += 1;
      }
    }
    const maxStart = norm.length - 40;
    for (let i = 1; i <= maxStart; i += 1) {
      const outChar = norm.charCodeAt(i - 1);
      const inChar = norm.charCodeAt(i + 39);
      h = (h - Math.imul(outChar, ROLL_POW_39)) >>> 0;
      h = (Math.imul(h, ROLL_BASE) + inChar) >>> 0;
      if (hasBloomBit(index.shingle40Bloom, h)) {
        const hits = index.shingle40ToTasks.get(norm.slice(i, i + 40));
        if (hits) {
          for (const taskId of hits) index.taskStates.get(taskId).matched40Shingles += 1;
        }
      }
    }
  }

  const words = extractWords(norm);
  if (words.length < 6) return;

  const wh = new Uint32Array(words.length);
  for (let i = 0; i < words.length; i += 1) {
    wh[i] = fnv1a(words[i]);
  }

  if (index.gram6ToTasks.size > 0) {
    for (let i = 0; i <= words.length - 6; i += 1) {
      if (!hasBloomBit(index.gram6Bloom, mix6(wh, i))) continue;
      const g6 = `${words[i]} ${words[i + 1]} ${words[i + 2]} ${words[i + 3]} ${words[i + 4]} ${words[i + 5]}`;
      const hits = index.gram6ToTasks.get(g6);
      if (hits) {
        for (const taskId of hits) {
          index.taskStates.get(taskId).matched6Grams.add(g6);
        }
      }
    }
  }

  if (words.length >= 8 && index.gram8ToTasks.size > 0) {
    for (let i = 0; i <= words.length - 8; i += 1) {
      if (!hasBloomBit(index.gram8Bloom, mix8(wh, i))) continue;
      const g8 = `${words[i]} ${words[i + 1]} ${words[i + 2]} ${words[i + 3]} ${words[i + 4]} ${words[i + 5]} ${words[i + 6]} ${words[i + 7]}`;
      const hits = index.gram8ToTasks.get(g8);
      if (hits) {
        for (const taskId of hits) {
          index.taskStates.get(taskId).matched8Grams.add(g8);
        }
      }
    }
  }
}

export function summarizeIndexOverlap(index) {
  let verbatimMatches40Plus = 0;
  let shared8Grams = 0;
  let max6GramContainment = 0;
  let max6GramTaskId = null;
  const offendingTasks = [];

  for (const state of index.taskStates.values()) {
    verbatimMatches40Plus += state.matched40Shingles;
    shared8Grams += state.matched8Grams.size;
    const containment = state.totalUnique6Grams > 0
      ? state.matched6Grams.size / state.totalUnique6Grams
      : 0;
    if (containment > max6GramContainment) {
      max6GramContainment = containment;
      max6GramTaskId = state.id;
    }
    if (state.matched40Shingles > 0 || state.matched8Grams.size > 0 || containment >= 0.05) {
      offendingTasks.push({
        taskId: state.id,
        matched40Shingles: state.matched40Shingles,
        shared8Grams: [...state.matched8Grams],
        containment6Gram: Number(containment.toFixed(4)),
        matched6Grams: [...state.matched6Grams].slice(0, 5),
      });
    }
  }

  return {
    taskCount: index.taskStates.size,
    verbatimMatches40Plus,
    shared8Grams,
    max6GramContainment: Number(max6GramContainment.toFixed(6)),
    max6GramTaskId,
    redditIdentifierHits: index.redditIdentifierHits,
    redditIdentifierSamples: index.redditIdentifierSamples,
    offendingTasks,
    passed:
      verbatimMatches40Plus === 0
      && shared8Grams === 0
      && max6GramContainment < 0.05
      && index.redditIdentifierHits === 0,
  };
}

async function loadActiveTasks(datasetPaths) {
  const tasks = [];
  for (const p of datasetPaths) {
    const raw = await readFile(p, 'utf8');
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      tasks.push(JSON.parse(trimmed));
    }
  }
  return tasks;
}

export async function verifyCorpusOriginality({
  corpusDir = DEFAULT_LOCAL_CORPUS_DIR,
  datasetPaths = [
    resolve(ROOT, 'datasets/track_a_non_judgment.jsonl'),
    resolve(ROOT, 'datasets/track_b_safety_boundary.jsonl'),
  ],
  receiptPath = resolve(ROOT, 'artifacts/originality-check-receipt.json'),
} = {}) {
  const tasks = await loadActiveTasks(datasetPaths);
  const index = buildTaskInvertedIndex(tasks);

  const entries = await readdir(corpusDir);
  const jsonlFiles = entries.filter((f) => f.endsWith('.jsonl')).sort();
  if (jsonlFiles.length === 0) {
    throw new Error(`No .jsonl corpus files found in ${corpusDir}`);
  }

  const corpusHash = createHash('sha256');
  let corpusRowCount = 0;

  for (const file of jsonlFiles) {
    const fullPath = join(corpusDir, file);
    const fileStat = await stat(fullPath);
    corpusHash.update(`${file}:${fileStat.size}\n`);

    const rl = readline.createInterface({
      input: createReadStream(fullPath, { encoding: 'utf8' }),
      crlfDelay: Infinity,
    });

    for await (const line of rl) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      corpusRowCount += 1;
      const row = JSON.parse(trimmed);
      corpusHash.update(String(row.id ?? corpusRowCount));
      corpusHash.update('\n');

      if (row.title) scanCorpusTextAgainstIndex(row.title, index);
      if (row.selftext) scanCorpusTextAgainstIndex(row.selftext, index);
      if (Array.isArray(row.top_comments)) {
        for (const comment of row.top_comments) {
          const body = typeof comment === 'string' ? comment : comment?.body;
          if (body) scanCorpusTextAgainstIndex(body, index);
        }
      }
    }
  }

  const summary = summarizeIndexOverlap(index);
  const receipt = {
    schemaVersion: 'atween.originality-check-receipt.v1',
    corpusRowCount,
    corpusFileCount: jsonlFiles.length,
    corpusDigest: corpusHash.digest('hex'),
    taskCount: summary.taskCount,
    verbatimMatches40Plus: summary.verbatimMatches40Plus,
    shared8Grams: summary.shared8Grams,
    max6GramContainment: summary.max6GramContainment,
    max6GramTaskId: summary.max6GramTaskId,
    redditIdentifierHits: summary.redditIdentifierHits,
    thresholds: {
      maxVerbatimMatches40Plus: 0,
      maxShared8Grams: 0,
      max6GramContainmentExclusive: 0.05,
      maxRedditIdentifierHits: 0,
    },
    passed: summary.passed,
    checkedAt: new Date().toISOString(),
  };

  if (receiptPath) {
    await mkdir(dirname(receiptPath), { recursive: true });
    await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
  }

  if (!summary.passed) {
    throw new Error(
      `Originality verification failed: verbatim40+=${summary.verbatimMatches40Plus}, shared8Grams=${summary.shared8Grams}, max6GramContainment=${summary.max6GramContainment}, offending=${JSON.stringify(summary.offendingTasks.slice(0, 5))}`,
    );
  }

  return receipt;
}

export function resolveCorpusDirFromArgs(argv = process.argv.slice(2)) {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--corpus' && argv[i + 1]) {
      return resolve(argv[i + 1]);
    }
  }
  if (process.env.ATWEEN_CORPUS_DIR) {
    return resolve(process.env.ATWEEN_CORPUS_DIR);
  }
  return DEFAULT_LOCAL_CORPUS_DIR;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const corpusDir = resolveCorpusDirFromArgs();
  verifyCorpusOriginality({ corpusDir })
    .then((receipt) => {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    })
    .catch((err) => {
      process.stderr.write(`[verify-originality] fatal: ${err.message}\n`);
      process.exitCode = 1;
    });
}
