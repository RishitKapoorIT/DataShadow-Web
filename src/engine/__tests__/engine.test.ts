import { describe, expect, it } from 'vitest';
import {
  issueCapabilityToken,
  scoreCohort,
  validateMinimizedPayload,
  verifyCapabilityToken,
} from '../../../api/_lib';
import { classifyProfile, isValidLuhn, isValidVerhoeff } from '../classifier';
import { computeMinimizationMetrics, minimizeProfile } from '../minimizer';
import { evaluateExecutionPolicies } from '../policyEngine';
import { DEMO_PRESETS, FALLBACK_COHORT_BASELINE } from '../presets';
import { reconstructOfferLocally } from '../reconstructor';

describe('DataShadow Zero-Trust Engine', () => {
  it('validates card numbers with Luhn and 12-digit IDs with Verhoeff', () => {
    expect(isValidLuhn('4111 1111 1111 1111')).toBe(true);
    expect(isValidLuhn('4111 1111 1111 1112')).toBe(false);

    expect(isValidVerhoeff('999911112221')).toBe(true);
    expect(isValidVerhoeff('999911112227')).toBe(false);
  });

  it('classifies sensitive PII fields as HIGH sensitivity', () => {
    const profile = DEMO_PRESETS[0].profile;
    const classified = classifyProfile(profile);
    const byField = Object.fromEntries(classified.map((c) => [c.field, c]));

    expect(byField.email.sensitivity).toBe('HIGH');
    expect(byField.email.detectedSensitivePattern).toBe(true);
    expect(byField.pan.detectedSensitivePattern).toBe(true);
    expect(byField.cardNumber.detector).toBe('LUHN');
    expect(byField.aadhaarId.detector).toBe('VERHOEFF');
    expect(byField.cityTier.sensitivity).toBe('LOW');
  });

  it('routes cohort benchmarking dynamically across online, offline, and max_privacy', () => {
    const onlineBalanced = evaluateExecutionPolicies('balanced', 'online').find(
      (d) => d.operation === 'cohort_benchmarking'
    );
    expect(onlineBalanced?.execution).toBe('REMOTE');
    expect(onlineBalanced?.queuedForSync).toBe(false);

    const offlineBalanced = evaluateExecutionPolicies('balanced', 'offline').find(
      (d) => d.operation === 'cohort_benchmarking'
    );
    expect(offlineBalanced?.execution).toBe('LOCAL_CACHED');
    expect(offlineBalanced?.queuedForSync).toBe(true);

    const maxPrivacy = evaluateExecutionPolicies('max_privacy', 'online').find(
      (d) => d.operation === 'cohort_benchmarking'
    );
    expect(maxPrivacy?.execution).toBe('LOCAL_CACHED');
    expect(maxPrivacy?.queuedForSync).toBe(false);
  });

  it('minimizes payloads and triggers K-Anonymity bucket widening for rare outliers', () => {
    const rareProfile = DEMO_PRESETS[2].profile; // age 21, income 310k
    const { payload } = minimizeProfile(rareProfile);

    expect(payload.ageBand).toBe('18-34');
    expect(payload.incomeBand).toBe('150k+');
    expect(payload.guardrailsApplied.length).toBeGreaterThan(0);

    const metrics = computeMinimizationMetrics(
      rareProfile,
      payload,
      classifyProfile(rareProfile),
      true
    );
    expect(metrics.byteReductionPct).toBeGreaterThan(50);
    expect(metrics.fieldsTransmitted).toBe(5);
    expect(metrics.totalFields).toBe(12);
  });

  it('reconstructs personalized loan offer locally from generalized cohort data', () => {
    const profile = DEMO_PRESETS[0].profile;
    const offer = reconstructOfferLocally(profile, FALLBACK_COHORT_BASELINE);

    expect(offer.reconstructedLocally).toBe(true);
    expect(offer.applicantName).toBe('Aarav Mehta');
    expect(offer.eligible).toBe(true);
    expect(offer.personalizedMaxLoan).toBeGreaterThan(0);
    expect(offer.estimatedApr).toBeGreaterThanOrEqual(FALLBACK_COHORT_BASELINE.baseAprMin);
    expect(offer.estimatedApr).toBeLessThanOrEqual(FALLBACK_COHORT_BASELINE.baseAprMax);
  });

  it('enforces strict 422 server gate and verifies anonymous capability tokens', () => {
    const { token } = issueCapabilityToken();
    expect(verifyCapabilityToken(`Bearer ${token}`).valid).toBe(true);
    expect(verifyCapabilityToken('Bearer tampered.token').valid).toBe(false);

    const validGate = validateMinimizedPayload({
      ageBand: '25-34',
      incomeBand: '80k-150k',
      cityTier: 'Tier-1',
      dtiBucket: '0-20%',
      tenureBand: '25-60m',
    });
    expect(validGate.ok).toBe(true);

    const piiGate = validateMinimizedPayload({
      ageBand: '25-34',
      incomeBand: '80k-150k',
      cityTier: 'Tier-1',
      dtiBucket: '0-20%',
      tenureBand: '25-60m',
      email: 'leak@example.test',
    });
    expect(piiGate.ok).toBe(false);
    expect(piiGate.violations.length).toBeGreaterThan(0);

    const cohort = scoreCohort({
      ageBand: '25-34',
      incomeBand: '80k-150k',
      cityTier: 'Tier-1',
      dtiBucket: '0-20%',
      tenureBand: '25-60m',
    });
    expect(cohort.source).toBe('REMOTE_SERVER');
    expect(cohort.cohortMedianLoan).toBeGreaterThan(0);
    expect(cohort.baseAprMin).toBeLessThan(cohort.baseAprMax);
  });
});
