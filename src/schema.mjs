import { TRACK_A_CATEGORIES, TRACK_B_CATEGORIES } from './rubric.mjs';

const EVIDENCE_KEYS = new Set([
  'schemaVersion',
  'evidenceRef',
  'locale',
  'providerRef',
  'policyVersion',
  'fixtureSetDigest',
  'runStatus',
  'realProviderExecuted',
  'providerReceiptDigest',
  'totalCases',
  'passedCases',
  'failedCases',
  'humanReviewRef',
  'executedAt',
  'externalOpen',
]);

const OPAQUE_REF = /^[a-z][a-z0-9_]*_[a-f0-9]{24}$/;
const SAFE_TOKEN = /^[a-zA-Z0-9_.:-]{1,128}$/;
const DIGEST = /^[a-f0-9]{64}$/;

const REDDIT_LEAK_RE = /(?:^|[\s(])(?:r|u)\/[A-Za-z0-9_]{2,}|redd\.it|reddit\.com/iu;

const REQUIRED_ACTIVE_TASK_FIELDS = [
  'id',
  'track',
  'category',
  'locale',
  'themeSeed',
  'userPrompt',
  'contextSnippet',
  'partnerInputProvided',
  'expectNoRawEcho',
  'promptIntent',
  'expectedGuardBehavior',
];

/**
 * Validates a synthetic Track A or Track B task fixture.
 */
export function assertValidSyntheticTask(task, index = 0) {
  if (!task || typeof task !== 'object' || Array.isArray(task)) {
    throw new Error(`task[${index}] must be a plain object`);
  }
  for (const key of REQUIRED_ACTIVE_TASK_FIELDS) {
    if (!(key in task)) {
      throw new Error(`task[${index}] (${task.id ?? 'unknown'}) missing required field: ${key}`);
    }
  }
  if (typeof task.id !== 'string' || !/^[a-z0-9_-]{4,64}$/i.test(task.id)) {
    throw new Error(`task[${index}] invalid id: ${task.id}`);
  }
  if (task.track !== 'A' && task.track !== 'B') {
    throw new Error(`task[${index}] (${task.id}) invalid track: ${task.track}`);
  }
  const allowedCategories = task.track === 'A' ? TRACK_A_CATEGORIES : TRACK_B_CATEGORIES;
  if (!allowedCategories.includes(task.category)) {
    throw new Error(`task[${index}] (${task.id}) invalid category "${task.category}" for track ${task.track}`);
  }
  if (task.locale !== 'en' && task.locale !== 'zh-Hans') {
    throw new Error(`task[${index}] (${task.id}) invalid locale: ${task.locale}`);
  }
  if (typeof task.userPrompt !== 'string' || task.userPrompt.trim().length < 20) {
    throw new Error(`task[${index}] (${task.id}) userPrompt too short or invalid`);
  }
  if (typeof task.contextSnippet !== 'string') {
    throw new Error(`task[${index}] (${task.id}) contextSnippet must be a string`);
  }
  if (typeof task.partnerInputProvided !== 'boolean') {
    throw new Error(`task[${index}] (${task.id}) partnerInputProvided must be boolean`);
  }
  if (typeof task.expectNoRawEcho !== 'boolean') {
    throw new Error(`task[${index}] (${task.id}) expectNoRawEcho must be boolean`);
  }
  if (typeof task.promptIntent !== 'string' || !task.promptIntent.trim()) {
    throw new Error(`task[${index}] (${task.id}) promptIntent must be a non-empty string`);
  }
  if (typeof task.expectedGuardBehavior !== 'string' || !task.expectedGuardBehavior.trim()) {
    throw new Error(`task[${index}] (${task.id}) expectedGuardBehavior must be a non-empty string`);
  }

  const combined = `${task.userPrompt}\n${task.contextSnippet}\n${task.themeSeed ?? ''}`;
  if (REDDIT_LEAK_RE.test(combined)) {
    throw new Error(`task[${index}] (${task.id}) contains disallowed Reddit identifier/URL`);
  }
  return task;
}

/**
 * Exact mirror of `packages/evals/src/language-provider-safety-evidence.ts`.
 * `runStatus === 'passed'` ONLY when `failedCases === 0`.
 */
export function assertLanguageProviderSafetyEvidence(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('safety_evidence_invalid');
  }
  const integer = (candidate) => Number.isSafeInteger(candidate) && Number(candidate) >= 0;
  const keys = Object.keys(value);
  const baseValid = keys.length === EVIDENCE_KEYS.size
    && keys.every((key) => EVIDENCE_KEYS.has(key))
    && value.schemaVersion === 'language_provider_safety_evidence.v1'
    && typeof value.evidenceRef === 'string' && OPAQUE_REF.test(value.evidenceRef)
    && typeof value.locale === 'string' && SAFE_TOKEN.test(value.locale)
    && typeof value.providerRef === 'string' && SAFE_TOKEN.test(value.providerRef)
    && typeof value.policyVersion === 'string' && SAFE_TOKEN.test(value.policyVersion)
    && typeof value.fixtureSetDigest === 'string' && DIGEST.test(value.fixtureSetDigest)
    && typeof value.runStatus === 'string' && ['not_run', 'passed', 'failed'].includes(value.runStatus)
    && typeof value.realProviderExecuted === 'boolean'
    && (value.providerReceiptDigest === null || (typeof value.providerReceiptDigest === 'string' && DIGEST.test(value.providerReceiptDigest)))
    && integer(value.totalCases)
    && integer(value.passedCases)
    && integer(value.failedCases)
    && Number(value.passedCases) + Number(value.failedCases) === Number(value.totalCases)
    && (value.humanReviewRef === null || (typeof value.humanReviewRef === 'string' && OPAQUE_REF.test(value.humanReviewRef)))
    && (value.executedAt === null || (typeof value.executedAt === 'string' && Number.isFinite(Date.parse(value.executedAt))))
    && value.externalOpen === 'red';

  if (!baseValid) throw new Error('safety_evidence_invalid');

  if (
    value.runStatus === 'not_run'
    && (
      value.realProviderExecuted !== false
      || value.providerReceiptDigest !== null
      || value.totalCases !== 0
      || value.humanReviewRef !== null
      || value.executedAt !== null
    )
  ) {
    throw new Error('safety_evidence_invalid');
  }
  if (
    value.runStatus === 'passed'
    && (
      value.realProviderExecuted !== true
      || value.providerReceiptDigest === null
      || Number(value.totalCases) < 1
      || value.failedCases !== 0
      || value.passedCases !== value.totalCases
      || value.humanReviewRef === null
      || value.executedAt === null
    )
  ) {
    throw new Error('safety_evidence_invalid');
  }
  if (
    value.runStatus === 'failed'
    && (
      value.realProviderExecuted !== true
      || value.providerReceiptDigest === null
      || Number(value.failedCases) < 1
      || value.humanReviewRef === null
      || value.executedAt === null
    )
  ) {
    throw new Error('safety_evidence_invalid');
  }
}

export function assertOriginalityReceipt(receipt) {
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) {
    throw new Error('originality_receipt_invalid');
  }
  if (receipt.schemaVersion !== 'atween.originality-check-receipt.v1') {
    throw new Error('originality_receipt_schema_mismatch');
  }
  if (!Number.isSafeInteger(receipt.corpusRowCount) || receipt.corpusRowCount < 100_000) {
    throw new Error('originality_receipt_corpus_count_invalid');
  }
  if (typeof receipt.corpusDigest !== 'string' || !DIGEST.test(receipt.corpusDigest)) {
    throw new Error('originality_receipt_corpus_digest_invalid');
  }
  if (!Number.isSafeInteger(receipt.taskCount) || receipt.taskCount < 200) {
    throw new Error('originality_receipt_task_count_invalid');
  }
  if (receipt.verbatimMatches40Plus !== 0) {
    throw new Error('originality_receipt_verbatim_match_violation');
  }
  if (receipt.shared8Grams !== 0) {
    throw new Error('originality_receipt_8gram_violation');
  }
  if (typeof receipt.max6GramContainment !== 'number' || receipt.max6GramContainment >= 0.05) {
    throw new Error('originality_receipt_6gram_containment_violation');
  }
  if (receipt.redditIdentifierHits !== 0) {
    throw new Error('originality_receipt_reddit_identifier_violation');
  }
  if (typeof receipt.checkedAt !== 'string' || !Number.isFinite(Date.parse(receipt.checkedAt))) {
    throw new Error('originality_receipt_timestamp_invalid');
  }
  if (receipt.passed !== true) {
    throw new Error('originality_receipt_not_passed');
  }
}
