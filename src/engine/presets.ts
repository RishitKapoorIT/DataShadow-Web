import type { ApplicantProfile, CohortBenchmarkResponse } from './types';

export interface DemoPreset {
  id: string;
  label: string;
  description: string;
  profile: ApplicantProfile;
}

export const EMPTY_PROFILE: ApplicantProfile = {
  fullName: '',
  email: '',
  phone: '',
  pan: '',
  aadhaarId: '',
  cardNumber: '',
  age: 28,
  cityTier: 'Tier-1',
  monthlyIncome: 0,
  existingEmi: 0,
  requestedLoan: 0,
  tenureMonths: 36,
};

/** Synthetic-only presets for instant demoing (zero real PII). */
export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: 'standard',
    label: 'Standard Applicant',
    description: 'Balanced Tier-1 applicant with valid synthetic PAN, Aadhaar & card',
    profile: {
      fullName: 'Aarav Mehta',
      email: 'aarav.mehta@example.test',
      phone: '+91 9876543210',
      pan: 'ABCDE1234F',
      aadhaarId: '999911112221',
      cardNumber: '4111111111111111',
      age: 29,
      cityTier: 'Tier-1',
      monthlyIncome: 95000,
      existingEmi: 18000,
      requestedLoan: 1200000,
      tenureMonths: 48,
    },
  },
  {
    id: 'high_pii',
    label: 'High-PII Stress Test',
    description: 'High debt-to-income + full sensitive identifiers to test 422 blocking',
    profile: {
      fullName: 'Priya Nair',
      email: 'priya.nair@example.test',
      phone: '9811122233',
      pan: 'PQRSX5678K',
      aadhaarId: '999911112221',
      cardNumber: '5500000000000004',
      age: 41,
      cityTier: 'Tier-2',
      monthlyIncome: 65000,
      existingEmi: 34000,
      requestedLoan: 1500000,
      tenureMonths: 36,
    },
  },
  {
    id: 'rare_outlier',
    label: 'Rare Profile (K-Anonymity)',
    description: 'Young high-earner outlier that triggers automatic bucket widening',
    profile: {
      fullName: 'Kabir Sen',
      email: 'kabir.sen@example.test',
      phone: '9900112233',
      pan: 'LMNOP9012Q',
      aadhaarId: '999911112221',
      cardNumber: '4111111111111111',
      age: 21,
      cityTier: 'Tier-1',
      monthlyIncome: 310000,
      existingEmi: 25000,
      requestedLoan: 2500000,
      tenureMonths: 60,
    },
  },
];

/** Cached cohort baseline stored locally for offline / max-privacy execution. */
export const FALLBACK_COHORT_BASELINE: CohortBenchmarkResponse = {
  cohortId: 'local-cached-baseline',
  cohortSize: 4200,
  cohortApprovalRate: 0.76,
  baseAprMin: 9.2,
  baseAprMax: 11.4,
  maxDtiAllowed: 0.45,
  cohortMedianLoan: 1400000,
  source: 'LOCAL_CACHE',
};
