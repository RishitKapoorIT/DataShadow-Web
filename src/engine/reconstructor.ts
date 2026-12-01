import type {
  ApplicantProfile,
  CohortBenchmarkResponse,
  ReconstructedOffer,
} from './types';

function calculateMonthlyEmi(principal: number, annualRatePct: number, months: number): number {
  const monthlyRate = annualRatePct / 12 / 100;
  if (monthlyRate <= 0 || months <= 0) return Math.round(principal / Math.max(months, 1));
  const factor = Math.pow(1 + monthlyRate, months);
  return Math.round((principal * monthlyRate * factor) / (factor - 1));
}

/**
 * Reconstructs a personalized loan pre-qualification offer locally in the browser
 * by joining generalized server cohort benchmarks with exact local user data.
 */
export function reconstructOfferLocally(
  profile: ApplicantProfile,
  cohort: CohortBenchmarkResponse
): ReconstructedOffer {
  const safeIncome = Math.max(profile.monthlyIncome, 1);
  const exactDtiRatio = Number((profile.existingEmi / safeIncome).toFixed(3));
  const availableMonthlyCapacity = Math.max(
    0,
    profile.monthlyIncome * cohort.maxDtiAllowed - profile.existingEmi
  );

  // Interpolate personalized APR inside the server's cohort APR band using local DTI headroom
  const dtiHeadroom = Math.max(0, Math.min(1, (cohort.maxDtiAllowed - exactDtiRatio) / cohort.maxDtiAllowed));
  const estimatedApr = Number(
    (cohort.baseAprMax - dtiHeadroom * (cohort.baseAprMax - cohort.baseAprMin)).toFixed(2)
  );

  const monthlyRate = estimatedApr / 12 / 100;
  const months = Math.max(profile.tenureMonths, 6);
  const factor = Math.pow(1 + monthlyRate, months);
  const maxPrincipalFromCapacity =
    monthlyRate > 0
      ? Math.round((availableMonthlyCapacity * (factor - 1)) / (monthlyRate * factor))
      : Math.round(availableMonthlyCapacity * months);

  const personalizedMaxLoan = Math.max(0, Math.round(maxPrincipalFromCapacity / 1000) * 1000);
  const eligible =
    exactDtiRatio < cohort.maxDtiAllowed &&
    personalizedMaxLoan >= Math.min(profile.requestedLoan, 50000);

  const estimatedMonthlyEmi = calculateMonthlyEmi(
    Math.min(profile.requestedLoan, personalizedMaxLoan || profile.requestedLoan),
    estimatedApr,
    months
  );

  const ratioToCohort = cohort.cohortMedianLoan > 0 ? personalizedMaxLoan / cohort.cohortMedianLoan : 1;
  const cohortPercentileHint =
    ratioToCohort >= 1.2
      ? 'Top 25% affordability in your generalized cohort'
      : ratioToCohort >= 0.85
      ? 'Aligned with cohort median affordability'
      : 'Below cohort median — consider longer tenure or lower amount';

  const firstName = profile.fullName.trim().split(/\s+/)[0] || 'Applicant';

  return {
    applicantName: profile.fullName.trim() || 'Applicant',
    eligible,
    personalizedMaxLoan,
    estimatedApr,
    estimatedMonthlyEmi,
    exactDtiRatio,
    cohortPercentileHint,
    cohortSource: cohort.source,
    reconstructedLocally: true,
    summary: eligible
      ? `${firstName}, based on your exact local finances, you pre-qualify for up to ₹${personalizedMaxLoan.toLocaleString('en-IN')} at ~${estimatedApr}% APR.`
      : `${firstName}, your exact local DTI (${Math.round(exactDtiRatio * 100)}%) exceeds the ${Math.round(cohort.maxDtiAllowed * 100)}% cohort threshold for this request.`,
  };
}
