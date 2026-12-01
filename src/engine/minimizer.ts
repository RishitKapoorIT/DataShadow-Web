import type {
  ApplicantProfile,
  FieldClassification,
  MinimizationMetrics,
  MinimizedPayload,
} from './types';

function toAgeBand(age: number): string {
  if (age < 25) return '18-24';
  if (age < 35) return '25-34';
  if (age < 45) return '35-44';
  if (age < 55) return '45-54';
  return '55+';
}

function toIncomeBand(monthlyIncome: number): string {
  if (monthlyIncome < 40000) return '<40k';
  if (monthlyIncome < 80000) return '40k-80k';
  if (monthlyIncome < 150000) return '80k-150k';
  if (monthlyIncome < 250000) return '150k-250k';
  return '250k+';
}

function toDtiBucket(dti: number): string {
  if (dti < 0.2) return '0-20%';
  if (dti < 0.35) return '20-35%';
  if (dti < 0.5) return '35-50%';
  return '50%+';
}

function toTenureBand(months: number): string {
  if (months <= 24) return '12-24m';
  if (months <= 60) return '25-60m';
  return '60m+';
}

/**
 * Generalizes an applicant profile into a minimal, non-identifying payload
 * and applies a K-Anonymity guardrail to widen rare outlier combinations.
 */
export function minimizeProfile(profile: ApplicantProfile): {
  payload: MinimizedPayload;
  exactDti: number;
} {
  const safeIncome = Math.max(profile.monthlyIncome, 1);
  const exactDti = Number((profile.existingEmi / safeIncome).toFixed(4));

  let ageBand = toAgeBand(profile.age);
  let incomeBand = toIncomeBand(profile.monthlyIncome);
  const dtiBucket = toDtiBucket(exactDti);
  const tenureBand = toTenureBand(profile.tenureMonths);
  const guardrailsApplied: string[] = [];

  // K-Anonymity guardrail: widen rare age + high-income combinations to prevent re-identification
  if ((profile.age < 23 || profile.age >= 60) && profile.monthlyIncome >= 250000) {
    ageBand = profile.age < 23 ? '18-34' : '45+';
    incomeBand = '150k+';
    guardrailsApplied.push(
      'K-Anonymity guardrail: widened ageBand and incomeBand for rare outlier cohort'
    );
  } else if (profile.cityTier === 'Tier-3' && profile.monthlyIncome >= 250000) {
    incomeBand = '150k+';
    guardrailsApplied.push(
      'K-Anonymity guardrail: widened incomeBand for Tier-3 high-income outlier'
    );
  }

  return {
    payload: {
      ageBand,
      incomeBand,
      cityTier: profile.cityTier,
      dtiBucket,
      tenureBand,
      guardrailsApplied,
    },
    exactDti,
  };
}

/** Computes live byte and field reduction metrics from actual serialized payloads. */
export function computeMinimizationMetrics(
  rawProfile: ApplicantProfile,
  minimizedPayload: MinimizedPayload,
  classifications: FieldClassification[],
  transmitted: boolean
): MinimizationMetrics {
  const rawBytes = new TextEncoder().encode(JSON.stringify(rawProfile)).length;
  const wirePayload = transmitted
    ? {
        ageBand: minimizedPayload.ageBand,
        incomeBand: minimizedPayload.incomeBand,
        cityTier: minimizedPayload.cityTier,
        dtiBucket: minimizedPayload.dtiBucket,
        tenureBand: minimizedPayload.tenureBand,
      }
    : {};
  const minimizedBytes = transmitted
    ? new TextEncoder().encode(JSON.stringify(wirePayload)).length
    : 0;

  const byteReductionPct =
    rawBytes > 0 ? Number((((rawBytes - minimizedBytes) / rawBytes) * 100).toFixed(1)) : 0;

  const totalFields = Object.keys(rawProfile).length;
  const fieldsTransmitted = transmitted ? Object.keys(wirePayload).length : 0;
  const sensitiveFieldsBlocked = classifications.filter(
    (c) => c.sensitivity === 'HIGH' || c.sensitivity === 'MEDIUM'
  ).length;

  return {
    rawBytes,
    minimizedBytes,
    byteReductionPct,
    totalFields,
    fieldsTransmitted,
    sensitiveFieldsBlocked,
  };
}
