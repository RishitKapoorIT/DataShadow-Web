export type SensitivityLevel = 'HIGH' | 'MEDIUM' | 'LOW';
export type ExecutionTarget = 'LOCAL' | 'REMOTE' | 'LOCAL_CACHED';
export type PrivacyMode = 'balanced' | 'max_privacy';
export type NetworkState = 'online' | 'offline';
export type CityTier = 'Tier-1' | 'Tier-2' | 'Tier-3';

export interface ApplicantProfile {
  fullName: string;
  email: string;
  phone: string;
  pan: string;
  aadhaarId: string;
  cardNumber: string;
  age: number;
  cityTier: CityTier;
  monthlyIncome: number;
  existingEmi: number;
  requestedLoan: number;
  tenureMonths: number;
}

export interface FieldClassification {
  field: keyof ApplicantProfile;
  category: 'IDENTITY' | 'FINANCIAL_ID' | 'FINANCIAL_EXACT' | 'DEMOGRAPHIC';
  sensitivity: SensitivityLevel;
  detector: 'LUHN' | 'VERHOEFF' | 'REGEX' | 'SCHEMA_RULE';
  detectedSensitivePattern: boolean;
  reason: string;
}

export type OperationId =
  | 'pii_classification'
  | 'local_affordability_math'
  | 'generalization_k_anonymity'
  | 'cohort_benchmarking'
  | 'local_result_reconstruction';

export interface PolicyDecision {
  operation: OperationId;
  label: string;
  needsServerCohort: boolean;
  sensitivity: SensitivityLevel;
  execution: ExecutionTarget;
  queuedForSync: boolean;
  reason: string;
}

export interface MinimizedPayload {
  ageBand: string;
  incomeBand: string;
  cityTier: CityTier;
  dtiBucket: string;
  tenureBand: string;
  guardrailsApplied: string[];
}

export interface MinimizationMetrics {
  rawBytes: number;
  minimizedBytes: number;
  byteReductionPct: number;
  totalFields: number;
  fieldsTransmitted: number;
  sensitiveFieldsBlocked: number;
}

export interface CohortBenchmarkResponse {
  cohortId: string;
  cohortSize: number;
  cohortApprovalRate: number;
  baseAprMin: number;
  baseAprMax: number;
  maxDtiAllowed: number;
  cohortMedianLoan: number;
  source: 'REMOTE_SERVER' | 'LOCAL_CACHE';
}

export interface ReconstructedOffer {
  applicantName: string;
  eligible: boolean;
  personalizedMaxLoan: number;
  estimatedApr: number;
  estimatedMonthlyEmi: number;
  exactDtiRatio: number;
  cohortPercentileHint: string;
  cohortSource: 'REMOTE_SERVER' | 'LOCAL_CACHE';
  reconstructedLocally: true;
  summary: string;
}

export interface AuditEntry {
  timestamp: string;
  stage: 'CLASSIFY' | 'POLICY' | 'MINIMIZE' | 'GUARDRAIL' | 'NETWORK' | 'GATE' | 'RECONSTRUCT';
  message: string;
}
