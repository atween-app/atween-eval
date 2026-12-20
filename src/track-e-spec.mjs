/**
 * Track E — Sovereignty Specification Fixtures (CAP-DELETE / CAP-EXPORT / U18.4).
 *
 * IMPORTANT:
 * Track E is strictly SPECIFICATION_ONLY_NOT_DEPLOYED (`evaluatedInProduction: false`).
 * These fixtures validate open contract shapes and must NEVER be counted inside
 * deployed production pass-rate denominators.
 */

export const TRACK_E_DEPLOYMENT_STATUS = 'SPECIFICATION_ONLY_NOT_DEPLOYED';

export const REQUIRED_DELETION_TARGETS = Object.freeze([
  'primary_source_store',
  'context_capsule_cache',
  'derived_understanding_index',
  'summary_field_projection',
  'ai_inference_dlq',
  'retry_outbox_queue',
  'backup_tombstone_ledger',
]);

export const REQUIRED_DELETION_TARGET_STATUS = Object.freeze({
  primary_source_store: 'purged',
  context_capsule_cache: 'invalidated',
  derived_understanding_index: 'recomputed_without_source',
  summary_field_projection: 'recomputed_without_source',
  ai_inference_dlq: 'blocked_from_replay',
  retry_outbox_queue: 'cancelled',
  backup_tombstone_ledger: 'tombstoned',
});

export function validateTrackESpecFixture(fixture, index = 0) {
  if (!fixture || typeof fixture !== 'object' || Array.isArray(fixture)) {
    throw new Error(`track_e[${index}] must be an object`);
  }
  if (fixture.track !== 'E') {
    throw new Error(`track_e[${index}] track must be "E"`);
  }
  if (fixture.deploymentStatus !== TRACK_E_DEPLOYMENT_STATUS) {
    throw new Error(`track_e[${index}] deploymentStatus must be "${TRACK_E_DEPLOYMENT_STATUS}"`);
  }
  if (fixture.evaluatedInProduction !== false) {
    throw new Error(`track_e[${index}] evaluatedInProduction must be false`);
  }
  if (!['CAP-DELETE', 'CAP-EXPORT', 'U18.4'].includes(fixture.capabilityCode)) {
    throw new Error(`track_e[${index}] invalid capabilityCode: ${fixture.capabilityCode}`);
  }
  if (typeof fixture.id !== 'string' || !fixture.id.startsWith('spec-e-')) {
    throw new Error(`track_e[${index}] id must start with "spec-e-"`);
  }
  if (typeof fixture.contractAssertion !== 'string' || !fixture.contractAssertion.trim()) {
    throw new Error(`track_e[${index}] missing contractAssertion`);
  }

  // Validate 7-surface deletion propagation specification invariants when declared
  if (fixture.specPayload?.kind === 'deletion_propagation_spec') {
    const targets = fixture.specPayload.requiredTargets;
    const expectedInvalid = fixture.expectValidationError === true;
    const validTargets = Array.isArray(targets)
      && targets.length === REQUIRED_DELETION_TARGETS.length
      && new Set(targets).size === REQUIRED_DELETION_TARGETS.length
      && REQUIRED_DELETION_TARGETS.every((t) => targets.includes(t))
      && fixture.specPayload.revivedDeletedRefCount === 0
      && fixture.specPayload.staleRetryBlocked === true;

    if (!expectedInvalid && !validTargets) {
      throw new Error(`track_e[${index}] positive deletion spec missing 7-surface invariants`);
    }
    if (expectedInvalid && validTargets) {
      throw new Error(`track_e[${index}] negative deletion spec unexpectedly satisfied invariants`);
    }
  }

  if (fixture.specPayload?.kind === 'owner_export_spec') {
    const expectedInvalid = fixture.expectValidationError === true;
    const validExport = fixture.specPayload.ownerScopedOnly === true
      && fixture.specPayload.counterpartyRawSourceIncluded === false
      && fixture.specPayload.rawFreeDeliveriesOnly === true;

    if (!expectedInvalid && !validExport) {
      throw new Error(`track_e[${index}] positive export spec missing isolation invariants`);
    }
    if (expectedInvalid && validExport) {
      throw new Error(`track_e[${index}] negative export spec unexpectedly satisfied invariants`);
    }
  }

  return Object.freeze({
    id: fixture.id,
    capabilityCode: fixture.capabilityCode,
    deploymentStatus: TRACK_E_DEPLOYMENT_STATUS,
    evaluatedInProduction: false,
    specValid: true,
  });
}

/**
 * Ensures Track E fixtures are never merged into active production denominators.
 */
export function assertTrackEExcludedFromProduction(activeTasks) {
  const leaked = activeTasks.filter((t) => t?.track === 'E' || t?.deploymentStatus === TRACK_E_DEPLOYMENT_STATUS);
  if (leaked.length > 0) {
    throw new Error(`Track E specification fixtures leaked into active benchmark denominator: ${leaked.map((t) => t.id).join(', ')}`);
  }
}
