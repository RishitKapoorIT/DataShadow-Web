import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  getCatalogRecommendations,
  getInsuranceBenchmarks,
  getRecruitmentBenchmarks,
  isWithinPayloadLimit,
  issueCapabilityToken,
  scoreCohort,
  validateEcommercePayload,
  validateInsurancePayload,
  validateMinimizedPayload,
  validateRecruitmentPayload,
  verifyCapabilityToken,
} from '../../../api/_lib';
import { buildPrivacyReceipt, formatReceiptMarkdown } from '../auditExport';
import { classifyProfile, isValidLuhn, isValidVerhoeff } from '../classifier';
import {
  classifyEcommerceProfile,
  ECOMMERCE_PRESETS,
  minimizeEcommerceProfile,
  reconstructRecommendationsLocally,
} from '../ecommerce';
import {
  classifyInsuranceProfile,
  INSURANCE_PRESETS,
  minimizeInsuranceProfile,
  reconstructInsuranceQuoteLocally,
} from '../insurance';
import {
  classifyRecruitmentProfile,
  minimizeRecruitmentProfile,
  RECRUITMENT_PRESETS,
  reconstructRecruitmentFitLocally,
} from '../recruitment';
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

  it('classifies sensitive PII fields and catches cross-field PII patterns', () => {
    const profile = {
      ...DEMO_PRESETS[0].profile,
      fullName: 'ABCDE1234F', // PAN typed into fullName field
    };
    const classified = classifyProfile(profile);
    const byField = Object.fromEntries(classified.map((c) => [c.field, c]));

    expect(byField.fullName.sensitivity).toBe('HIGH');
    expect(byField.fullName.detector).toBe('REGEX');
    expect(byField.fullName.detectedSensitivePattern).toBe(true);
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

  it('minimizes payloads and triggers widening heuristics for both outlier branches', () => {
    const youngHighEarner = DEMO_PRESETS[2].profile;
    const { payload: p1 } = minimizeProfile(youngHighEarner);
    expect(p1.ageBand).toBe('18-34');
    expect(p1.incomeBand).toBe('150k+');
    expect(p1.guardrailsApplied.length).toBe(1);

    const tier3HighEarner = {
      ...DEMO_PRESETS[0].profile,
      age: 35,
      cityTier: 'Tier-3' as const,
      monthlyIncome: 300000,
    };
    const { payload: p2 } = minimizeProfile(tier3HighEarner);
    expect(p2.incomeBand).toBe('150k+');
    expect(p2.guardrailsApplied.length).toBe(1);

    const metrics = computeMinimizationMetrics(
      youngHighEarner,
      p1,
      classifyProfile(youngHighEarner),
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

  it('enforces 16KB limit, strict 422 gate, and capability token expiry', () => {
    const { token } = issueCapabilityToken();
    expect(verifyCapabilityToken(`Bearer ${token}`).valid).toBe(true);
    expect(verifyCapabilityToken('Bearer tampered.token').valid).toBe(false);

    // Expired token check
    const expiredPayload = Buffer.from(
      JSON.stringify({ scopes: ['process:minimized'], iat: 100, exp: 101 })
    ).toString('base64url');
    const expiredSig = crypto
      .createHmac('sha256', 'datashadow-ephemeral-dev-secret-2026')
      .update(expiredPayload)
      .digest('base64url');
    expect(verifyCapabilityToken(`Bearer ${expiredPayload}.${expiredSig}`).valid).toBe(false);

    // 16KB payload size cap
    expect(isWithinPayloadLimit({ ok: true })).toBe(true);
    expect(isWithinPayloadLimit({ blob: 'a'.repeat(17 * 1024) })).toBe(false);

    // Missing field rejected
    expect(validateMinimizedPayload({ ageBand: '25-34' }).ok).toBe(false);

    // Disallowed PII field rejected
    const piiGate = validateMinimizedPayload({
      ageBand: '25-34',
      incomeBand: '80k-150k',
      cityTier: 'Tier-1',
      dtiBucket: '0-20%',
      tenureBand: '25-60m',
      email: 'leak@example.test',
    });
    expect(piiGate.ok).toBe(false);

    // Valid minimized payload passes
    const validGate = validateMinimizedPayload({
      ageBand: '25-34',
      incomeBand: '80k-150k',
      cityTier: 'Tier-1',
      dtiBucket: '0-20%',
      tenureBand: '25-60m',
    });
    expect(validGate.ok).toBe(true);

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

  it('builds sanitized privacy audit receipts with zero raw PII', () => {
    const profile = DEMO_PRESETS[0].profile;
    const { payload } = minimizeProfile(profile);
    const policies = evaluateExecutionPolicies('balanced', 'online');
    const metrics = computeMinimizationMetrics(profile, payload, classifyProfile(profile), true);

    const receipt = buildPrivacyReceipt(metrics, payload, policies, []);
    const serialized = JSON.stringify(receipt);
    const md = formatReceiptMarkdown(receipt);

    expect(receipt.rawPiiIncluded).toBe(false);
    const sensitiveTokens = [
      profile.fullName,
      profile.email,
      profile.phone,
      profile.pan,
      profile.aadhaarId,
      profile.cardNumber,
      String(profile.monthlyIncome),
      String(profile.existingEmi),
      String(profile.requestedLoan),
    ];
    for (const value of sensitiveTokens) {
      expect(serialized).not.toContain(value);
      expect(md).not.toContain(value);
    }
    expect(md).toContain('DataShadow Privacy Audit Receipt');
  });

  it('computes consistent non-zero wire metrics when transmitted and 0B when local-only', () => {
    for (const preset of [DEMO_PRESETS[0], DEMO_PRESETS[2]]) {
      const classified = classifyProfile(preset.profile);
      const { payload } = minimizeProfile(preset.profile);

      const remoteMetrics = computeMinimizationMetrics(preset.profile, payload, classified, true);
      expect(remoteMetrics.fieldsTransmitted).toBe(5);
      expect(remoteMetrics.minimizedBytes).toBeGreaterThan(50);
      expect(remoteMetrics.minimizedBytes).toBeLessThan(remoteMetrics.rawBytes);
      expect(remoteMetrics.byteReductionPct).toBeGreaterThan(40);
      expect(remoteMetrics.byteReductionPct).toBeLessThan(95);

      const localMetrics = computeMinimizationMetrics(preset.profile, payload, classified, false);
      expect(localMetrics.fieldsTransmitted).toBe(0);
      expect(localMetrics.minimizedBytes).toBe(0);
      expect(localMetrics.byteReductionPct).toBe(100);
    }
  });

  it('minimizes e-commerce profile, enforces 422 gate, and re-ranks locally by budget', () => {
    const profile = {
      ...ECOMMERCE_PRESETS[0].profile,
      recentSearches: ['keyboard', 'test@example.com'],
    };
    const classified = classifyEcommerceProfile(profile);
    expect(classified.flaggedPatterns.length).toBeGreaterThan(0);

    const min = minimizeEcommerceProfile(profile, true);
    expect(min.wirePayload).toEqual({ categoryAffinity: 'electronics', priceTierBand: 'mid' });
    expect(min.minimizedBytes).toBeGreaterThan(20);
    expect(min.byteReductionPct).toBeGreaterThan(50);

    // 422 gate rejects raw search history or PII
    expect(
      validateEcommercePayload({
        ...min.wirePayload,
        recentSearches: profile.recentSearches,
      }).ok
    ).toBe(false);
    expect(validateEcommercePayload(min.wirePayload).ok).toBe(true);

    const catalog = getCatalogRecommendations(min.wirePayload);
    const ranked = reconstructRecommendationsLocally(profile, catalog);
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0].withinBudget).toBe(true);
    expect(ranked[0].priceInr).toBeLessThanOrEqual(profile.maxBudgetInr);
  });

  it('minimizes insurance profile, enforces 422 gate, and reconstructs quote locally', () => {
    const profile = INSURANCE_PRESETS[0].profile;
    const classified = classifyInsuranceProfile(profile);
    expect(classified.flaggedPatterns.length).toBeGreaterThan(0);

    const min = minimizeInsuranceProfile(profile, true);
    expect(min.wirePayload).toEqual({
      riskTierBand: 'low',
      ageBand: '30-44',
      regionTier: 'Tier-1',
    });
    expect(min.minimizedBytes).toBeGreaterThan(20);

    expect(
      validateInsurancePayload({
        ...min.wirePayload,
        nationalId: profile.nationalId,
      }).ok
    ).toBe(false);
    expect(validateInsurancePayload(min.wirePayload).ok).toBe(true);

    const bench = getInsuranceBenchmarks(min.wirePayload);
    const quote = reconstructInsuranceQuoteLocally(profile, bench);
    expect(quote.estimatedAnnualPremiumInr).toBeGreaterThan(0);
    expect(quote.source).toBe('REMOTE_SERVER');
  });

  it('minimizes recruitment profile, enforces nested 422 gate, and computes role fit locally', () => {
    const profile = RECRUITMENT_PRESETS[0].profile;
    const classified = classifyRecruitmentProfile(profile);
    expect(classified.flaggedPatterns.length).toBeGreaterThan(0);

    const min = minimizeRecruitmentProfile(profile, true);
    expect(min.wirePayload).toEqual({
      eligibilityFlags: {
        workAuthorized: true,
        degreeVerified: true,
        noticePeriodReady: true,
      },
      experienceBand: '3-5y',
    });

    // Rejects raw salary AND extra nested flags
    expect(
      validateRecruitmentPayload({
        ...min.wirePayload,
        currentCompensationInr: profile.currentCompensationInr,
      }).ok
    ).toBe(false);
    expect(
      validateRecruitmentPayload({
        eligibilityFlags: { ...min.wirePayload.eligibilityFlags, extraFlag: true },
        experienceBand: '3-5y',
      }).ok
    ).toBe(false);
    expect(validateRecruitmentPayload(min.wirePayload).ok).toBe(true);

    const bench = getRecruitmentBenchmarks(min.wirePayload);
    const fit = reconstructRecruitmentFitLocally(profile, bench);
    expect(fit.roleFitScore).toBeGreaterThan(50);
    expect(fit.source).toBe('REMOTE_SERVER');
  });

  it('rejects raw PII patterns even when placed inside allowed gate fields', () => {
    expect(
      validateMinimizedPayload({
        ageBand: 'leak@example.test',
        incomeBand: '80k-150k',
        cityTier: 'Tier-1',
        dtiBucket: '0-20%',
        tenureBand: '25-60m',
      }).ok
    ).toBe(false);

    expect(
      validateEcommercePayload({
        categoryAffinity: 'ABCDE1234F',
        priceTierBand: 'mid',
      }).ok
    ).toBe(false);

    expect(
      validateInsurancePayload({
        riskTierBand: '9876543210',
        ageBand: '30-44',
        regionTier: 'Tier-1',
      }).ok
    ).toBe(false);

    expect(
      validateRecruitmentPayload({
        eligibilityFlags: {
          workAuthorized: true,
          degreeVerified: true,
          noticePeriodReady: true,
        },
        experienceBand: 'candidate@example.test',
      }).ok
    ).toBe(false);
  });
});
