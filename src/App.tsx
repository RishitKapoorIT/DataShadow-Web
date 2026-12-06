import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, HelpCircle, Layers, Lock, WifiOff } from 'lucide-react';
import { ArchitectureModal } from './components/ArchitectureModal';
import { BoundaryHero } from './components/BoundaryHero';
import { DevToolsGuideModal } from './components/DevToolsGuideModal';
import { ExecutionObservatory, type ExecutionStage } from './components/ExecutionObservatory';
import { InspectorPanel } from './components/InspectorPanel';
import { IntegrationStudio } from './components/IntegrationStudio';
import {
  enqueueSyncJob,
  getCachedCohort,
  getPendingSyncJobs,
  loadAuditEntries,
  removeSyncJob,
  saveAuditEntries,
  saveCachedCohort,
  type QueuedCohortJob,
} from './engine/offlineStore';
import { DEMO_PRESETS, EMPTY_PROFILE, FALLBACK_COHORT_BASELINE } from './engine/presets';
import { reconstructOfferLocally } from './engine/reconstructor';
import type {
  ApplicantProfile,
  AuditEntry,
  CityTier,
  CohortBenchmarkResponse,
  NetworkState,
  PrivacyMode,
} from './engine/types';
import { useDataShadowWorker } from './engine/useDataShadowWorker';

type MobileTab = 'input' | 'result';
type AppView = 'demo' | 'studio';

function maskToken(token: string): string {
  if (token.length <= 10) return 'cap_••••';
  return `cap_••••${token.slice(-6)}`;
}

function nowTime(): string {
  return new Date().toTimeString().slice(0, 8);
}

export default function App() {
  const [profile, setProfile] = useState<ApplicantProfile>(EMPTY_PROFILE);
  const [privacyMode, setPrivacyMode] = useState<PrivacyMode>('balanced');
  const [networkState, setNetworkState] = useState<NetworkState>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
  );
  const [naiveMode, setNaiveMode] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('demo');
  const [mobileTab, setMobileTab] = useState<MobileTab>('input');
  const [guideOpen, setGuideOpen] = useState(false);
  const [archOpen, setArchOpen] = useState(false);
  const [serverCohort, setServerCohort] = useState<CohortBenchmarkResponse | null>(null);
  const [cachedCohort, setCachedCohort] = useState<CohortBenchmarkResponse>(
    FALLBACK_COHORT_BASELINE
  );
  const [queuedJobs, setQueuedJobs] = useState<QueuedCohortJob[]>([]);
  const [gateStatus, setGateStatus] = useState<string>(
    'Ready — click "Check my eligibility" to test the boundary.'
  );
  const [gateBlocked, setGateBlocked] = useState(false);
  const [lastHttpStatus, setLastHttpStatus] = useState<number | null>(null);
  const [rawPiiAttempted, setRawPiiAttempted] = useState(false);
  const [runCount, setRunCount] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [maskedToken, setMaskedToken] = useState<string | null>(null);

  // Anonymous capability token kept strictly in memory (never localStorage)
  const memoryTokenRef = useRef<string | null>(null);

  const {
    classifications,
    policies,
    minimizedPayload,
    metrics,
    workerDurationMs,
    usedWebWorker,
  } = useDataShadowWorker(profile, privacyMode, networkState);

  const willTransmitRemote = privacyMode === 'balanced' && networkState === 'online';
  const activeCohort = willTransmitRemote && serverCohort ? serverCohort : cachedCohort;
  const reconstructedOffer = useMemo(
    () => reconstructOfferLocally(profile, activeCohort),
    [profile, activeCohort]
  );

  const executionStages = useMemo<ExecutionStage[]>(() => {
    const hasExecuted = runCount > 0;
    const highCount = classifications.filter((c) => c.sensitivity === 'HIGH').length;
    const cohortPolicy = policies.find((p) => p.operation === 'cohort_benchmarking');
    const workerLabel = usedWebWorker ? 'Browser Web Worker' : 'Browser main thread';

    const gateOutcome = !hasExecuted
      ? 'READY'
      : gateBlocked
      ? 'BLOCKED'
      : willTransmitRemote
      ? 'REMOTE'
      : 'SKIPPED';

    const cohortOutcome = !hasExecuted
      ? 'READY'
      : gateBlocked
      ? 'SKIPPED'
      : cohortPolicy?.execution === 'REMOTE'
      ? serverCohort
        ? 'REMOTE'
        : 'LOCAL_CACHED'
      : cohortPolicy?.queuedForSync
      ? 'QUEUED'
      : 'LOCAL_CACHED';

    const reconstructOutcome = !hasExecuted ? 'READY' : gateBlocked ? 'SKIPPED' : 'LOCAL';

    return [
      {
        id: '01',
        shortLabel: 'SCAN',
        title: 'Sensitive-Data Classification',
        subtitle: `${classifications.length} fields scanned · ${highCount} locked locally`,
        outcome: hasExecuted ? 'LOCAL' : 'READY',
        durationMs: hasExecuted ? workerDurationMs : undefined,
        details: {
          operation: 'Luhn, Verhoeff & Regex cross-field scan',
          inputSummary: `${classifications.length} applicant fields (values kept local)`,
          sensitivity: 'HIGH (Identity & exact financials)',
          executionLocation: workerLabel,
          outputSummary: `${highCount} high-sensitivity fields blocked from transmission`,
        },
      },
      {
        id: '02',
        shortLabel: 'PLACE',
        title: 'Computation Placement Policy',
        subtitle: `Mode: ${privacyMode === 'max_privacy' ? 'Max Privacy' : 'Balanced'} · ${networkState}`,
        outcome: hasExecuted ? 'LOCAL' : 'READY',
        details: {
          operation: 'evaluateExecutionPolicies()',
          inputSummary: 'Operation sensitivity, server dependency & connectivity',
          sensitivity: 'Policy metadata',
          executionLocation: workerLabel,
          outputSummary: willTransmitRemote
            ? 'Routes math locally; allows minimized cohort lookup remotely'
            : 'Routes all computation locally using cached cohort baseline',
        },
      },
      {
        id: '03',
        shortLabel: 'MINIMIZE',
        title: 'Data Minimization & Widening',
        subtitle: `${metrics.byteReductionPct}% smaller (${metrics.rawBytes}B → ${metrics.minimizedBytes}B)`,
        outcome: hasExecuted ? 'LOCAL' : 'READY',
        details: {
          operation: 'minimizeProfile() + rare-combination widening',
          inputSummary: 'Exact age, income, EMI, tenure & city tier',
          sensitivity: 'MEDIUM → LOW (generalized)',
          executionLocation: workerLabel,
          outputSummary:
            minimizedPayload.guardrailsApplied.length > 0
              ? `5 bands prepared (${minimizedPayload.guardrailsApplied[0]})`
              : `5 generalized bands (${minimizedPayload.ageBand}, ${minimizedPayload.incomeBand}, ${minimizedPayload.cityTier})`,
        },
      },
      {
        id: '04',
        shortLabel: 'GATE',
        title: 'Server Security Gate',
        subtitle: gateBlocked
          ? 'HTTP 422 — Raw personal data rejected'
          : willTransmitRemote
          ? naiveMode
            ? 'Demo: testing raw profile against gate'
            : 'POST /api/process · Allowlist + PII scan'
          : 'No network request made',
        outcome: gateOutcome,
        details: {
          operation: 'Capability token + 16KB cap + 422 allowlist & PII scan',
          inputSummary: gateBlocked
            ? 'Raw profile (blocked by server)'
            : willTransmitRemote
            ? '5 generalized bands only'
            : 'Skipped (local-only mode)',
          sensitivity: 'Zero raw PII permitted',
          executionLocation: willTransmitRemote ? 'Vercel Serverless (/api/process)' : 'Not called',
          outputSummary: gateBlocked
            ? 'HTTP 422 Unprocessable Entity — request refused'
            : willTransmitRemote
            ? 'HTTP 200 OK — Gate passed (0 sensitive fields)'
            : '0 bytes transmitted',
        },
      },
      {
        id: '05',
        shortLabel: 'COHORT',
        title: 'Cohort Benchmarking',
        subtitle:
          cohortOutcome === 'REMOTE'
            ? `Server cohort ${serverCohort?.cohortId ?? ''}`
            : cohortOutcome === 'QUEUED'
            ? 'Cached baseline used · Sync queued in IndexedDB'
            : cohortOutcome === 'SKIPPED'
            ? 'Skipped after 422 gate rejection'
            : 'Cached cohort baseline (IndexedDB)',
        outcome: cohortOutcome,
        details: {
          operation: 'Read-only cohort rate & median lookup',
          inputSummary: 'Generalized age, income, city tier & DTI bands',
          sensitivity: 'LOW (group benchmarks)',
          executionLocation:
            cohortOutcome === 'REMOTE'
              ? 'Server cohortBenchmarks.json'
              : 'Browser IndexedDB cache',
          outputSummary:
            cohortOutcome === 'SKIPPED'
              ? 'No cohort data returned'
              : `Cohort APR band ${activeCohort.baseAprMin}%–${activeCohort.baseAprMax}%`,
        },
      },
      {
        id: '06',
        shortLabel: 'REBUILD',
        title: 'Local Result Reconstruction',
        subtitle:
          reconstructOutcome === 'SKIPPED'
            ? 'Blocked — fix raw transmission mode'
            : 'Joined cohort rates with exact local finances',
        outcome: reconstructOutcome,
        details: {
          operation: 'reconstructOfferLocally()',
          inputSummary: 'Server cohort rates + exact local income & EMI',
          sensitivity: 'HIGH (re-joins local data)',
          executionLocation: 'Browser (never leaves device)',
          outputSummary:
            reconstructOutcome === 'SKIPPED'
              ? 'Skipped'
              : `Max loan ₹${reconstructedOffer.personalizedMaxLoan.toLocaleString('en-IN')} at ~${reconstructedOffer.estimatedApr}% APR`,
        },
      },
    ];
  }, [
    runCount,
    classifications,
    policies,
    usedWebWorker,
    workerDurationMs,
    gateBlocked,
    willTransmitRemote,
    privacyMode,
    networkState,
    metrics,
    minimizedPayload,
    naiveMode,
    serverCohort,
    activeCohort,
    reconstructedOffer,
  ]);

  const appendAudit = useCallback((entries: Array<Omit<AuditEntry, 'timestamp'>>) => {
    const t = nowTime();
    const stamped = entries.map((e) => ({ ...e, timestamp: t }));
    setAuditLog((prev) => [...stamped, ...prev].slice(0, 40));
    void saveAuditEntries(stamped);
  }, []);

  const ensureMemoryToken = useCallback(async (): Promise<string> => {
    if (memoryTokenRef.current) return memoryTokenRef.current;
    const sessionRes = await fetch('/api/session', { method: 'POST' });
    if (!sessionRes.ok) {
      throw new Error(`Session failed (${sessionRes.status})`);
    }
    const { token } = (await sessionRes.json()) as { token: string };
    memoryTokenRef.current = token;
    setMaskedToken(maskToken(token));
    return token;
  }, []);

  const postEndpoint = useCallback(
    async (
      endpoint: '/api/process' | '/api/recommend' | '/api/insurance' | '/api/recruitment',
      body: unknown,
      retry = true
    ): Promise<Response> => {
      const token = await ensureMemoryToken();
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      if (res.status === 401 && retry) {
        memoryTokenRef.current = null;
        setMaskedToken(null);
        return postEndpoint(endpoint, body, false);
      }
      return res;
    },
    [ensureMemoryToken]
  );

  const postProcess = useCallback(
    (body: unknown, retry = true) => postEndpoint('/api/process', body, retry),
    [postEndpoint]
  );

  const flushOfflineQueue = useCallback(async () => {
    const jobs = await getPendingSyncJobs();
    if (jobs.length === 0) return;

    try {
      let syncedCount = 0;
      for (const job of jobs) {
        const res = await postProcess(job.wirePayload);
        if (res.ok) {
          const cohort = (await res.json()) as CohortBenchmarkResponse;
          setServerCohort(cohort);
          setLastHttpStatus(res.status);
          const localCacheCopy: CohortBenchmarkResponse = { ...cohort, source: 'LOCAL_CACHE' };
          setCachedCohort(localCacheCopy);
          await saveCachedCohort(localCacheCopy);
          await removeSyncJob(job.id);
          syncedCount += 1;
        }
      }
      setQueuedJobs(await getPendingSyncJobs());
      if (syncedCount > 0) {
        setGateBlocked(false);
        setGateStatus(`Reconnected — synced ${syncedCount} queued lookup(s) from IndexedDB.`);
        appendAudit([
          {
            stage: 'NETWORK',
            message: `Auto-synced ${syncedCount} queued operation(s) from IndexedDB`,
          },
        ]);
      }
    } catch {
      // Remain queued until connectivity is truly restored
    }
  }, [appendAudit, postProcess]);

  useEffect(() => {
    void (async () => {
      const [cached, jobs, storedAudit] = await Promise.all([
        getCachedCohort(),
        getPendingSyncJobs(),
        loadAuditEntries(),
      ]);
      if (cached) setCachedCohort(cached);
      setQueuedJobs(jobs);
      if (storedAudit.length > 0) setAuditLog(storedAudit);
    })();
  }, []);

  useEffect(() => {
    const handleOnline = () => setNetworkState('online');
    const handleOffline = () => setNetworkState('offline');
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (networkState === 'online' && privacyMode === 'balanced' && queuedJobs.length > 0) {
      void flushOfflineQueue();
    }
  }, [networkState, privacyMode, queuedJobs.length, flushOfflineQueue]);

  async function runFlow() {
    setIsProcessing(true);
    setGateBlocked(false);
    setRawPiiAttempted(false);
    setRunCount((c) => c + 1);

    const sensitiveCount = classifications.filter((c) => c.sensitivity === 'HIGH').length;
    const batch: Array<Omit<AuditEntry, 'timestamp'>> = [
      {
        stage: 'CLASSIFY',
        message: `Scanned ${classifications.length} fields (${sensitiveCount} sensitive) in ${
          usedWebWorker ? 'Web Worker' : 'local thread'
        }`,
      },
      {
        stage: 'MINIMIZE',
        message: `Reduced payload by ${metrics.byteReductionPct}% (${metrics.rawBytes}B → ${metrics.minimizedBytes}B)`,
      },
    ];

    if (minimizedPayload.guardrailsApplied.length > 0) {
      batch.push({ stage: 'GUARDRAIL', message: minimizedPayload.guardrailsApplied[0] });
    }

    try {
      if (!willTransmitRemote) {
        setServerCohort(null);
        setLastHttpStatus(null);
        if (networkState === 'offline' && privacyMode === 'balanced') {
          await enqueueSyncJob({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            createdAt: nowTime(),
            wirePayload: {
              ageBand: minimizedPayload.ageBand,
              incomeBand: minimizedPayload.incomeBand,
              cityTier: minimizedPayload.cityTier,
              dtiBucket: minimizedPayload.dtiBucket,
              tenureBand: minimizedPayload.tenureBand,
            },
          });
          setQueuedJobs(await getPendingSyncJobs());
        }
        const msg =
          privacyMode === 'max_privacy'
            ? 'Maximum Privacy active: 0 bytes left your device.'
            : 'Offline: calculated locally using your cached cohort baseline.';
        setGateStatus(msg);
        batch.push({ stage: 'POLICY', message: msg });
        batch.push({
          stage: 'RECONSTRUCT',
          message: 'Personalized offer assembled locally from cached cohort baseline',
        });
        appendAudit(batch);
        setMobileTab('result');
        return;
      }

      if (naiveMode) {
        setRawPiiAttempted(true);
        const res = await postProcess(profile);
        setLastHttpStatus(res.status);
        const data = (await res.json()) as { error?: string; violations?: string[] };
        const reason = data.violations?.[0] || data.error || 'raw personal data detected';
        const msg = `The server refused this request (HTTP ${res.status}): ${reason}.`;
        setGateBlocked(true);
        setGateStatus(msg);
        setNaiveMode(false);
        batch.push({ stage: 'GATE', message: msg });
        appendAudit(batch);
        setMobileTab('result');
        return;
      }

      const wireBody = {
        ageBand: minimizedPayload.ageBand,
        incomeBand: minimizedPayload.incomeBand,
        cityTier: minimizedPayload.cityTier,
        dtiBucket: minimizedPayload.dtiBucket,
        tenureBand: minimizedPayload.tenureBand,
      };

      const res = await postProcess(wireBody);
      setLastHttpStatus(res.status);

      if (res.status === 401) {
        setGateStatus('Session refresh failed — please try again.');
        batch.push({ stage: 'GATE', message: 'HTTP 401 — capability token refresh failed' });
        appendAudit(batch);
        return;
      }

      if (!res.ok) {
        setGateBlocked(true);
        setGateStatus(`Server Gate returned HTTP ${res.status}.`);
        batch.push({ stage: 'GATE', message: `Server Gate returned HTTP ${res.status}` });
        appendAudit(batch);
        return;
      }

      const cohort = (await res.json()) as CohortBenchmarkResponse;
      setServerCohort(cohort);
      const localCacheCopy: CohortBenchmarkResponse = { ...cohort, source: 'LOCAL_CACHE' };
      setCachedCohort(localCacheCopy);
      void saveCachedCohort(localCacheCopy);
      setGateStatus('HTTP 200 — Server returned cohort benchmarks; offer rebuilt locally.');
      batch.push({
        stage: 'NETWORK',
        message: `Sent 5 generalized bands (${metrics.minimizedBytes}B, 0 raw PII) → cohort ${cohort.cohortId}`,
      });
      batch.push({
        stage: 'RECONSTRUCT',
        message: 'Joined server cohort rates with exact local finances in browser',
      });
      appendAudit(batch);
      setMobileTab('result');
    } catch {
      setGateStatus('Network unreachable — calculated locally using cached cohort baseline.');
      setServerCohort(null);
      batch.push({
        stage: 'NETWORK',
        message: 'Network unreachable — fell back to cached cohort baseline',
      });
      appendAudit(batch);
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col">
      {/* Slim Header */}
      <header className="border-b border-hairline bg-surface/90 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img src="/favicon.svg" alt="DataShadow logo" className="w-8 h-8 rounded-card" />
            <div>
              <span className="font-serif text-lg font-medium tracking-tight text-ink">
                DataShadow
              </span>
              <p className="text-xs text-muted hidden sm:block">
                Your browser decides what the server gets to know.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Workspace view"
              className="inline-flex rounded-card border border-hairline bg-paper p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'demo'}
                onClick={() => setActiveView('demo')}
                className={`px-2.5 py-1 rounded text-xs font-medium transition ${
                  activeView === 'demo'
                    ? 'bg-surface text-ink shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Live Demo
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'studio'}
                onClick={() => setActiveView('studio')}
                className={`px-2.5 py-1 rounded text-xs font-medium transition ${
                  activeView === 'studio'
                    ? 'bg-surface text-ink shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Integration Studio
              </button>
            </div>

            <button
              type="button"
              onClick={() => setPrivacyMode((m) => (m === 'balanced' ? 'max_privacy' : 'balanced'))}
              className={`px-2.5 py-1.5 rounded-card text-xs font-medium border transition ${
                privacyMode === 'max_privacy'
                  ? 'border-forest bg-forest/10 text-forest'
                  : 'border-hairline bg-paper text-ink hover:border-muted/50'
              }`}
            >
              {privacyMode === 'max_privacy' ? 'Max Privacy (0B)' : 'Balanced Mode'}
            </button>

            <button
              type="button"
              onClick={() => setNetworkState((n) => (n === 'online' ? 'offline' : 'online'))}
              className={`px-2.5 py-1.5 rounded-card text-xs font-medium border transition ${
                networkState === 'offline'
                  ? 'border-ink bg-ink text-surface'
                  : 'border-hairline bg-paper text-ink hover:border-muted/50'
              }`}
            >
              {networkState === 'offline' ? 'Offline' : 'Online'}
            </button>

            <button
              type="button"
              onClick={() => setArchOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-card text-xs font-medium border border-hairline bg-surface hover:bg-paper text-ink transition"
            >
              <Layers className="w-3.5 h-3.5 text-ink" />
              Architecture
            </button>

            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-card text-xs font-medium border border-hairline bg-surface hover:bg-paper text-ink transition"
            >
              <HelpCircle className="w-3.5 h-3.5 text-forest" />
              How to verify
            </button>
          </div>
        </div>
      </header>

      {activeView === 'studio' ? (
        <IntegrationStudio
          postEndpoint={postEndpoint}
          cachedCohort={cachedCohort}
          networkState={networkState}
          privacyMode={privacyMode}
          onChangePrivacyMode={setPrivacyMode}
          onChangeNetworkState={setNetworkState}
          onOpenLiveDemo={() => setActiveView('demo')}
          onOpenArchitecture={() => setArchOpen(true)}
        />
      ) : (
        <>
      {/* Hero + Signature Boundary Visual + 6-Dot Pipeline */}
      <BoundaryHero
        minimizedPayload={minimizedPayload}
        privacyMode={privacyMode}
        networkState={networkState}
        naiveMode={naiveMode}
        gateBlocked={gateBlocked}
        hasExecuted={runCount > 0}
        runCount={runCount}
        stages={executionStages}
        onOpenStudio={() => setActiveView('studio')}
      />

      {/* Mobile View Switcher */}
      <div className="md:hidden border-b border-hairline bg-surface px-4 py-2 flex gap-2">
        <button
          type="button"
          onClick={() => setMobileTab('input')}
          className={`flex-1 py-2 rounded-card text-xs font-medium border transition ${
            mobileTab === 'input'
              ? 'bg-ink text-surface border-ink'
              : 'bg-paper text-muted border-hairline'
          }`}
        >
          Your information
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('result')}
          className={`flex-1 py-2 rounded-card text-xs font-medium border transition ${
            mobileTab === 'result'
              ? 'bg-ink text-surface border-ink'
              : 'bg-paper text-muted border-hairline'
          }`}
        >
          Offer &amp; Proof ({metrics.byteReductionPct}% saved)
        </button>
      </div>

      {/* Main Two-Column Workspace */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Humane Applicant Form */}
        <section
          className={`md:col-span-6 space-y-5 ${
            mobileTab === 'input' ? 'block' : 'hidden md:block'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-xl font-medium text-ink">Your information</h2>
              <p className="text-[11px] text-muted">
                Synthetic demo data only — no real identity required
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setProfile(DEMO_PRESETS[0].profile);
                  setGateBlocked(false);
                }}
                className="text-xs px-3 py-1 rounded-card bg-ink hover:bg-ink/90 text-surface font-medium transition"
              >
                See Demo
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfile(DEMO_PRESETS[2].profile);
                  setGateBlocked(false);
                }}
                className="text-[11px] px-2.5 py-1 rounded-card bg-surface hover:bg-peach border border-hairline text-muted hover:text-ink transition"
              >
                Rare Profile
              </button>
              {profile.fullName || profile.monthlyIncome > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setProfile(EMPTY_PROFILE);
                    setGateBlocked(false);
                  }}
                  className="text-[11px] px-2 py-1 rounded-card text-muted hover:text-ink transition"
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          {networkState === 'offline' && (
            <div className="p-3.5 rounded-card bg-surface border border-hairline flex items-start gap-2.5 text-xs">
              <WifiOff className="w-4 h-4 text-ink shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-ink">
                  You&apos;re offline — your calculation can still run locally.
                </div>
                <p className="text-muted mt-0.5">
                  No server request is made. DataShadow uses your cached cohort baseline and queues
                  any sync for when you reconnect.
                </p>
              </div>
            </div>
          )}

          {/* Group 1: Identity & IDs */}
          <div className="bg-surface border border-hairline rounded-card p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-2 border-b border-hairline pb-2.5">
              <div>
                <h3 className="text-sm font-semibold text-ink">Identity &amp; IDs</h3>
                <p className="text-xs text-muted">
                  Name, email, phone, PAN, Aadhaar, and card never leave this device.
                </p>
              </div>
              <Lock className="w-4 h-4 text-forest shrink-0 mt-0.5" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-muted">Full name</span>
                <input
                  value={profile.fullName}
                  placeholder="e.g. Aarav Mehta"
                  onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                  className="w-full px-3 py-2 rounded-card bg-paper border border-hairline text-ink placeholder:text-muted/60"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted">Email address</span>
                <input
                  value={profile.email}
                  placeholder="e.g. name@example.com"
                  onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-card bg-paper border border-hairline text-ink placeholder:text-muted/60"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted">Phone number</span>
                <input
                  value={profile.phone}
                  placeholder="e.g. +91 9876543210"
                  onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                  className="w-full px-3 py-2 rounded-card bg-paper border border-hairline text-ink placeholder:text-muted/60"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted">PAN</span>
                <input
                  value={profile.pan}
                  placeholder="e.g. ABCDE1234F"
                  onChange={(e) => setProfile({ ...profile, pan: e.target.value })}
                  className="w-full px-3 py-2 rounded-card bg-paper border border-hairline text-ink font-mono placeholder:text-muted/60"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted">Aadhaar-like ID</span>
                <input
                  value={profile.aadhaarId}
                  placeholder="12-digit synthetic ID"
                  onChange={(e) => setProfile({ ...profile, aadhaarId: e.target.value })}
                  className="w-full px-3 py-2 rounded-card bg-paper border border-hairline text-ink font-mono placeholder:text-muted/60"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted">Card number</span>
                <input
                  value={profile.cardNumber}
                  placeholder="16-digit card number"
                  onChange={(e) => setProfile({ ...profile, cardNumber: e.target.value })}
                  className="w-full px-3 py-2 rounded-card bg-paper border border-hairline text-ink font-mono placeholder:text-muted/60"
                />
              </label>
            </div>
          </div>

          {/* Group 2: Financial & Demographic */}
          <div className="bg-surface border border-hairline rounded-card p-4 sm:p-5 space-y-3">
            <div className="border-b border-hairline pb-2.5">
              <h3 className="text-sm font-semibold text-ink">Financial &amp; demographic</h3>
              <p className="text-xs text-muted">
                Exact figures are calculated locally; only broad ranges leave.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-muted">Monthly income (₹)</span>
                <input
                  type="number"
                  value={profile.monthlyIncome}
                  onChange={(e) =>
                    setProfile({ ...profile, monthlyIncome: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-card bg-paper border border-hairline text-ink"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted">Existing monthly EMIs (₹)</span>
                <input
                  type="number"
                  value={profile.existingEmi}
                  onChange={(e) =>
                    setProfile({ ...profile, existingEmi: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-card bg-paper border border-hairline text-ink"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted">Requested loan (₹)</span>
                <input
                  type="number"
                  value={profile.requestedLoan}
                  onChange={(e) =>
                    setProfile({ ...profile, requestedLoan: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 rounded-card bg-paper border border-hairline text-ink"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted">Tenure (months)</span>
                <input
                  type="number"
                  min={6}
                  max={360}
                  value={profile.tenureMonths === 0 ? '' : profile.tenureMonths}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setProfile({
                      ...profile,
                      tenureMonths: raw === '' ? 0 : Math.max(0, Number(raw)),
                    });
                  }}
                  onBlur={() => {
                    if (profile.tenureMonths < 6) {
                      setProfile((p) => ({ ...p, tenureMonths: 12 }));
                    }
                  }}
                  className="w-full px-3 py-2 rounded-card bg-paper border border-hairline text-ink"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted">Age</span>
                <input
                  type="number"
                  min={18}
                  max={100}
                  value={profile.age === 0 ? '' : profile.age}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setProfile({
                      ...profile,
                      age: raw === '' ? 0 : Math.max(0, Number(raw)),
                    });
                  }}
                  onBlur={() => {
                    if (profile.age < 18) {
                      setProfile((p) => ({ ...p, age: 18 }));
                    }
                  }}
                  className="w-full px-3 py-2 rounded-card bg-paper border border-hairline text-ink"
                />
              </label>
              <label className="space-y-1">
                <span className="text-muted">City tier</span>
                <select
                  value={profile.cityTier}
                  onChange={(e) =>
                    setProfile({ ...profile, cityTier: e.target.value as CityTier })
                  }
                  className="w-full px-3 py-2 rounded-card bg-paper border border-hairline text-ink"
                >
                  <option value="Tier-1">Tier-1</option>
                  <option value="Tier-2">Tier-2</option>
                  <option value="Tier-3">Tier-3</option>
                </select>
              </label>
            </div>
          </div>

          {/* Demo Comparison Toggle + Primary CTA */}
          <div className="space-y-3">
            <label className="flex items-center justify-between p-3 rounded-card border border-hairline bg-surface text-xs cursor-pointer gap-3">
              <div>
                <div className="font-medium text-ink flex items-center gap-2 flex-wrap">
                  <span>Show what a typical site would send</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-paper border border-hairline text-muted">
                    Synthetic data only
                  </span>
                </div>
                <div className="text-[11px] text-muted">
                  Demo-only: intentionally sends raw synthetic profile to verify our 422 Server Gate rejects it (resets after 1 run)
                </div>
              </div>
              <input
                type="checkbox"
                checked={naiveMode}
                onChange={(e) => {
                  setNaiveMode(e.target.checked);
                  setGateBlocked(false);
                }}
                className="accent-crimson w-4 h-4"
              />
            </label>

            <button
              type="button"
              onClick={runFlow}
              disabled={isProcessing}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-card text-sm font-semibold bg-ink hover:bg-ink/90 text-surface transition disabled:opacity-50"
            >
              {isProcessing ? 'Checking privately…' : 'Check my eligibility'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* RIGHT COLUMN: Reconstructed Offer + Live Execution + Privacy Ledger */}
        <section
          className={`md:col-span-6 md:sticky md:top-20 space-y-5 ${
            mobileTab === 'result' ? 'block' : 'hidden md:block'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-xl font-medium text-ink">Your estimate</h2>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-forest/10 text-forest border border-forest/25">
              Rebuilt on your device
            </span>
          </div>

          {/* Reconstructed Offer Card */}
          <div
            aria-live="polite"
            className="bg-surface border border-hairline rounded-card p-5 space-y-4"
          >
            {profile.monthlyIncome <= 0 ? (
              <div className="space-y-2 py-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
                  Ready when you are
                </div>
                <p className="text-sm text-ink leading-relaxed">
                  Enter your details on the left or click <strong>See Demo</strong> to fill sample
                  data and test how DataShadow keeps your identity local.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-baseline justify-between gap-3 flex-wrap">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
                      {reconstructedOffer.eligible ? 'Estimated pre-qualification' : 'Eligibility note'}
                    </div>
                    <div className="font-serif text-3xl sm:text-4xl font-medium text-ink mt-1">
                      ₹{reconstructedOffer.personalizedMaxLoan.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
                      Estimated APR
                    </div>
                    <div className="font-serif text-2xl font-medium text-ink mt-1">
                      {reconstructedOffer.estimatedApr}%
                    </div>
                  </div>
                </div>

                <p className="text-sm text-ink leading-relaxed">{reconstructedOffer.summary}</p>

                <div className="pt-3 border-t border-hairline flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span>
                    Debt-to-income (how much of your income goes to loan payments):{' '}
                    <strong className="text-ink">
                      {Math.round(reconstructedOffer.exactDtiRatio * 100)}%
                    </strong>
                  </span>
                  <span className="font-mono text-[11px]">
                    Source:{' '}
                    {reconstructedOffer.cohortSource === 'REMOTE_SERVER'
                      ? 'Server cohort'
                      : 'Cached cohort'}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Live Execution Observatory */}
          <ExecutionObservatory stages={executionStages} hasExecuted={runCount > 0} />

          {/* Privacy Ledger + Collapsible Technical Proof */}
          <InspectorPanel
            profile={profile}
            minimizedPayload={minimizedPayload}
            metrics={metrics}
            classifications={classifications}
            policies={policies}
            willTransmitRemote={willTransmitRemote}
            hasExecuted={runCount > 0}
            lastHttpStatus={lastHttpStatus}
            rawPiiAttempted={rawPiiAttempted}
            gateStatus={gateStatus}
            gateBlocked={gateBlocked}
            auditLog={auditLog}
            queuedJobs={queuedJobs}
            onFlushQueue={() => void flushOfflineQueue()}
            isOnline={networkState === 'online'}
            maskedToken={maskedToken}
            usedWebWorker={usedWebWorker}
            workerDurationMs={workerDurationMs}
          />
        </section>
      </main>
        </>
      )}

      {/* Quiet Footer */}
      <footer className="border-t border-hairline bg-surface/60 px-4 sm:px-6 py-4">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <div className="flex items-center gap-4">
            <a
              href="https://github.com/RishitKapoorIT/DataShadow-Web"
              target="_blank"
              rel="noreferrer"
              className="hover:text-ink underline underline-offset-4 transition"
            >
              GitHub
            </a>
            <a
              href="https://www.rishitkapoor.com/"
              target="_blank"
              rel="noreferrer"
              className="hover:text-ink underline underline-offset-4 transition"
            >
              Portfolio
            </a>
          </div>
          <span className="font-mono text-[11px]">03SNH-WD-03 · DataShadow Web</span>
        </div>
      </footer>

      <DevToolsGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      <ArchitectureModal open={archOpen} onClose={() => setArchOpen(false)} />
    </div>
  );
}
