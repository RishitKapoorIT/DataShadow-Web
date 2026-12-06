import { detectSensitiveValue } from './classifier';

export type ExperienceBand = '0-2y' | '3-5y' | '6-10y' | '10y+';

export interface RecruitmentLocalProfile {
  resumeSummary: string;
  governmentId: string;
  homeAddress: string;
  currentCompensationInr: number;
  yearsExperience: number;
  workAuthorized: boolean;
  degreeVerified: boolean;
  noticeDays: number;
}

export interface RecruitmentWirePayload {
  eligibilityFlags: {
    workAuthorized: boolean;
    degreeVerified: boolean;
    noticePeriodReady: boolean;
  };
  experienceBand: ExperienceBand;
}

export interface RecruitmentBenchmarkResponse {
  bandId: string;
  cohortShortlistRate: number;
  targetBandMinInr: number;
  targetBandMaxInr: number;
  nextStepGuidance: string;
  source: 'REMOTE_SERVER' | 'LOCAL_CACHE';
}

export interface ReconstructedRecruitmentFit {
  roleFitScore: number;
  compensationAlignment: string;
  nextStepStatus: string;
  source: 'REMOTE_SERVER' | 'LOCAL_CACHE';
}

export const RECRUITMENT_PRESETS: Array<{
  id: string;
  label: string;
  profile: RecruitmentLocalProfile;
}> = [
  {
    id: 'senior_eng',
    label: 'Mid-Senior Engineer',
    profile: {
      resumeSummary: '5 yrs TypeScript, React, distributed systems, led 4-person frontend team',
      governmentId: 'ABCDE1234F',
      homeAddress: '400001 · Marine Lines, Mumbai',
      currentCompensationInr: 1850000,
      yearsExperience: 5,
      workAuthorized: true,
      degreeVerified: true,
      noticeDays: 30,
    },
  },
  {
    id: 'grad_candidate',
    label: 'Early-Career Candidate',
    profile: {
      resumeSummary: '1.5 yrs full-stack internships & Vite/Node projects, B.Tech CSE',
      governmentId: 'PQRSX5678K',
      homeAddress: '560001 · Indiranagar, Bengaluru',
      currentCompensationInr: 750000,
      yearsExperience: 2,
      workAuthorized: true,
      degreeVerified: true,
      noticeDays: 15,
    },
  },
];

export const FALLBACK_RECRUITMENT_BENCHMARK: RecruitmentBenchmarkResponse = {
  bandId: '3-5y:eligible',
  cohortShortlistRate: 0.74,
  targetBandMinInr: 1600000,
  targetBandMaxInr: 2400000,
  nextStepGuidance: 'Eligible for technical screen — schedule 45-min architecture round',
  source: 'LOCAL_CACHE',
};

export function classifyRecruitmentProfile(profile: RecruitmentLocalProfile): {
  totalFields: number;
  sensitiveCount: number;
  flaggedPatterns: string[];
} {
  const flaggedPatterns: string[] = [];
  for (const sample of [profile.resumeSummary, profile.governmentId, profile.homeAddress]) {
    const hit = detectSensitiveValue(sample);
    if (hit) flaggedPatterns.push(hit.label);
  }
  return { totalFields: 8, sensitiveCount: 5, flaggedPatterns };
}

export function minimizeRecruitmentProfile(
  profile: RecruitmentLocalProfile,
  transmitted: boolean
): {
  wirePayload: RecruitmentWirePayload;
  rawBytes: number;
  minimizedBytes: number;
  byteReductionPct: number;
  fieldsTransmitted: number;
  totalFields: number;
} {
  let experienceBand: ExperienceBand = '3-5y';
  if (profile.yearsExperience <= 2) experienceBand = '0-2y';
  else if (profile.yearsExperience >= 11) experienceBand = '10y+';
  else if (profile.yearsExperience >= 6) experienceBand = '6-10y';

  const wirePayload: RecruitmentWirePayload = {
    eligibilityFlags: {
      workAuthorized: profile.workAuthorized,
      degreeVerified: profile.degreeVerified,
      noticePeriodReady: profile.noticeDays <= 45,
    },
    experienceBand,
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
    fieldsTransmitted: transmitted ? 2 : 0,
    totalFields: 8,
  };
}

/** Reconstructs role-fit & compensation alignment locally without exposing exact salary or resume. */
export function reconstructRecruitmentFitLocally(
  profile: RecruitmentLocalProfile,
  benchmark: RecruitmentBenchmarkResponse
): ReconstructedRecruitmentFit {
  const flagsPassed =
    (profile.workAuthorized ? 1 : 0) +
    (profile.degreeVerified ? 1 : 0) +
    (profile.noticeDays <= 45 ? 1 : 0);
  const roleFitScore = Math.min(98, Math.round(benchmark.cohortShortlistRate * 100 * (flagsPassed / 3)));

  let compensationAlignment = 'Within role target band (computed locally)';
  if (profile.currentCompensationInr > benchmark.targetBandMaxInr) {
    compensationAlignment = 'Above role target band (computed locally — not shared)';
  } else if (profile.currentCompensationInr < benchmark.targetBandMinInr) {
    compensationAlignment = 'Room for upward adjustment within role band';
  }

  return {
    roleFitScore,
    compensationAlignment,
    nextStepStatus:
      flagsPassed === 3
        ? benchmark.nextStepGuidance
        : 'Manual eligibility review needed (local flag check)',
    source: benchmark.source,
  };
}
