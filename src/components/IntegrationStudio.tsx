import { useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Lock,
  Play,
  Shield,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { classifyProfile } from '../engine/classifier';
import {
  classifyEcommerceProfile,
  ECOMMERCE_PRESETS,
  FALLBACK_CATALOG_ITEMS,
  minimizeEcommerceProfile,
  reconstructRecommendationsLocally,
  type EcommerceLocalProfile,
  type RankedRecommendation,
  type RecommendResponse,
} from '../engine/ecommerce';
import {
  classifyInsuranceProfile,
  FALLBACK_INSURANCE_BENCHMARK,
  INSURANCE_PRESETS,
  minimizeInsuranceProfile,
  reconstructInsuranceQuoteLocally,
  type InsuranceBenchmarkResponse,
  type InsuranceLocalProfile,
  type InsuranceWirePayload,
  type ReconstructedInsuranceQuote,
} from '../engine/insurance';
import {
  classifyRecruitmentProfile,
  FALLBACK_RECRUITMENT_BENCHMARK,
  minimizeRecruitmentProfile,
  RECRUITMENT_PRESETS,
  reconstructRecruitmentFitLocally,
  type ReconstructedRecruitmentFit,
  type RecruitmentBenchmarkResponse,
  type RecruitmentLocalProfile,
  type RecruitmentWirePayload,
} from '../engine/recruitment';
import { computeMinimizationMetrics, minimizeProfile } from '../engine/minimizer';
import { evaluateExecutionPolicies } from '../engine/policyEngine';
import { DEMO_PRESETS } from '../engine/presets';
import { reconstructOfferLocally } from '../engine/reconstructor';
import type {
  ApplicantProfile,
  CohortBenchmarkResponse,
  NetworkState,
  PrivacyMode,
} from '../engine/types';

interface IntegrationStudioProps {
  postEndpoint: (
    endpoint: '/api/process' | '/api/recommend' | '/api/insurance' | '/api/recruitment',
    body: unknown,
    retry?: boolean
  ) => Promise<Response>;
  cachedCohort: CohortBenchmarkResponse;
  networkState: NetworkState;
  privacyMode: PrivacyMode;
  onChangePrivacyMode: (mode: PrivacyMode) => void;
  onChangeNetworkState: (state: NetworkState) => void;
  onOpenLiveDemo: () => void;
  onOpenArchitecture: () => void;
}

type EmbeddedScenario = 'loan' | 'ecommerce' | 'insurance' | 'recruitment';
type EmbeddedRunStatus = 'COMPLETED' | 'LOCAL_CACHED' | 'FAILED';

interface TraceStep {
  id: string;
  label: string;
  outcome: string;
  detail: string;
}

interface InsuranceRunResult {
  runStatus: EmbeddedRunStatus;
  httpStatus: number | 'LOCAL_CACHED';
  rawBytes: number;
  minimizedBytes: number;
  byteReductionPct: number;
  sensitiveBlocked: number;
  wirePayload: InsuranceWirePayload;
  quote: ReconstructedInsuranceQuote;
  trace: TraceStep[];
}

interface RecruitmentRunResult {
  runStatus: EmbeddedRunStatus;
  httpStatus: number | 'LOCAL_CACHED';
  rawBytes: number;
  minimizedBytes: number;
  byteReductionPct: number;
  sensitiveBlocked: number;
  wirePayload: RecruitmentWirePayload;
  fit: ReconstructedRecruitmentFit;
  trace: TraceStep[];
}

interface EcommerceRunResult {
  runStatus: EmbeddedRunStatus;
  httpStatus: number | 'LOCAL_CACHED';
  bandId: string;
  rawBytes: number;
  minimizedBytes: number;
  byteReductionPct: number;
  sensitiveBlocked: number;
  flaggedPatterns: string[];
  wirePayload: { categoryAffinity: string; priceTierBand: string };
  rankedItems: RankedRecommendation[];
  trace: Array<{ id: string; label: string; outcome: string; detail: string }>;
}

interface EmbeddedRunResult {
  runStatus: EmbeddedRunStatus;
  willTransmit: boolean;
  httpStatus: number | 'LOCAL_CACHED';
  cohortSource: string;
  cohortId: string;
  rawBytes: number;
  minimizedBytes: number;
  byteReductionPct: number;
  sensitiveBlocked: number;
  guardrailsApplied: string[];
  wirePayload: {
    ageBand: string;
    incomeBand: string;
    cityTier: string;
    dtiBucket: string;
    tenureBand: string;
  };
  offer: ReturnType<typeof reconstructOfferLocally>;
  trace: Array<{ id: string; label: string; outcome: string; detail: string }>;
}

const USE_CASES = [
  {
    id: '01',
    domain: 'Banking & FinTech',
    feature: 'Loan eligibility & affordability checks',
    status: 'Working Reference Demo' as const,
    staysLocal: 'Name, PAN, Aadhaar-like ID, card no., exact income, exact EMIs, DTI math',
    serverReceives: '5 generalized bands (ageBand, incomeBand, cityTier, dtiBucket, tenureBand)',
    reconstructed: 'Personalized max loan, exact monthly EMI, and estimated APR in browser',
  },
  {
    id: '02',
    domain: 'E-Commerce',
    feature: 'Privacy-preserving product personalization',
    status: 'Working Reference Demo' as const,
    staysLocal: 'Full browsing history, search queries, cart contents, saved addresses, exact budget',
    serverReceives: '2 generalized bands (categoryAffinity, priceTierBand)',
    reconstructed: 'Ranked recommendations merged with local wishlist & exact budget in browser',
  },
  {
    id: '03',
    domain: 'Insurance',
    feature: 'Preliminary risk & quote estimation',
    status: 'Working Reference Demo' as const,
    staysLocal: 'Exact medical/lifestyle answers, national ID, exact vehicle VIN/history, desired cover',
    serverReceives: '3 generalized bands (riskTierBand, ageBand, regionTier)',
    reconstructed: 'Tailored annual/monthly premium & deductible breakdown on device',
  },
  {
    id: '04',
    domain: 'HR & Recruitment',
    feature: 'Local document checks & qualification screening',
    status: 'Working Reference Demo' as const,
    staysLocal: 'Raw resume summary, government ID, address, exact compensation history',
    serverReceives: '3 boolean eligibilityFlags + experienceBand',
    reconstructed: 'Role-fit score, local compensation alignment, and next-step status',
  },
];

const CONCEPTUAL_SDK_SNIPPET = `// Proposed SDK Interface — Current demo runs directly via src/engine/
import { DataShadowProvider, useMinimizedSubmit } from '@datashadow/react'; // proposed

export function AcmeLoanWidget() {
  const { runProtected, status, localResult } = useMinimizedSubmit({
    endpoint: '/api/process',
    policy: 'balanced', // 'balanced' | 'max_privacy'
    reconstruct: (cohort, rawProfile) => reconstructOfferLocally(rawProfile, cohort),
  });

  return <AcmeProfileForm onSubmit={runProtected} offer={localResult} gateStatus={status} />;
}`;

export function IntegrationStudio({
  postEndpoint,
  cachedCohort,
  networkState,
  privacyMode,
  onChangePrivacyMode,
  onChangeNetworkState,
  onOpenLiveDemo,
  onOpenArchitecture,
}: IntegrationStudioProps) {
  const [scenario, setScenario] = useState<EmbeddedScenario>('loan');
  const [presetIdx, setPresetIdx] = useState<0 | 2>(0);
  const [embeddedProfile, setEmbeddedProfile] = useState<ApplicantProfile>(DEMO_PRESETS[0].profile);
  const [ecomPresetIdx, setEcomPresetIdx] = useState<0 | 1>(0);
  const [ecomProfile, setEcomProfile] = useState<EcommerceLocalProfile>(ECOMMERCE_PRESETS[0].profile);
  const [insPresetIdx, setInsPresetIdx] = useState<0 | 1>(0);
  const [insProfile, setInsProfile] = useState<InsuranceLocalProfile>(INSURANCE_PRESETS[0].profile);
  const [hrPresetIdx, setHrPresetIdx] = useState<0 | 1>(0);
  const [hrProfile, setHrProfile] = useState<RecruitmentLocalProfile>(RECRUITMENT_PRESETS[0].profile);
  const [isRunning, setIsRunning] = useState(false);
  const [traceOpen, setTraceOpen] = useState(false);
  const [runResult, setRunResult] = useState<EmbeddedRunResult | null>(null);
  const [ecomResult, setEcomResult] = useState<EcommerceRunResult | null>(null);
  const [insResult, setInsResult] = useState<InsuranceRunResult | null>(null);
  const [hrResult, setHrResult] = useState<RecruitmentRunResult | null>(null);

  function selectPreset(idx: 0 | 2) {
    setPresetIdx(idx);
    setEmbeddedProfile(DEMO_PRESETS[idx].profile);
    setRunResult(null);
  }

  function selectEcomPreset(idx: 0 | 1) {
    setEcomPresetIdx(idx);
    setEcomProfile(ECOMMERCE_PRESETS[idx].profile);
    setEcomResult(null);
  }

  function selectInsPreset(idx: 0 | 1) {
    setInsPresetIdx(idx);
    setInsProfile(INSURANCE_PRESETS[idx].profile);
    setInsResult(null);
  }

  function selectHrPreset(idx: 0 | 1) {
    setHrPresetIdx(idx);
    setHrProfile(RECRUITMENT_PRESETS[idx].profile);
    setHrResult(null);
  }

  async function handleRunInsurance() {
    setIsRunning(true);
    try {
      const willTransmit = privacyMode === 'balanced' && networkState === 'online';
      const classified = classifyInsuranceProfile(insProfile);
      const policies = evaluateExecutionPolicies(privacyMode, networkState);
      const minResult = minimizeInsuranceProfile(insProfile, willTransmit);

      let benchmark: InsuranceBenchmarkResponse = FALLBACK_INSURANCE_BENCHMARK;
      let httpStatus: number | 'LOCAL_CACHED' = 'LOCAL_CACHED';
      let runStatus: EmbeddedRunStatus = 'LOCAL_CACHED';

      if (willTransmit) {
        try {
          const res = await postEndpoint('/api/insurance', minResult.wirePayload);
          httpStatus = res.status;
          if (res.ok) {
            benchmark = (await res.json()) as InsuranceBenchmarkResponse;
            runStatus = 'COMPLETED';
          } else {
            runStatus = 'FAILED';
          }
        } catch {
          httpStatus = 'LOCAL_CACHED';
          runStatus = 'LOCAL_CACHED';
        }
      }

      const quote = reconstructInsuranceQuoteLocally(insProfile, benchmark);
      const cohortPolicy = policies.find((p) => p.operation === 'cohort_benchmarking');
      const gateOutcome =
        runStatus === 'FAILED' ? 'BLOCKED' : runStatus === 'COMPLETED' ? 'REMOTE' : 'SKIPPED';
      const benchOutcome =
        runStatus === 'FAILED'
          ? 'SKIPPED'
          : runStatus === 'COMPLETED'
          ? 'REMOTE'
          : cohortPolicy?.queuedForSync
          ? 'QUEUED'
          : 'LOCAL_CACHED';

      setInsResult({
        runStatus,
        httpStatus,
        rawBytes: minResult.rawBytes,
        minimizedBytes: minResult.minimizedBytes,
        byteReductionPct: minResult.byteReductionPct,
        sensitiveBlocked: classified.sensitiveCount,
        wirePayload: minResult.wirePayload,
        quote,
        trace: [
          {
            id: '01',
            label: 'SCAN',
            outcome: 'LOCAL',
            detail: `${classified.totalFields} fields scanned (${classified.sensitiveCount} medical/ID/VIN fields locked locally)`,
          },
          {
            id: '02',
            label: 'PLACE',
            outcome: 'LOCAL',
            detail: `Policy: ${privacyMode} · ${networkState} -> ${cohortPolicy?.execution ?? 'LOCAL_CACHED'}`,
          },
          {
            id: '03',
            label: 'MINIMIZE',
            outcome: 'LOCAL',
            detail: `${minResult.byteReductionPct}% fewer bytes (${minResult.rawBytes}B -> ${minResult.minimizedBytes}B) into 3 bands`,
          },
          {
            id: '04',
            label: 'GATE',
            outcome: gateOutcome,
            detail:
              runStatus === 'COMPLETED'
                ? `POST /api/insurance -> HTTP ${httpStatus} (allowlist + PII scan passed)`
                : runStatus === 'FAILED'
                ? `POST /api/insurance -> HTTP ${httpStatus} (gate rejected)`
                : 'Skipped — local-only execution (0B sent)',
          },
          {
            id: '05',
            label: 'COHORT',
            outcome: benchOutcome,
            detail: `Base rate ₹${benchmark.baseRatePerLakh}/L (${benchmark.bandId})`,
          },
          {
            id: '06',
            label: 'REBUILD',
            outcome: runStatus === 'FAILED' ? 'SKIPPED' : 'LOCAL',
            detail: `Estimated ₹${quote.estimatedAnnualPremiumInr.toLocaleString('en-IN')}/yr locally`,
          },
        ],
      });
    } finally {
      setIsRunning(false);
    }
  }

  async function handleRunRecruitment() {
    setIsRunning(true);
    try {
      const willTransmit = privacyMode === 'balanced' && networkState === 'online';
      const classified = classifyRecruitmentProfile(hrProfile);
      const policies = evaluateExecutionPolicies(privacyMode, networkState);
      const minResult = minimizeRecruitmentProfile(hrProfile, willTransmit);

      let benchmark: RecruitmentBenchmarkResponse = FALLBACK_RECRUITMENT_BENCHMARK;
      let httpStatus: number | 'LOCAL_CACHED' = 'LOCAL_CACHED';
      let runStatus: EmbeddedRunStatus = 'LOCAL_CACHED';

      if (willTransmit) {
        try {
          const res = await postEndpoint('/api/recruitment', minResult.wirePayload);
          httpStatus = res.status;
          if (res.ok) {
            benchmark = (await res.json()) as RecruitmentBenchmarkResponse;
            runStatus = 'COMPLETED';
          } else {
            runStatus = 'FAILED';
          }
        } catch {
          httpStatus = 'LOCAL_CACHED';
          runStatus = 'LOCAL_CACHED';
        }
      }

      const fit = reconstructRecruitmentFitLocally(hrProfile, benchmark);
      const cohortPolicy = policies.find((p) => p.operation === 'cohort_benchmarking');
      const gateOutcome =
        runStatus === 'FAILED' ? 'BLOCKED' : runStatus === 'COMPLETED' ? 'REMOTE' : 'SKIPPED';
      const benchOutcome =
        runStatus === 'FAILED'
          ? 'SKIPPED'
          : runStatus === 'COMPLETED'
          ? 'REMOTE'
          : cohortPolicy?.queuedForSync
          ? 'QUEUED'
          : 'LOCAL_CACHED';

      setHrResult({
        runStatus,
        httpStatus,
        rawBytes: minResult.rawBytes,
        minimizedBytes: minResult.minimizedBytes,
        byteReductionPct: minResult.byteReductionPct,
        sensitiveBlocked: classified.sensitiveCount,
        wirePayload: minResult.wirePayload,
        fit,
        trace: [
          {
            id: '01',
            label: 'SCAN',
            outcome: 'LOCAL',
            detail: `${classified.totalFields} fields scanned (${classified.sensitiveCount} resume/ID/comp fields locked locally)`,
          },
          {
            id: '02',
            label: 'PLACE',
            outcome: 'LOCAL',
            detail: `Policy: ${privacyMode} · ${networkState} -> ${cohortPolicy?.execution ?? 'LOCAL_CACHED'}`,
          },
          {
            id: '03',
            label: 'MINIMIZE',
            outcome: 'LOCAL',
            detail: `${minResult.byteReductionPct}% fewer bytes (${minResult.rawBytes}B -> ${minResult.minimizedBytes}B) into flags + band`,
          },
          {
            id: '04',
            label: 'GATE',
            outcome: gateOutcome,
            detail:
              runStatus === 'COMPLETED'
                ? `POST /api/recruitment -> HTTP ${httpStatus} (nested allowlist + PII scan passed)`
                : runStatus === 'FAILED'
                ? `POST /api/recruitment -> HTTP ${httpStatus} (gate rejected)`
                : 'Skipped — local-only execution (0B sent)',
          },
          {
            id: '05',
            label: 'COHORT',
            outcome: benchOutcome,
            detail: `Role band ${benchmark.bandId} (${Math.round(benchmark.cohortShortlistRate * 100)}% shortlist benchmark)`,
          },
          {
            id: '06',
            label: 'REBUILD',
            outcome: runStatus === 'FAILED' ? 'SKIPPED' : 'LOCAL',
            detail: `Role-fit ${fit.roleFitScore}/100 · ${fit.compensationAlignment}`,
          },
        ],
      });
    } finally {
      setIsRunning(false);
    }
  }

  async function handleRunEcommerce() {
    setIsRunning(true);
    try {
      const willTransmit = privacyMode === 'balanced' && networkState === 'online';
      const classified = classifyEcommerceProfile(ecomProfile);
      const policies = evaluateExecutionPolicies(privacyMode, networkState);
      const minResult = minimizeEcommerceProfile(ecomProfile, willTransmit);

      let response: RecommendResponse = {
        bandId: `${minResult.wirePayload.categoryAffinity}:${minResult.wirePayload.priceTierBand}`,
        items: FALLBACK_CATALOG_ITEMS.filter(
          (i) => i.category === minResult.wirePayload.categoryAffinity
        ),
        source: 'LOCAL_CACHE',
      };
      let httpStatus: number | 'LOCAL_CACHED' = 'LOCAL_CACHED';
      let runStatus: EmbeddedRunStatus = 'LOCAL_CACHED';

      if (willTransmit) {
        try {
          const res = await postEndpoint('/api/recommend', minResult.wirePayload);
          httpStatus = res.status;
          if (res.ok) {
            response = (await res.json()) as RecommendResponse;
            runStatus = 'COMPLETED';
          } else {
            runStatus = 'FAILED';
          }
        } catch {
          httpStatus = 'LOCAL_CACHED';
          runStatus = 'LOCAL_CACHED';
        }
      }

      const rankedItems = reconstructRecommendationsLocally(ecomProfile, response);
      const cohortPolicy = policies.find((p) => p.operation === 'cohort_benchmarking');
      const gateOutcome =
        runStatus === 'FAILED' ? 'BLOCKED' : runStatus === 'COMPLETED' ? 'REMOTE' : 'SKIPPED';
      const catalogOutcome =
        runStatus === 'FAILED'
          ? 'SKIPPED'
          : runStatus === 'COMPLETED'
          ? 'REMOTE'
          : cohortPolicy?.queuedForSync
          ? 'QUEUED'
          : 'LOCAL_CACHED';

      setEcomResult({
        runStatus,
        httpStatus,
        bandId: response.bandId,
        rawBytes: minResult.rawBytes,
        minimizedBytes: minResult.minimizedBytes,
        byteReductionPct: minResult.byteReductionPct,
        sensitiveBlocked: classified.sensitiveCount,
        flaggedPatterns: classified.flaggedPatterns,
        wirePayload: minResult.wirePayload,
        rankedItems,
        trace: [
          {
            id: '01',
            label: 'SCAN',
            outcome: 'LOCAL',
            detail:
              classified.flaggedPatterns.length > 0
                ? `${classified.totalFields} local fields scanned (${classified.flaggedPatterns[0]} caught in search/address)`
                : `${classified.totalFields} local fields (searches, cart, wishlist, budget, address) locked locally`,
          },
          {
            id: '02',
            label: 'PLACE',
            outcome: 'LOCAL',
            detail: `Policy: ${privacyMode} · ${networkState} -> catalog ${cohortPolicy?.execution ?? 'LOCAL_CACHED'}`,
          },
          {
            id: '03',
            label: 'MINIMIZE',
            outcome: 'LOCAL',
            detail: `${minResult.byteReductionPct}% fewer bytes (${minResult.rawBytes}B -> ${minResult.minimizedBytes}B) into 2 bands`,
          },
          {
            id: '04',
            label: 'GATE',
            outcome: gateOutcome,
            detail:
              runStatus === 'COMPLETED'
                ? `POST /api/recommend -> HTTP ${httpStatus} (allowlist + PII scan passed)`
                : runStatus === 'FAILED'
                ? `POST /api/recommend -> HTTP ${httpStatus} (gate rejected or failed)`
                : 'Skipped — local-only execution (0B sent)',
          },
          {
            id: '05',
            label: 'CATALOG',
            outcome: catalogOutcome,
            detail:
              runStatus === 'FAILED'
                ? 'Skipped remote catalog'
                : `Returned ${response.items.length} generalized items for ${response.bandId}`,
          },
          {
            id: '06',
            label: 'REBUILD',
            outcome: runStatus === 'FAILED' ? 'SKIPPED' : 'LOCAL',
            detail:
              runStatus === 'FAILED'
                ? 'Skipped until gate succeeds'
                : `Filtered & ranked ${rankedItems.length} items locally against ₹${ecomProfile.maxBudgetInr.toLocaleString('en-IN')} budget`,
          },
        ],
      });
    } finally {
      setIsRunning(false);
    }
  }

  async function handleRunEmbedded() {
    setIsRunning(true);
    try {
      const willTransmit = privacyMode === 'balanced' && networkState === 'online';
      const classifications = classifyProfile(embeddedProfile);
      const policies = evaluateExecutionPolicies(privacyMode, networkState);
      const { payload: minimized } = minimizeProfile(embeddedProfile);
      const metrics = computeMinimizationMetrics(
        embeddedProfile,
        minimized,
        classifications,
        willTransmit
      );

      const wirePayload = {
        ageBand: minimized.ageBand,
        incomeBand: minimized.incomeBand,
        cityTier: minimized.cityTier,
        dtiBucket: minimized.dtiBucket,
        tenureBand: minimized.tenureBand,
      };

      let cohort: CohortBenchmarkResponse = cachedCohort;
      let httpStatus: number | 'LOCAL_CACHED' = 'LOCAL_CACHED';
      let runStatus: EmbeddedRunStatus = 'LOCAL_CACHED';

      if (willTransmit) {
        try {
          const res = await postEndpoint('/api/process', wirePayload);
          httpStatus = res.status;
          if (res.ok) {
            cohort = (await res.json()) as CohortBenchmarkResponse;
            runStatus = 'COMPLETED';
          } else {
            runStatus = 'FAILED';
          }
        } catch {
          httpStatus = 'LOCAL_CACHED';
          runStatus = 'LOCAL_CACHED';
        }
      }

      const offer = reconstructOfferLocally(embeddedProfile, cohort);
      const sensitiveBlocked = classifications.filter((c) => c.sensitivity === 'HIGH').length;
      const cohortPolicy = policies.find((p) => p.operation === 'cohort_benchmarking');
      const gateOutcome =
        runStatus === 'FAILED' ? 'BLOCKED' : runStatus === 'COMPLETED' ? 'REMOTE' : 'SKIPPED';
      const cohortOutcome =
        runStatus === 'FAILED'
          ? 'SKIPPED'
          : runStatus === 'COMPLETED'
          ? 'REMOTE'
          : cohortPolicy?.queuedForSync
          ? 'QUEUED'
          : 'LOCAL_CACHED';

      setRunResult({
        runStatus,
        willTransmit,
        httpStatus,
        cohortSource: runStatus === 'COMPLETED' ? cohort.source : 'LOCAL_CACHE',
        cohortId: cohort.cohortId,
        rawBytes: metrics.rawBytes,
        minimizedBytes: metrics.minimizedBytes,
        byteReductionPct: metrics.byteReductionPct,
        sensitiveBlocked,
        guardrailsApplied: minimized.guardrailsApplied,
        wirePayload,
        offer,
        trace: [
          {
            id: '01',
            label: 'SCAN',
            outcome: 'LOCAL',
            detail: `${classifications.length} fields classified (${sensitiveBlocked} high-sensitivity locked locally)`,
          },
          {
            id: '02',
            label: 'PLACE',
            outcome: 'LOCAL',
            detail: `Policy: ${privacyMode} · ${networkState} -> cohort ${cohortPolicy?.execution ?? 'LOCAL_CACHED'}`,
          },
          {
            id: '03',
            label: 'MINIMIZE',
            outcome: 'LOCAL',
            detail:
              minimized.guardrailsApplied.length > 0
                ? `${metrics.byteReductionPct}% fewer bytes · ${minimized.guardrailsApplied[0]}`
                : `${metrics.byteReductionPct}% fewer bytes (${metrics.rawBytes}B -> ${metrics.minimizedBytes}B)`,
          },
          {
            id: '04',
            label: 'GATE',
            outcome: gateOutcome,
            detail:
              runStatus === 'COMPLETED'
                ? `POST /api/process -> HTTP ${httpStatus} (allowlist + PII scan passed)`
                : runStatus === 'FAILED'
                ? `POST /api/process -> HTTP ${httpStatus} (gate rejected or failed)`
                : 'Skipped — local-only execution (0B sent)',
          },
          {
            id: '05',
            label: 'COHORT',
            outcome: cohortOutcome,
            detail:
              runStatus === 'FAILED'
                ? 'Skipped remote cohort; local fallback baseline available'
                : `Cohort ${cohort.cohortId} (${cohort.baseAprMin}%–${cohort.baseAprMax}% APR)`,
          },
          {
            id: '06',
            label: 'REBUILD',
            outcome: runStatus === 'FAILED' ? 'SKIPPED' : 'LOCAL',
            detail:
              runStatus === 'FAILED'
                ? 'Skipped until gate succeeds'
                : `Joined locally -> ₹${offer.personalizedMaxLoan.toLocaleString('en-IN')} at ~${offer.estimatedApr}% APR`,
          },
        ],
      });
    } finally {
      setIsRunning(false);
    }
  }

  return (
    <div className="space-y-0">
      {/* Studio Hero */}
      <section className="bg-peach/65 border-b border-hairline">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 sm:py-9 space-y-4">
          <div className="max-w-4xl space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
              Integration Studio · Privacy Computation Layer
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-ink leading-[1.15]">
              Embed DataShadow in existing web apps.
            </h2>
            <p className="text-sm sm:text-base text-muted leading-relaxed">
              DataShadow is not a standalone loan calculator. It is a browser-first computation layer
              that lets existing applications process sensitive profile fields locally and transmit
              only the minimum broad ranges their backend needs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenLiveDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-card text-xs font-medium bg-ink text-surface hover:bg-ink/90 transition"
            >
              Open Full Live Demo
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenArchitecture}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-card text-xs font-medium border border-hairline bg-surface hover:bg-paper text-ink transition"
            >
              View Architecture &amp; Threat Model
            </button>
          </div>
        </div>
      </section>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-7 space-y-10">
        {/* 1. Interactive Integration Playground */}
        <section id="integration-playground" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-clay">
                Interactive Integration Playground · Live Engine
              </p>
              <h3 className="font-serif text-2xl font-medium text-ink">
                See DataShadow inside an existing company&apos;s profile flow
              </h3>
              <p className="text-xs text-muted mt-0.5">
                {scenario === 'loan' ? (
                  <>
                    Mock host app (&ldquo;Acme Finance&rdquo;) wired directly to DataShadow&apos;s
                    real classifier, minimizer, and{' '}
                    <code className="font-mono">/api/process</code> gate.
                  </>
                ) : scenario === 'ecommerce' ? (
                  <>
                    Mock host app (&ldquo;NovaMart&rdquo;) wired directly to DataShadow&apos;s
                    e-commerce minimizer, <code className="font-mono">/api/recommend</code> gate,
                    and local budget re-ranker.
                  </>
                ) : scenario === 'insurance' ? (
                  <>
                    Mock host app (&ldquo;ShieldSure&rdquo;) wired directly to DataShadow&apos;s
                    insurance minimizer, <code className="font-mono">/api/insurance</code> gate,
                    and local premium calculator.
                  </>
                ) : (
                  <>
                    Mock host app (&ldquo;TalentVault&rdquo;) wired directly to DataShadow&apos;s
                    recruitment minimizer, <code className="font-mono">/api/recruitment</code>{' '}
                    gate, and local role-fit scorer.
                  </>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex flex-wrap rounded-card border border-hairline bg-paper p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setScenario('loan');
                    setTraceOpen(false);
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition ${
                    scenario === 'loan'
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  01 · Acme Finance
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScenario('ecommerce');
                    setTraceOpen(false);
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition ${
                    scenario === 'ecommerce'
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  02 · NovaMart
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScenario('insurance');
                    setTraceOpen(false);
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition ${
                    scenario === 'insurance'
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  03 · ShieldSure
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScenario('recruitment');
                    setTraceOpen(false);
                  }}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition ${
                    scenario === 'recruitment'
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  04 · TalentVault
                </button>
              </div>
              {scenario === 'loan' ? (
                <>
                  <button
                    type="button"
                    onClick={() => selectPreset(0)}
                    className={`px-2.5 py-1.5 rounded-card text-xs font-medium border transition ${
                      presetIdx === 0
                        ? 'border-ink bg-ink text-surface'
                        : 'border-hairline bg-surface text-ink hover:bg-paper'
                    }`}
                  >
                    Standard Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPreset(2)}
                    className={`px-2.5 py-1.5 rounded-card text-xs font-medium border transition ${
                      presetIdx === 2
                        ? 'border-ink bg-ink text-surface'
                        : 'border-hairline bg-surface text-ink hover:bg-paper'
                    }`}
                  >
                    Rare Outlier (Widening)
                  </button>
                </>
              ) : scenario === 'ecommerce' ? (
                <>
                  <button
                    type="button"
                    onClick={() => selectEcomPreset(0)}
                    className={`px-2.5 py-1.5 rounded-card text-xs font-medium border transition ${
                      ecomPresetIdx === 0
                        ? 'border-ink bg-ink text-surface'
                        : 'border-hairline bg-surface text-ink hover:bg-paper'
                    }`}
                  >
                    Desk &amp; Audio
                  </button>
                  <button
                    type="button"
                    onClick={() => selectEcomPreset(1)}
                    className={`px-2.5 py-1.5 rounded-card text-xs font-medium border transition ${
                      ecomPresetIdx === 1
                        ? 'border-ink bg-ink text-surface'
                        : 'border-hairline bg-surface text-ink hover:bg-paper'
                    }`}
                  >
                    Home Fitness
                  </button>
                </>
              ) : scenario === 'insurance' ? (
                <>
                  <button
                    type="button"
                    onClick={() => selectInsPreset(0)}
                    className={`px-2.5 py-1.5 rounded-card text-xs font-medium border transition ${
                      insPresetIdx === 0
                        ? 'border-ink bg-ink text-surface'
                        : 'border-hairline bg-surface text-ink hover:bg-paper'
                    }`}
                  >
                    Low-Risk Commuter
                  </button>
                  <button
                    type="button"
                    onClick={() => selectInsPreset(1)}
                    className={`px-2.5 py-1.5 rounded-card text-xs font-medium border transition ${
                      insPresetIdx === 1
                        ? 'border-ink bg-ink text-surface'
                        : 'border-hairline bg-surface text-ink hover:bg-paper'
                    }`}
                  >
                    Family + Pre-Existing
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => selectHrPreset(0)}
                    className={`px-2.5 py-1.5 rounded-card text-xs font-medium border transition ${
                      hrPresetIdx === 0
                        ? 'border-ink bg-ink text-surface'
                        : 'border-hairline bg-surface text-ink hover:bg-paper'
                    }`}
                  >
                    Mid-Senior Engineer
                  </button>
                  <button
                    type="button"
                    onClick={() => selectHrPreset(1)}
                    className={`px-2.5 py-1.5 rounded-card text-xs font-medium border transition ${
                      hrPresetIdx === 1
                        ? 'border-ink bg-ink text-surface'
                        : 'border-hairline bg-surface text-ink hover:bg-paper'
                    }`}
                  >
                    Early-Career
                  </button>
                </>
              )}
              <div className="inline-flex rounded-card border border-hairline bg-paper p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onChangePrivacyMode('balanced');
                    onChangeNetworkState('online');
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition ${
                    privacyMode === 'balanced' && networkState === 'online'
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  Balanced
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangePrivacyMode('max_privacy');
                    onChangeNetworkState('online');
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition ${
                    privacyMode === 'max_privacy'
                      ? 'bg-surface text-forest shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  Max Privacy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangePrivacyMode('balanced');
                    onChangeNetworkState('offline');
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition ${
                    networkState === 'offline'
                      ? 'bg-surface text-ink shadow-sm'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  Offline
                </button>
              </div>
            </div>
          </div>

          {scenario === 'ecommerce' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left: NovaMart Host Shell */}
              <div className="lg:col-span-6 bg-surface border border-hairline rounded-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded bg-paper border border-hairline flex items-center justify-center">
                      <ShoppingBag className="w-4 h-4 text-ink" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-ink">
                        NovaMart · Personalized Storefront
                      </div>
                      <div className="font-mono text-[10px] text-muted">
                        Host E-Commerce Shell · Synthetic Demo Data
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-forest/30 bg-forest/5 text-forest inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    DataShadow Active
                  </span>
                </div>

                <label className="block text-xs">
                  <span className="font-mono text-[10px] uppercase text-muted">
                    Recent Searches (Local Only — comma-separated)
                  </span>
                  <input
                    type="text"
                    value={ecomProfile.recentSearches.join(', ')}
                    onChange={(e) =>
                      setEcomProfile((p) => ({
                        ...p,
                        recentSearches: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      }))
                    }
                    className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs">
                    <span className="font-mono text-[10px] uppercase text-muted">
                      Exact Max Budget (₹ · Local Only)
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={ecomProfile.maxBudgetInr}
                      onChange={(e) =>
                        setEcomProfile((p) => ({
                          ...p,
                          maxBudgetInr: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-mono text-[10px] uppercase text-muted">
                      Delivery Address (Local Only)
                    </span>
                    <input
                      type="text"
                      value={ecomProfile.deliveryPinOrAddress}
                      onChange={(e) =>
                        setEcomProfile((p) => ({
                          ...p,
                          deliveryPinOrAddress: e.target.value,
                        }))
                      }
                      className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                    />
                  </label>
                </div>

                <div className="p-2.5 rounded-card bg-paper border border-hairline text-xs space-y-1">
                  <div className="font-mono text-[10px] uppercase text-muted">
                    Local Cart &amp; Wishlist Tags (Never Transmitted)
                  </div>
                  <div className="text-ink">
                    Cart: {ecomProfile.cartItems.join(', ') || 'Empty'} · Wishlist:{' '}
                    {ecomProfile.wishlistTags.join(', ')}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="font-mono text-[11px] text-muted inline-flex items-center gap-1">
                    <Lock className="w-3 h-3 text-forest" />
                    Searches, cart &amp; address stay local
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRunEcommerce()}
                    disabled={isRunning}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-card text-xs font-medium bg-forest text-surface hover:bg-forest/90 disabled:opacity-60 transition"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {isRunning ? 'Running...' : 'Run Embedded Check'}
                  </button>
                </div>
              </div>

              {/* Right: NovaMart Privacy Boundary Outcome */}
              <div className="lg:col-span-6 bg-surface border border-hairline rounded-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                  <div className="text-sm font-semibold text-ink">Privacy Boundary Outcome</div>
                  {isRunning ? (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-clay/30 bg-clay/5 text-clay">
                      PROCESSING...
                    </span>
                  ) : ecomResult ? (
                    <span
                      className={`font-mono text-[10px] px-2 py-0.5 rounded border inline-flex items-center gap-1 ${
                        ecomResult.runStatus === 'FAILED'
                          ? 'border-crimson/40 bg-crimson/5 text-crimson'
                          : 'border-forest/30 bg-forest/5 text-forest'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {ecomResult.runStatus === 'LOCAL_CACHED'
                        ? 'LOCAL_CACHED · 0B sent'
                        : ecomResult.runStatus === 'FAILED'
                        ? `HTTP ${ecomResult.httpStatus} · Request rejected`
                        : `HTTP ${ecomResult.httpStatus} · 0 raw PII`}
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-hairline bg-paper text-muted">
                      Ready to execute
                    </span>
                  )}
                </div>

                {ecomResult ? (
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3 rounded-card border border-forest/25 bg-forest/[0.03] space-y-1">
                        <div className="font-mono text-[10px] uppercase text-forest">
                          NovaMart Browser UI (Local Rank)
                        </div>
                        <div className="font-serif text-xl font-medium text-ink">
                          {ecomResult.rankedItems.filter((i) => i.withinBudget).length} in-budget
                          picks
                        </div>
                        <div className="text-xs text-muted">
                          Re-ranked locally using ₹
                          {ecomProfile.maxBudgetInr.toLocaleString('en-IN')} budget &amp; wishlist
                        </div>
                      </div>

                      <div className="p-3 rounded-card border border-clay/30 bg-clay/[0.03] space-y-1">
                        <div className="font-mono text-[10px] uppercase text-clay">
                          NovaMart Backend Received
                        </div>
                        <div className="font-serif text-xl font-medium text-ink">
                          {ecomResult.runStatus === 'COMPLETED'
                            ? `2 bands (${ecomResult.minimizedBytes}B)`
                            : ecomResult.runStatus === 'FAILED'
                            ? `Rejected (HTTP ${ecomResult.httpStatus})`
                            : 'Nothing sent (0B)'}
                        </div>
                        <div className="text-xs text-muted">
                          {ecomResult.runStatus === 'COMPLETED'
                            ? `${ecomResult.byteReductionPct}% fewer bytes · ${ecomResult.sensitiveBlocked} local fields blocked`
                            : `Served from local fallback · ${ecomResult.sensitiveBlocked} fields kept local`}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="font-mono text-[10px] uppercase text-muted">
                        Locally Reconstructed Recommendations
                      </div>
                      {ecomResult.rankedItems.slice(0, 3).map((item) => (
                        <div
                          key={item.id}
                          className="p-2.5 rounded-card border border-hairline bg-paper flex items-start justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-medium text-ink">{item.title}</div>
                            <div className="text-muted text-[11px]">{item.matchReason}</div>
                          </div>
                          <span
                            className={`font-mono text-[11px] shrink-0 ${
                              item.withinBudget ? 'text-forest' : 'text-clay'
                            }`}
                          >
                            ₹{item.priceInr.toLocaleString('en-IN')}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-card border border-hairline bg-paper p-3">
                      <div className="font-mono text-[10px] uppercase text-muted mb-1.5">
                        {ecomResult.runStatus === 'COMPLETED'
                          ? 'Exact Payload Sent to /api/recommend'
                          : 'Prepared Minimized Payload (Not Transmitted)'}
                      </div>
                      <pre className="font-mono text-[11px] text-ink overflow-x-auto">
                        {JSON.stringify(ecomResult.wirePayload, null, 2)}
                      </pre>
                    </div>

                    <div className="border border-hairline rounded-card">
                      <button
                        type="button"
                        onClick={() => setTraceOpen((o) => !o)}
                        className="w-full px-3 py-2 flex items-center justify-between text-xs font-medium text-ink hover:bg-paper/70 transition"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {traceOpen ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          Expandable 6-Stage Execution Trace
                        </span>
                        <span className="font-mono text-[10px] text-muted">6 stages</span>
                      </button>
                      {traceOpen && (
                        <div className="divide-y divide-hairline border-t border-hairline text-xs">
                          {ecomResult.trace.map((step) => (
                            <div
                              key={step.id}
                              className="px-3 py-2 flex items-start justify-between gap-2"
                            >
                              <div>
                                <span className="font-mono text-[10px] text-muted mr-1.5">
                                  {step.id} {step.label}
                                </span>
                                <span className="text-ink">{step.detail}</span>
                              </div>
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-paper border border-hairline text-muted shrink-0">
                                {step.outcome}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="py-10 text-center space-y-2">
                    <p className="text-sm text-ink font-medium">
                      Click &ldquo;Run Embedded Check&rdquo; to execute the e-commerce boundary.
                    </p>
                    <p className="text-xs text-muted max-w-md mx-auto">
                      You&apos;ll see NovaMart rank products locally within your exact budget while
                      its backend receives only 2 broad bands.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : scenario === 'insurance' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left: ShieldSure Host Shell */}
              <div className="lg:col-span-6 bg-surface border border-hairline rounded-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded bg-paper border border-hairline flex items-center justify-center">
                      <Shield className="w-4 h-4 text-ink" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-ink">
                        ShieldSure · Instant Quote Estimator
                      </div>
                      <div className="font-mono text-[10px] text-muted">
                        Host Insurance Shell · Synthetic Demo Data
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-forest/30 bg-forest/5 text-forest inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    DataShadow Active
                  </span>
                </div>

                <label className="block text-xs">
                  <span className="font-mono text-[10px] uppercase text-muted">
                    Medical &amp; Lifestyle Answers (Local Only)
                  </span>
                  <input
                    type="text"
                    value={insProfile.medicalLifestyleAnswers}
                    onChange={(e) =>
                      setInsProfile((p) => ({ ...p, medicalLifestyleAnswers: e.target.value }))
                    }
                    className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block text-xs">
                    <span className="font-mono text-[10px] uppercase text-muted">
                      Desired Cover (₹)
                    </span>
                    <input
                      type="number"
                      min={100000}
                      value={insProfile.desiredCoverageInr}
                      onChange={(e) =>
                        setInsProfile((p) => ({
                          ...p,
                          desiredCoverageInr: Math.max(100000, Number(e.target.value) || 100000),
                        }))
                      }
                      className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-mono text-[10px] uppercase text-muted">Exact Age</span>
                    <input
                      type="number"
                      min={18}
                      max={90}
                      value={insProfile.exactAge}
                      onChange={(e) =>
                        setInsProfile((p) => ({
                          ...p,
                          exactAge: Math.max(18, Number(e.target.value) || 18),
                        }))
                      }
                      className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-mono text-[10px] uppercase text-muted">Region Tier</span>
                    <select
                      value={insProfile.regionTier}
                      onChange={(e) =>
                        setInsProfile((p) => ({
                          ...p,
                          regionTier: e.target.value as InsuranceLocalProfile['regionTier'],
                        }))
                      }
                      className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                    >
                      <option value="Tier-1">Tier-1</option>
                      <option value="Tier-2">Tier-2</option>
                      <option value="Tier-3">Tier-3</option>
                    </select>
                  </label>
                </div>

                <div className="p-2.5 rounded-card bg-paper border border-hairline text-xs space-y-1">
                  <div className="font-mono text-[10px] uppercase text-muted">
                    National ID &amp; Vehicle History (Never Transmitted)
                  </div>
                  <div className="font-mono text-[11px] text-ink">
                    ID: {insProfile.nationalId} · {insProfile.vehicleVinOrHistory}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="font-mono text-[11px] text-muted inline-flex items-center gap-1">
                    <Lock className="w-3 h-3 text-forest" />
                    Medical, ID &amp; VIN stay local
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRunInsurance()}
                    disabled={isRunning}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-card text-xs font-medium bg-forest text-surface hover:bg-forest/90 disabled:opacity-60 transition"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {isRunning ? 'Running...' : 'Run Embedded Check'}
                  </button>
                </div>
              </div>

              {/* Right: ShieldSure Outcome */}
              <div className="lg:col-span-6 bg-surface border border-hairline rounded-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                  <div className="text-sm font-semibold text-ink">Privacy Boundary Outcome</div>
                  {isRunning ? (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-clay/30 bg-clay/5 text-clay">
                      PROCESSING...
                    </span>
                  ) : insResult ? (
                    <span
                      className={`font-mono text-[10px] px-2 py-0.5 rounded border inline-flex items-center gap-1 ${
                        insResult.runStatus === 'FAILED'
                          ? 'border-crimson/40 bg-crimson/5 text-crimson'
                          : 'border-forest/30 bg-forest/5 text-forest'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {insResult.runStatus === 'LOCAL_CACHED'
                        ? 'LOCAL_CACHED · 0B sent'
                        : insResult.runStatus === 'FAILED'
                        ? `HTTP ${insResult.httpStatus} · Request rejected`
                        : `HTTP ${insResult.httpStatus} · 0 raw PII`}
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-hairline bg-paper text-muted">
                      Ready to execute
                    </span>
                  )}
                </div>

                {insResult ? (
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3 rounded-card border border-forest/25 bg-forest/[0.03] space-y-1">
                        <div className="font-mono text-[10px] uppercase text-forest">
                          ShieldSure Browser UI (Local Quote)
                        </div>
                        <div className="font-serif text-xl font-medium text-ink">
                          ₹{insResult.quote.estimatedAnnualPremiumInr.toLocaleString('en-IN')}/yr
                        </div>
                        <div className="text-xs text-muted">
                          ~₹{insResult.quote.estimatedMonthlyInr.toLocaleString('en-IN')}/mo ·
                          Deductible ₹
                          {insResult.quote.recommendedDeductibleInr.toLocaleString('en-IN')}
                        </div>
                      </div>

                      <div className="p-3 rounded-card border border-clay/30 bg-clay/[0.03] space-y-1">
                        <div className="font-mono text-[10px] uppercase text-clay">
                          ShieldSure Backend Received
                        </div>
                        <div className="font-serif text-xl font-medium text-ink">
                          {insResult.runStatus === 'COMPLETED'
                            ? `3 bands (${insResult.minimizedBytes}B)`
                            : insResult.runStatus === 'FAILED'
                            ? `Rejected (HTTP ${insResult.httpStatus})`
                            : 'Nothing sent (0B)'}
                        </div>
                        <div className="text-xs text-muted">
                          {insResult.runStatus === 'COMPLETED'
                            ? `${insResult.byteReductionPct}% fewer bytes · ${insResult.sensitiveBlocked} fields blocked`
                            : `Calculated locally · ${insResult.sensitiveBlocked} fields kept local`}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-card border border-hairline bg-paper p-3">
                      <div className="font-mono text-[10px] uppercase text-muted mb-1.5">
                        {insResult.runStatus === 'COMPLETED'
                          ? 'Exact Payload Sent to /api/insurance'
                          : 'Prepared Minimized Payload (Not Transmitted)'}
                      </div>
                      <pre className="font-mono text-[11px] text-ink overflow-x-auto">
                        {JSON.stringify(insResult.wirePayload, null, 2)}
                      </pre>
                    </div>

                    <div className="border border-hairline rounded-card">
                      <button
                        type="button"
                        onClick={() => setTraceOpen((o) => !o)}
                        className="w-full px-3 py-2 flex items-center justify-between text-xs font-medium text-ink hover:bg-paper/70 transition"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {traceOpen ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          Expandable 6-Stage Execution Trace
                        </span>
                        <span className="font-mono text-[10px] text-muted">6 stages</span>
                      </button>
                      {traceOpen && (
                        <div className="divide-y divide-hairline border-t border-hairline text-xs">
                          {insResult.trace.map((step) => (
                            <div
                              key={step.id}
                              className="px-3 py-2 flex items-start justify-between gap-2"
                            >
                              <div>
                                <span className="font-mono text-[10px] text-muted mr-1.5">
                                  {step.id} {step.label}
                                </span>
                                <span className="text-ink">{step.detail}</span>
                              </div>
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-paper border border-hairline text-muted shrink-0">
                                {step.outcome}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="py-10 text-center space-y-2">
                    <p className="text-sm text-ink font-medium">
                      Click &ldquo;Run Embedded Check&rdquo; to execute the insurance boundary.
                    </p>
                    <p className="text-xs text-muted max-w-md mx-auto">
                      Medical answers, national ID, and vehicle history stay in the browser while
                      only 3 generalized risk bands reach the server.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : scenario === 'recruitment' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left: TalentVault Host Shell */}
              <div className="lg:col-span-6 bg-surface border border-hairline rounded-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded bg-paper border border-hairline flex items-center justify-center">
                      <Briefcase className="w-4 h-4 text-ink" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-ink">
                        TalentVault · Candidate Pre-Screen
                      </div>
                      <div className="font-mono text-[10px] text-muted">
                        Host HR Shell · Synthetic Demo Data
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-forest/30 bg-forest/5 text-forest inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    DataShadow Active
                  </span>
                </div>

                <label className="block text-xs">
                  <span className="font-mono text-[10px] uppercase text-muted">
                    Resume Summary (Local Only)
                  </span>
                  <input
                    type="text"
                    value={hrProfile.resumeSummary}
                    onChange={(e) =>
                      setHrProfile((p) => ({ ...p, resumeSummary: e.target.value }))
                    }
                    className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block text-xs">
                    <span className="font-mono text-[10px] uppercase text-muted">
                      Years Experience
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={40}
                      value={hrProfile.yearsExperience}
                      onChange={(e) =>
                        setHrProfile((p) => ({
                          ...p,
                          yearsExperience: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-mono text-[10px] uppercase text-muted">
                      Current Comp (₹/yr)
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={hrProfile.currentCompensationInr}
                      onChange={(e) =>
                        setHrProfile((p) => ({
                          ...p,
                          currentCompensationInr: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-mono text-[10px] uppercase text-muted">
                      Notice (Days)
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={hrProfile.noticeDays}
                      onChange={(e) =>
                        setHrProfile((p) => ({
                          ...p,
                          noticeDays: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                    />
                  </label>
                </div>

                <div className="p-2.5 rounded-card bg-paper border border-hairline text-xs space-y-1">
                  <div className="font-mono text-[10px] uppercase text-muted">
                    Gov ID &amp; Home Address (Never Transmitted)
                  </div>
                  <div className="font-mono text-[11px] text-ink">
                    ID: {hrProfile.governmentId} · {hrProfile.homeAddress}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="font-mono text-[11px] text-muted inline-flex items-center gap-1">
                    <Lock className="w-3 h-3 text-forest" />
                    Resume, ID &amp; salary stay local
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRunRecruitment()}
                    disabled={isRunning}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-card text-xs font-medium bg-forest text-surface hover:bg-forest/90 disabled:opacity-60 transition"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {isRunning ? 'Running...' : 'Run Embedded Check'}
                  </button>
                </div>
              </div>

              {/* Right: TalentVault Outcome */}
              <div className="lg:col-span-6 bg-surface border border-hairline rounded-card p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                  <div className="text-sm font-semibold text-ink">Privacy Boundary Outcome</div>
                  {isRunning ? (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-clay/30 bg-clay/5 text-clay">
                      PROCESSING...
                    </span>
                  ) : hrResult ? (
                    <span
                      className={`font-mono text-[10px] px-2 py-0.5 rounded border inline-flex items-center gap-1 ${
                        hrResult.runStatus === 'FAILED'
                          ? 'border-crimson/40 bg-crimson/5 text-crimson'
                          : 'border-forest/30 bg-forest/5 text-forest'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      {hrResult.runStatus === 'LOCAL_CACHED'
                        ? 'LOCAL_CACHED · 0B sent'
                        : hrResult.runStatus === 'FAILED'
                        ? `HTTP ${hrResult.httpStatus} · Request rejected`
                        : `HTTP ${hrResult.httpStatus} · 0 raw PII`}
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-hairline bg-paper text-muted">
                      Ready to execute
                    </span>
                  )}
                </div>

                {hrResult ? (
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3 rounded-card border border-forest/25 bg-forest/[0.03] space-y-1">
                        <div className="font-mono text-[10px] uppercase text-forest">
                          TalentVault Browser UI (Local Fit)
                        </div>
                        <div className="font-serif text-xl font-medium text-ink">
                          {hrResult.fit.roleFitScore}/100 Role Fit
                        </div>
                        <div className="text-xs text-muted">{hrResult.fit.compensationAlignment}</div>
                      </div>

                      <div className="p-3 rounded-card border border-clay/30 bg-clay/[0.03] space-y-1">
                        <div className="font-mono text-[10px] uppercase text-clay">
                          TalentVault Backend Received
                        </div>
                        <div className="font-serif text-xl font-medium text-ink">
                          {hrResult.runStatus === 'COMPLETED'
                            ? `Flags + Band (${hrResult.minimizedBytes}B)`
                            : hrResult.runStatus === 'FAILED'
                            ? `Rejected (HTTP ${hrResult.httpStatus})`
                            : 'Nothing sent (0B)'}
                        </div>
                        <div className="text-xs text-muted">
                          {hrResult.runStatus === 'COMPLETED'
                            ? `${hrResult.byteReductionPct}% fewer bytes · ${hrResult.sensitiveBlocked} fields blocked`
                            : `Evaluated locally · ${hrResult.sensitiveBlocked} fields kept local`}
                        </div>
                      </div>
                    </div>

                    <div className="p-2.5 rounded-card border border-hairline bg-paper text-xs text-ink">
                      <span className="font-mono text-[10px] uppercase text-forest mr-1.5">
                        Next Step:
                      </span>
                      {hrResult.fit.nextStepStatus}
                    </div>

                    <div className="rounded-card border border-hairline bg-paper p-3">
                      <div className="font-mono text-[10px] uppercase text-muted mb-1.5">
                        {hrResult.runStatus === 'COMPLETED'
                          ? 'Exact Payload Sent to /api/recruitment'
                          : 'Prepared Minimized Payload (Not Transmitted)'}
                      </div>
                      <pre className="font-mono text-[11px] text-ink overflow-x-auto">
                        {JSON.stringify(hrResult.wirePayload, null, 2)}
                      </pre>
                    </div>

                    <div className="border border-hairline rounded-card">
                      <button
                        type="button"
                        onClick={() => setTraceOpen((o) => !o)}
                        className="w-full px-3 py-2 flex items-center justify-between text-xs font-medium text-ink hover:bg-paper/70 transition"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          {traceOpen ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          Expandable 6-Stage Execution Trace
                        </span>
                        <span className="font-mono text-[10px] text-muted">6 stages</span>
                      </button>
                      {traceOpen && (
                        <div className="divide-y divide-hairline border-t border-hairline text-xs">
                          {hrResult.trace.map((step) => (
                            <div
                              key={step.id}
                              className="px-3 py-2 flex items-start justify-between gap-2"
                            >
                              <div>
                                <span className="font-mono text-[10px] text-muted mr-1.5">
                                  {step.id} {step.label}
                                </span>
                                <span className="text-ink">{step.detail}</span>
                              </div>
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-paper border border-hairline text-muted shrink-0">
                                {step.outcome}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="py-10 text-center space-y-2">
                    <p className="text-sm text-ink font-medium">
                      Click &ldquo;Run Embedded Check&rdquo; to execute the HR boundary.
                    </p>
                    <p className="text-xs text-muted max-w-md mx-auto">
                      Resume summary, government ID, and exact compensation stay in the browser
                      while only 3 eligibility booleans + experience band reach the server.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left: Mock Host Product Shell */}
            <div className="lg:col-span-6 bg-surface border border-hairline rounded-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded bg-paper border border-hairline flex items-center justify-center">
                    <Building2 className="w-4 h-4 text-ink" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-ink">
                      Acme Finance · Complete Your Profile
                    </div>
                    <div className="font-mono text-[10px] text-muted">
                      Host Application Shell · Synthetic Demo Data
                    </div>
                  </div>
                </div>
                <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-forest/30 bg-forest/5 text-forest inline-flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  DataShadow Active
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 rounded-card bg-paper border border-hairline">
                  <div className="font-mono text-[10px] uppercase text-muted">Applicant (Local)</div>
                  <div className="font-medium text-ink mt-0.5">{embeddedProfile.fullName}</div>
                  <div className="font-mono text-[10px] text-muted truncate">
                    PAN {embeddedProfile.pan} · {embeddedProfile.phone}
                  </div>
                </div>
                <div className="p-2.5 rounded-card bg-paper border border-hairline">
                  <div className="font-mono text-[10px] uppercase text-muted">City &amp; Age</div>
                  <div className="font-medium text-ink mt-0.5">
                    {embeddedProfile.cityTier} · {embeddedProfile.age} yrs
                  </div>
                  <div className="font-mono text-[10px] text-muted">
                    Tenure: {embeddedProfile.tenureMonths} months
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block text-xs">
                  <span className="font-mono text-[10px] uppercase text-muted">
                    Monthly Income (₹)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={embeddedProfile.monthlyIncome}
                    onChange={(e) =>
                      setEmbeddedProfile((p) => ({
                        ...p,
                        monthlyIncome: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-mono text-[10px] uppercase text-muted">
                    Existing EMIs (₹)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={embeddedProfile.existingEmi}
                    onChange={(e) =>
                      setEmbeddedProfile((p) => ({
                        ...p,
                        existingEmi: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-mono text-[10px] uppercase text-muted">
                    Requested Loan (₹)
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={embeddedProfile.requestedLoan}
                    onChange={(e) =>
                      setEmbeddedProfile((p) => ({
                        ...p,
                        requestedLoan: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="mt-1 w-full px-2.5 py-1.5 rounded-card border border-hairline bg-paper font-mono text-xs text-ink"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="font-mono text-[11px] text-muted inline-flex items-center gap-1">
                  <Lock className="w-3 h-3 text-forest" />
                  12 raw fields stay in browser
                </span>
                <button
                  type="button"
                  onClick={() => void handleRunEmbedded()}
                  disabled={isRunning}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-card text-xs font-medium bg-forest text-surface hover:bg-forest/90 disabled:opacity-60 transition"
                >
                  <Play className="w-3.5 h-3.5" />
                  {isRunning ? 'Running...' : 'Run Embedded Check'}
                </button>
              </div>
            </div>

            {/* Right: Privacy Boundary & Backend Receipt */}
            <div className="lg:col-span-6 bg-surface border border-hairline rounded-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-hairline">
                <div className="text-sm font-semibold text-ink">
                  Privacy Boundary Outcome
                </div>
                {isRunning ? (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-clay/30 bg-clay/5 text-clay">
                    PROCESSING...
                  </span>
                ) : runResult ? (
                  <span
                    className={`font-mono text-[10px] px-2 py-0.5 rounded border inline-flex items-center gap-1 ${
                      runResult.runStatus === 'FAILED'
                        ? 'border-crimson/40 bg-crimson/5 text-crimson'
                        : 'border-forest/30 bg-forest/5 text-forest'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {runResult.runStatus === 'LOCAL_CACHED'
                      ? 'LOCAL_CACHED · 0B sent'
                      : runResult.runStatus === 'FAILED'
                      ? `HTTP ${runResult.httpStatus} · Request rejected`
                      : `HTTP ${runResult.httpStatus} · 0 raw PII`}
                  </span>
                ) : (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-hairline bg-paper text-muted">
                    Ready to execute
                  </span>
                )}
              </div>

              {runResult ? (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 rounded-card border border-forest/25 bg-forest/[0.03] space-y-1">
                      <div className="font-mono text-[10px] uppercase text-forest">
                        Acme Browser UI (Local Rebuild)
                      </div>
                      <div className="font-serif text-xl font-medium text-ink">
                        ₹{runResult.offer.personalizedMaxLoan.toLocaleString('en-IN')}
                      </div>
                      <div className="text-xs text-muted">
                        ~{runResult.offer.estimatedApr}% APR · EMI ₹
                        {runResult.offer.estimatedMonthlyEmi.toLocaleString('en-IN')}/mo
                      </div>
                    </div>

                    <div className="p-3 rounded-card border border-clay/30 bg-clay/[0.03] space-y-1">
                      <div className="font-mono text-[10px] uppercase text-clay">
                        Acme Backend Received
                      </div>
                      <div className="font-serif text-xl font-medium text-ink">
                        {runResult.runStatus === 'COMPLETED'
                          ? `5 bands (${runResult.minimizedBytes}B)`
                          : runResult.runStatus === 'FAILED'
                          ? `Rejected (HTTP ${runResult.httpStatus})`
                          : 'Nothing sent (0B)'}
                      </div>
                      <div className="text-xs text-muted">
                        {runResult.runStatus === 'COMPLETED'
                          ? `${runResult.byteReductionPct}% fewer bytes than local payload · ${runResult.sensitiveBlocked} PII fields blocked`
                          : `Calculated from cached cohort (${runResult.cohortId}) · ${runResult.sensitiveBlocked} PII fields kept local`}
                      </div>
                    </div>
                  </div>

                  {runResult.guardrailsApplied.length > 0 && (
                    <div className="p-2.5 rounded-card border border-clay/30 bg-peach/50 text-xs text-ink">
                      <span className="font-mono text-[10px] uppercase text-clay mr-1.5">
                        Widening Heuristic:
                      </span>
                      {runResult.guardrailsApplied[0]}
                    </div>
                  )}

                  <div className="rounded-card border border-hairline bg-paper p-3">
                    <div className="font-mono text-[10px] uppercase text-muted mb-1.5">
                      {runResult.runStatus === 'COMPLETED'
                        ? 'Exact Payload Sent to /api/process'
                        : 'Prepared Minimized Payload (Not Transmitted)'}
                    </div>
                    <pre className="font-mono text-[11px] text-ink overflow-x-auto">
                      {JSON.stringify(runResult.wirePayload, null, 2)}
                    </pre>
                  </div>

                  <div className="border border-hairline rounded-card">
                    <button
                      type="button"
                      onClick={() => setTraceOpen((o) => !o)}
                      className="w-full px-3 py-2 flex items-center justify-between text-xs font-medium text-ink hover:bg-paper/70 transition"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {traceOpen ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        Expandable 6-Stage Execution Trace
                      </span>
                      <span className="font-mono text-[10px] text-muted">6 stages</span>
                    </button>
                    {traceOpen && (
                      <div className="divide-y divide-hairline border-t border-hairline text-xs">
                        {runResult.trace.map((step) => (
                          <div key={step.id} className="px-3 py-2 flex items-start justify-between gap-2">
                            <div>
                              <span className="font-mono text-[10px] text-muted mr-1.5">
                                {step.id} {step.label}
                              </span>
                              <span className="text-ink">{step.detail}</span>
                            </div>
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-paper border border-hairline text-muted shrink-0">
                              {step.outcome}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm text-ink font-medium">
                    Click &ldquo;Run Embedded Check&rdquo; to execute the boundary live.
                  </p>
                  <p className="text-xs text-muted max-w-md mx-auto">
                    You&apos;ll see what Acme Finance&apos;s UI reconstructs locally versus the exact
                    5-band payload its backend receives.
                  </p>
                </div>
              )}
            </div>
          </div>
          )}
        </section>

        {/* 2. Where DataShadow Fits */}
        <section className="space-y-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
              Applicability Across Products
            </p>
            <h3 className="font-serif text-2xl font-medium text-ink">Where DataShadow fits</h3>
            <p className="text-xs text-muted mt-0.5">
              All four industry workflows below are working reference implementations in the
              playground above, demonstrating the same split-execution architecture across domains.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {USE_CASES.map((item) => {
              const isImplemented = item.status === 'Working Reference Demo';
              return (
                <div
                  key={item.id}
                  className="bg-surface border border-hairline rounded-card p-5 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-muted">
                        {item.id} · {item.domain}
                      </span>
                      <span
                        className={`font-mono text-[10px] px-2 py-0.5 rounded border ${
                          isImplemented
                            ? 'border-forest/30 bg-forest/5 text-forest'
                            : 'border-hairline bg-paper text-muted'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <h4 className="font-serif text-lg font-medium text-ink">{item.feature}</h4>
                    <div className="space-y-1.5 text-xs">
                      <div>
                        <span className="font-mono text-[10px] uppercase text-forest mr-1.5">
                          Stays Local:
                        </span>
                        <span className="text-ink">{item.staysLocal}</span>
                      </div>
                      <div>
                        <span className="font-mono text-[10px] uppercase text-clay mr-1.5">
                          Server Receives:
                        </span>
                        <span className="text-ink">{item.serverReceives}</span>
                      </div>
                      <div>
                        <span className="font-mono text-[10px] uppercase text-muted mr-1.5">
                          Rebuilt Locally:
                        </span>
                        <span className="text-muted">{item.reconstructed}</span>
                      </div>
                    </div>
                  </div>
                  {isImplemented && (
                    <div className="pt-2 border-t border-hairline">
                      {item.id === '01' ? (
                        <button
                          type="button"
                          onClick={onOpenLiveDemo}
                          className="font-mono text-[11px] text-forest hover:underline inline-flex items-center gap-1"
                        >
                          Inspect full Live Demo
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const target: Record<string, EmbeddedScenario> = {
                              '02': 'ecommerce',
                              '03': 'insurance',
                              '04': 'recruitment',
                            };
                            setScenario(target[item.id] ?? 'ecommerce');
                            setTraceOpen(false);
                            document
                              .getElementById('integration-playground')
                              ?.scrollIntoView({ behavior: 'smooth' });
                          }}
                          className="font-mono text-[11px] text-forest hover:underline inline-flex items-center gap-1"
                        >
                          Try in Playground ↑
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. For Developers: Integration Architecture & Proposed Contract */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                For Developers · Integration Architecture
              </p>
              <h3 className="font-serif text-2xl font-medium text-ink">
                How a team adopts DataShadow
              </h3>
            </div>
            <span className="font-mono text-[10px] px-2 py-0.5 rounded border border-hairline bg-surface text-muted inline-flex items-center gap-1">
              <Code2 className="w-3 h-3" />
              Proposed SDK Interface · Current demo uses src/engine/
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                step: '01 · Host Web App',
                desc: 'Existing profile, checkout, or eligibility form collects user input in the browser.',
              },
              {
                step: '02 · Client Runtime',
                desc: 'Web Worker classifies PII, evaluates policy, and generalizes numbers into broad bands.',
              },
              {
                step: '03 · Strict Server Gate',
                desc: 'Stateless backend enforces capability token, 16KB cap, allowlist, and 422 PII rejection.',
              },
              {
                step: '04 · Local Reconstruction',
                desc: 'Browser joins generalized cohort benchmarks with exact local values to render the result.',
              },
            ].map((box) => (
              <div key={box.step} className="bg-surface border border-hairline rounded-card p-4 space-y-1.5">
                <div className="font-mono text-[11px] font-medium text-ink">{box.step}</div>
                <p className="text-xs text-muted leading-relaxed">{box.desc}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="bg-surface border border-hairline rounded-card p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-medium text-ink">
                  Traditional Application
                </span>
                <span className="font-mono text-[10px] text-muted">Illustrative comparison</span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Full profile and exact financial numbers are sent to the backend (`name`, `email`,
                `phone`, `PAN`, `income`, `EMI`, `requestedLoan`).
              </p>
            </div>
            <div className="bg-surface border border-forest/30 rounded-card p-4 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-medium text-forest">
                  With DataShadow
                </span>
                <span className="font-mono text-[10px] text-forest">Implemented reference flow</span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Only 5 generalized fields reach `/api/process` (`ageBand`, `incomeBand`, `cityTier`,
                `dtiBucket`, `tenureBand`).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                label: 'Host App Provides',
                text: 'Form state, synthetic/user input, and a callback to render the local offer.',
              },
              {
                label: 'DataShadow Processes',
                text: 'Web Worker PII scan, policy routing, band generalization, and local rebuild.',
              },
              {
                label: 'Backend Enforces',
                text: 'Capability token check, 16KB cap, allowlist validation, and 422 PII reject.',
              },
              {
                label: 'Host App Receives',
                text: 'Reconstructed result in browser while backend stores zero raw PII.',
              },
            ].map((item) => (
              <div key={item.label} className="bg-paper border border-hairline rounded-card p-3 space-y-1">
                <div className="font-mono text-[10px] uppercase text-clay">{item.label}</div>
                <p className="text-xs text-ink leading-relaxed">{item.text}</p>
              </div>
            ))}
          </div>

          <div className="bg-surface border border-hairline rounded-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase text-muted">
                Conceptual React Integration Contract (Design Sketch)
              </span>
              <span className="font-mono text-[10px] text-clay">
                Not yet published as an npm package
              </span>
            </div>
            <pre className="font-mono text-[11px] text-ink bg-paper border border-hairline rounded-card p-3 overflow-x-auto leading-relaxed">
              {CONCEPTUAL_SDK_SNIPPET}
            </pre>
          </div>
        </section>
      </main>
    </div>
  );
}


