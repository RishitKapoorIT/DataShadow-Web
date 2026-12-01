import type { NetworkState, PolicyDecision, PrivacyMode } from './types';

/**
 * Classifies each computation step and decides LOCAL vs REMOTE vs LOCAL_CACHED
 * based on data sensitivity, whether server cohort data is required, privacy mode,
 * and current network connectivity.
 */
export function evaluateExecutionPolicies(
  privacyMode: PrivacyMode,
  networkState: NetworkState
): PolicyDecision[] {
  const canUseRemote = privacyMode === 'balanced' && networkState === 'online';

  const cohortDecision: PolicyDecision = canUseRemote
    ? {
        operation: 'cohort_benchmarking',
        label: 'Cohort Benchmarking & Rate Lookup',
        needsServerCohort: true,
        sensitivity: 'LOW',
        execution: 'REMOTE',
        queuedForSync: false,
        reason: 'Online + Balanced mode: sends generalized bands only (0 raw PII)',
      }
    : {
        operation: 'cohort_benchmarking',
        label: 'Cohort Benchmarking & Rate Lookup',
        needsServerCohort: true,
        sensitivity: 'LOW',
        execution: 'LOCAL_CACHED',
        queuedForSync: networkState === 'offline' && privacyMode === 'balanced',
        reason:
          privacyMode === 'max_privacy'
            ? 'Maximum Privacy mode: 0 bytes leave browser; using local cohort baseline'
            : 'Restricted connectivity: using cached cohort baseline & queuing remote sync',
      };

  return [
    {
      operation: 'pii_classification',
      label: 'PII Detection & Checksums (Luhn / Verhoeff)',
      needsServerCohort: false,
      sensitivity: 'HIGH',
      execution: 'LOCAL',
      queuedForSync: false,
      reason: 'High-sensitivity identity & financial IDs never leave browser',
    },
    {
      operation: 'local_affordability_math',
      label: 'Exact DTI & Affordability Calculation',
      needsServerCohort: false,
      sensitivity: 'HIGH',
      execution: 'LOCAL',
      queuedForSync: false,
      reason: 'Exact income and EMI values remain local',
    },
    {
      operation: 'generalization_k_anonymity',
      label: 'Feature Generalization & K-Anonymity Guardrail',
      needsServerCohort: false,
      sensitivity: 'MEDIUM',
      execution: 'LOCAL',
      queuedForSync: false,
      reason: 'Transforms exact numbers into coarse bands before any transmission',
    },
    cohortDecision,
    {
      operation: 'local_result_reconstruction',
      label: 'Personalized Offer Reconstruction',
      needsServerCohort: false,
      sensitivity: 'HIGH',
      execution: 'LOCAL',
      queuedForSync: false,
      reason: 'Re-joins generalized server cohort result with exact local profile',
    },
  ];
}
