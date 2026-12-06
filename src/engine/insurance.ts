import { detectSensitiveValue } from './classifier';

export type RiskTierBand = 'low' | 'moderate' | 'elevated';
export type InsuranceAgeBand = '18-29' | '30-44' | '45-59' | '60+';
export type RegionTier = 'Tier-1' | 'Tier-2' | 'Tier-3';

export interface InsuranceLocalProfile {
  medicalLifestyleAnswers: string;
  nationalId: string;
  vehicleVinOrHistory: string;
  exactAge: number;
  regionTier: RegionTier;
  desiredCoverageInr: number;
}

export interface InsuranceWirePayload {
  riskTierBand: RiskTierBand;
  ageBand: InsuranceAgeBand;
  regionTier: RegionTier;
}

export interface InsuranceBenchmarkResponse {
  bandId: string;
  baseRatePerLakh: number;
  coverageMultiplier: number;
  deductibleInr: number;
  source: 'REMOTE_SERVER' | 'LOCAL_CACHE';
}

export interface ReconstructedInsuranceQuote {
  estimatedAnnualPremiumInr: number;
  estimatedMonthlyInr: number;
  recommendedDeductibleInr: number;
  coverageSummary: string;
  source: 'REMOTE_SERVER' | 'LOCAL_CACHE';
}

export const INSURANCE_PRESETS: Array<{
  id: string;
  label: string;
  profile: InsuranceLocalProfile;
}> = [
  {
    id: 'low_risk_commuter',
    label: 'Low-Risk Commuter',
    profile: {
      medicalLifestyleAnswers: 'Non-smoker, regular annual checkups, zero claims in 4 years',
      nationalId: '999911112221',
      vehicleVinOrHistory: 'MH01AB1234 · Clean service record',
      exactAge: 31,
      regionTier: 'Tier-1',
      desiredCoverageInr: 1000000,
    },
  },
  {
    id: 'elevated_family',
    label: 'Family + Pre-Existing',
    profile: {
      medicalLifestyleAnswers: 'Mild hypertension managed with medication, 1 prior claim',
      nationalId: '999911112221',
      vehicleVinOrHistory: 'KA03CD5678 · Minor bumper repair 2024',
      exactAge: 48,
      regionTier: 'Tier-2',
      desiredCoverageInr: 2000000,
    },
  },
];

export const FALLBACK_INSURANCE_BENCHMARK: InsuranceBenchmarkResponse = {
  bandId: 'moderate:30-44:Tier-1',
  baseRatePerLakh: 980,
  coverageMultiplier: 1.05,
  deductibleInr: 10000,
  source: 'LOCAL_CACHE',
};

export function classifyInsuranceProfile(profile: InsuranceLocalProfile): {
  totalFields: number;
  sensitiveCount: number;
  flaggedPatterns: string[];
} {
  const flaggedPatterns: string[] = [];
  for (const sample of [
    profile.medicalLifestyleAnswers,
    profile.nationalId,
    profile.vehicleVinOrHistory,
  ]) {
    const hit = detectSensitiveValue(sample);
    if (hit) flaggedPatterns.push(hit.label);
  }
  return { totalFields: 6, sensitiveCount: 5, flaggedPatterns };
}

export function minimizeInsuranceProfile(
  profile: InsuranceLocalProfile,
  transmitted: boolean
): {
  wirePayload: InsuranceWirePayload;
  rawBytes: number;
  minimizedBytes: number;
  byteReductionPct: number;
  fieldsTransmitted: number;
  totalFields: number;
} {
  const lower = `${profile.medicalLifestyleAnswers} ${profile.vehicleVinOrHistory}`.toLowerCase();
  let riskTierBand: RiskTierBand = 'low';
  if (/(hypertension|diabetes|(?<!non-)smoker|prior claim|accident|surgery)/.test(lower)) {
    riskTierBand = 'elevated';
  } else if (/(repair|(?<!zero |no )claims?\b|allergy|astigmatism)/.test(lower)) {
    riskTierBand = 'moderate';
  }

  let ageBand: InsuranceAgeBand = '30-44';
  if (profile.exactAge < 30) ageBand = '18-29';
  else if (profile.exactAge >= 60) ageBand = '60+';
  else if (profile.exactAge >= 45) ageBand = '45-59';

  const wirePayload: InsuranceWirePayload = {
    riskTierBand,
    ageBand,
    regionTier: profile.regionTier,
  };

  const rawBytes = new TextEncoder().encode(JSON.stringify(profile)).length;
  const minimizedBytes = transmitted
    ? new TextEncoder().encode(JSON.stringify(wirePayload)).length
    : 0;
  const byteReductionPct =
    rawBytes > 0 ? Number((((rawBytes - minimizedBytes) / rawBytes) * 100).toFixed(1)) : 0;

  return {
    wirePayload,
    rawBytes,
    minimizedBytes,
    byteReductionPct,
    fieldsTransmitted: transmitted ? 3 : 0,
    totalFields: 6,
  };
}

/** Reconstructs tailored annual/monthly premium locally from generalized cohort rate + exact desired coverage. */
export function reconstructInsuranceQuoteLocally(
  profile: InsuranceLocalProfile,
  benchmark: InsuranceBenchmarkResponse
): ReconstructedInsuranceQuote {
  const lakhs = Math.max(1, profile.desiredCoverageInr / 100000);
  const estimatedAnnualPremiumInr = Math.round(
    lakhs * benchmark.baseRatePerLakh * benchmark.coverageMultiplier
  );
  const estimatedMonthlyInr = Math.round(estimatedAnnualPremiumInr / 12);
  return {
    estimatedAnnualPremiumInr,
    estimatedMonthlyInr,
    recommendedDeductibleInr: benchmark.deductibleInr,
    coverageSummary: `₹${(profile.desiredCoverageInr / 100000).toFixed(1)}L cover · ${benchmark.bandId}`,
    source: benchmark.source,
  };
}
