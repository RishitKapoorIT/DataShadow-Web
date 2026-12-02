import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HelpCircle,
  Shield,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { DevToolsGuideModal } from './components/DevToolsGuideModal';
import { FieldClassificationTable } from './components/FieldClassificationTable';
import { InspectorPanel } from './components/InspectorPanel';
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
import { DEMO_PRESETS, FALLBACK_COHORT_BASELINE } from './engine/presets';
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

type MobileTab = 'input' | 'decisions' | 'inspector';

function maskToken(token: string): string {
  if (token.length <= 10) return 'cap_••••';
  return `cap_••••${token.slice(-6)}`;
}

function nowTime(): string {
  return new Date().toTimeString().slice(0, 8);
}

export default function App() {
  const [profile, setProfile] = useState<ApplicantProfile>(DEMO_PRESETS[0].profile);
  const [privacyMode, setPrivacyMode] = useState<PrivacyMode>('balanced');
  const [networkState, setNetworkState] = useState<NetworkState>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
  );
  const [naiveMode, setNaiveMode] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('input');
  const [guideOpen, setGuideOpen] = useState(false);
  const [serverCohort, setServerCohort] = useState<CohortBenchmarkResponse | null>(null);
  const [cachedCohort, setCachedCohort] = useState<CohortBenchmarkResponse>(
    FALLBACK_COHORT_BASELINE
  );
  const [queuedJobs, setQueuedJobs] = useState<QueuedCohortJob[]>([]);
  const [gateStatus, setGateStatus] = useState<string>('Ready — click Run Zero-Trust Flow');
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

  const appendAudit = useCallback((entries: Array<Omit<AuditEntry, 'timestamp'>>) => {
    const t = nowTime();
    const stamped = entries.map((e) => ({ ...e, timestamp: t }));
    setAuditLog((prev) => [...stamped, ...prev].slice(0, 40));
    void saveAuditEntries(stamped);
  }, []);

  const ensureMemoryToken = useCallback(async (): Promise<string> => {
    if (memoryTokenRef.current) return memoryTokenRef.current;
    const sessionRes = await fetch('/api/session', { method: 'POST' });
    const { token } = (await sessionRes.json()) as { token: string };
    memoryTokenRef.current = token;
    setMaskedToken(maskToken(token));
    return token;
  }, []);

  const flushOfflineQueue = useCallback(async () => {
    const jobs = await getPendingSyncJobs();
    if (jobs.length === 0) return;

    try {
      const token = await ensureMemoryToken();
      let syncedCount = 0;
      for (const job of jobs) {
        const res = await fetch('/api/process', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(job.wirePayload),
        });
        if (res.ok) {
          const cohort = (await res.json()) as CohortBenchmarkResponse;
          setServerCohort(cohort);
          const localCacheCopy: CohortBenchmarkResponse = { ...cohort, source: 'LOCAL_CACHE' };
          setCachedCohort(localCacheCopy);
          await saveCachedCohort(localCacheCopy);
          await removeSyncJob(job.id);
          syncedCount += 1;
        }
      }
      setQueuedJobs(await getPendingSyncJobs());
      if (syncedCount > 0) {
        setGateStatus(`Reconnected — synced ${syncedCount} queued cohort operation(s)`);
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
  }, [appendAudit, ensureMemoryToken]);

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
    const sensitiveCount = classifications.filter((c) => c.sensitivity === 'HIGH').length;
    const batch: Array<Omit<AuditEntry, 'timestamp'>> = [
      {
        stage: 'CLASSIFY',
        message: `Scanned ${classifications.length} fields (${sensitiveCount} HIGH sensitivity) in ${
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
            ? 'Max Privacy: 0 bytes transmitted — computed 100% locally'
            : 'Offline Mode: using IndexedDB cohort cache & queued sync';
        setGateStatus(msg);
        batch.push({ stage: 'POLICY', message: msg });
        batch.push({
          stage: 'RECONSTRUCT',
          message: 'Personalized offer assembled locally from cached cohort baseline',
        });
        appendAudit(batch);
        return;
      }

      const token = await ensureMemoryToken();

      if (naiveMode) {
        const res = await fetch('/api/process', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(profile),
        });
        const data = (await res.json()) as { error?: string; violations?: string[] };
        const msg = `Naive Mode blocked (${res.status}): ${
          data.violations?.[0] || data.error || 'Rejected'
        }`;
        setGateStatus(msg);
        batch.push({ stage: 'GATE', message: msg });
        appendAudit(batch);
        return;
      }

      const wireBody = {
        ageBand: minimizedPayload.ageBand,
        incomeBand: minimizedPayload.incomeBand,
        cityTier: minimizedPayload.cityTier,
        dtiBucket: minimizedPayload.dtiBucket,
        tenureBand: minimizedPayload.tenureBand,
      };

      const res = await fetch('/api/process', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(wireBody),
      });

      if (res.status === 401) {
        memoryTokenRef.current = null;
        setMaskedToken(null);
        setGateStatus('Capability token expired — click Run again to refresh');
        appendAudit(batch);
        return;
      }

      if (!res.ok) {
        setGateStatus(`Server Gate returned ${res.status}`);
        batch.push({ stage: 'GATE', message: `Server Gate returned HTTP ${res.status}` });
        appendAudit(batch);
        return;
      }

      const cohort = (await res.json()) as CohortBenchmarkResponse;
      setServerCohort(cohort);
      const localCacheCopy: CohortBenchmarkResponse = { ...cohort, source: 'LOCAL_CACHE' };
      setCachedCohort(localCacheCopy);
      void saveCachedCohort(localCacheCopy);
      setGateStatus('200 OK — Minimized cohort benchmarks received & reconstructed locally');
      batch.push({
        stage: 'NETWORK',
        message: `Sent 5 generalized fields (${metrics.minimizedBytes}B, 0 PII) → received cohort ${cohort.cohortId}`,
      });
      batch.push({
        stage: 'RECONSTRUCT',
        message: 'Joined server cohort rates with exact local finances in browser',
      });
      appendAudit(batch);
    } catch {
      setGateStatus('Network unreachable — fell back to local cached cohort');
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
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900/70 backdrop-blur px-4 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-semibold tracking-tight">
                DataShadow Web
              </h1>
              <p className="text-xs text-slate-400">
                Zero-Trust Personal Data Architecture · SNH &apos;26 (03SNH-WD-03)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
            >
              <HelpCircle className="w-3.5 h-3.5 text-sky-400" />
              How to Verify
            </button>

            <button
              type="button"
              onClick={() => setNetworkState((n) => (n === 'online' ? 'offline' : 'online'))}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                networkState === 'online'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
              }`}
            >
              {networkState === 'online' ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {networkState === 'online' ? 'Online' : 'Simulated Offline'}
            </button>

            <button
              type="button"
              onClick={runFlow}
              disabled={isProcessing}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition disabled:opacity-50"
            >
              <Activity className="w-3.5 h-3.5" />
              {isProcessing ? 'Running...' : 'Run Zero-Trust Flow'}
            </button>
          </div>
        </div>
      </header>

      {/* Plain-English 4-Step Guided Strip */}
      <div className="border-b border-slate-800/80 bg-slate-900/40 px-4 py-2">
        <div className="max-w-7xl mx-auto grid grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] text-slate-300">
          <div>
            <span className="font-semibold text-emerald-400">1. Local Scan:</span> Private IDs stay
            on your device
          </div>
          <div>
            <span className="font-semibold text-sky-400">2. Minimize:</span> Only broad ranges leave
          </div>
          <div>
            <span className="font-semibold text-indigo-400">3. Cohort Lookup:</span> Server checks
            group rates (422 blocks PII)
          </div>
          <div>
            <span className="font-semibold text-amber-400">4. Reconstruct:</span> Personal offer
            built locally
          </div>
        </div>
      </div>

      {/* Mobile Tab Switcher */}
      <div className="md:hidden border-b border-slate-800 bg-slate-900/50 px-3 py-2 flex gap-2">
        {(['input', 'decisions', 'inspector'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMobileTab(tab)}
            className={`flex-1 py-2 px-2 rounded-md text-xs font-medium capitalize transition ${
              mobileTab === tab
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-slate-800/80 text-slate-300'
            }`}
          >
            {tab === 'input' ? 'Input' : tab === 'decisions' ? 'Decisions & Offer' : 'Inspector'}
          </button>
        ))}
      </div>

      {/* Main Responsive Split-Pane Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-3 sm:p-4 lg:p-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT PANEL: Input & Controls */}
        <section
          className={`xl:col-span-4 bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-4 ${
            mobileTab === 'input' ? 'block' : 'hidden md:block'
          }`}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">1. Applicant Profile (Local)</h2>
            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
              Synthetic Data
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {DEMO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setProfile(preset.profile)}
                className="text-xs px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPrivacyMode('balanced')}
              className={`p-2 rounded-lg border text-left text-xs transition ${
                privacyMode === 'balanced'
                  ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-200'
                  : 'border-slate-800 bg-slate-950/50 text-slate-400'
              }`}
            >
              <div className="font-semibold">Balanced Mode</div>
              <div className="text-[11px] opacity-80">Minimized cohort sync</div>
            </button>
            <button
              type="button"
              onClick={() => setPrivacyMode('max_privacy')}
              className={`p-2 rounded-lg border text-left text-xs transition ${
                privacyMode === 'max_privacy'
                  ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-200'
                  : 'border-slate-800 bg-slate-950/50 text-slate-400'
              }`}
            >
              <div className="font-semibold">Max Privacy</div>
              <div className="text-[11px] opacity-80">0 bytes leave browser</div>
            </button>
          </div>

          <label className="flex items-center justify-between p-2.5 rounded-lg border border-slate-800 bg-slate-950/60 text-xs cursor-pointer">
            <span className="text-slate-300">
              Naive Mode <span className="text-slate-500">(Demo: test 422 Gate)</span>
            </span>
            <input
              type="checkbox"
              checked={naiveMode}
              onChange={(e) => setNaiveMode(e.target.checked)}
              className="accent-rose-500"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400">Full Name (PII)</span>
              <input
                value={profile.fullName}
                onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Email (Regex PII)</span>
              <input
                value={profile.email}
                onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Phone (Regex PII)</span>
              <input
                value={profile.phone}
                onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">PAN (Regex PII)</span>
              <input
                value={profile.pan}
                onChange={(e) => setProfile({ ...profile, pan: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Aadhaar-like ID (Verhoeff)</span>
              <input
                value={profile.aadhaarId}
                onChange={(e) => setProfile({ ...profile, aadhaarId: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Card Number (Luhn)</span>
              <input
                value={profile.cardNumber}
                onChange={(e) => setProfile({ ...profile, cardNumber: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Monthly Income (₹)</span>
              <input
                type="number"
                value={profile.monthlyIncome}
                onChange={(e) =>
                  setProfile({ ...profile, monthlyIncome: Number(e.target.value) || 0 })
                }
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Existing EMI (₹)</span>
              <input
                type="number"
                value={profile.existingEmi}
                onChange={(e) =>
                  setProfile({ ...profile, existingEmi: Number(e.target.value) || 0 })
                }
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Age</span>
              <input
                type="number"
                value={profile.age}
                onChange={(e) => setProfile({ ...profile, age: Number(e.target.value) || 18 })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">City Tier</span>
              <select
                value={profile.cityTier}
                onChange={(e) =>
                  setProfile({ ...profile, cityTier: e.target.value as CityTier })
                }
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100"
              >
                <option value="Tier-1">Tier-1</option>
                <option value="Tier-2">Tier-2</option>
                <option value="Tier-3">Tier-3</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Requested Loan (₹)</span>
              <input
                type="number"
                value={profile.requestedLoan}
                onChange={(e) =>
                  setProfile({ ...profile, requestedLoan: Number(e.target.value) || 0 })
                }
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Tenure (Months)</span>
              <input
                type="number"
                value={profile.tenureMonths}
                onChange={(e) =>
                  setProfile({ ...profile, tenureMonths: Number(e.target.value) || 12 })
                }
                className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 text-slate-100"
              />
            </label>
          </div>
        </section>

        {/* CENTER PANEL: Classifier, Policy Decisions & Reconstructed Offer */}
        <section
          className={`xl:col-span-4 bg-slate-900/80 border border-slate-800 rounded-xl p-4 space-y-4 ${
            mobileTab === 'decisions' ? 'block' : 'hidden md:block'
          }`}
        >
          <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
            <Cpu className="w-4 h-4 text-emerald-400" />
            2. Classify, Route &amp; Reconstruct
          </h2>

          {/* Reconstructed Offer Card */}
          <div className="p-3.5 rounded-lg border border-emerald-500/30 bg-emerald-950/20 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                {reconstructedOffer.eligible ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                )}
                Reconstructed Locally
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                Cohort: {reconstructedOffer.cohortSource}
              </span>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">{reconstructedOffer.summary}</p>
            <div className="grid grid-cols-3 gap-2 pt-1 text-center">
              <div className="p-2 rounded bg-slate-950/70">
                <div className="text-[10px] text-slate-400">Max Loan</div>
                <div className="text-xs font-semibold">
                  ₹{reconstructedOffer.personalizedMaxLoan.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="p-2 rounded bg-slate-950/70">
                <div className="text-[10px] text-slate-400">Est. APR</div>
                <div className="text-xs font-semibold">{reconstructedOffer.estimatedApr}%</div>
              </div>
              <div className="p-2 rounded bg-slate-950/70">
                <div className="text-[10px] text-slate-400">Exact DTI</div>
                <div className="text-xs font-semibold">
                  {Math.round(reconstructedOffer.exactDtiRatio * 100)}%
                </div>
              </div>
            </div>
          </div>

          <FieldClassificationTable classifications={classifications} />

          {/* Operation Policy Decisions */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-300">Computation Routing</div>
            <div className="space-y-1.5">
              {policies.map((p) => (
                <div
                  key={p.operation}
                  className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800/80 flex items-start justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-slate-200">{p.label}</div>
                    <div className="text-[11px] text-slate-400">{p.reason}</div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-semibold ${
                      p.execution === 'LOCAL'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : p.execution === 'REMOTE'
                        ? 'bg-sky-500/15 text-sky-300'
                        : 'bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {p.execution}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* RIGHT PANEL: Zero-Trust Inspector */}
        <section
          className={`md:col-span-2 xl:col-span-4 bg-slate-900/80 border border-slate-800 rounded-xl p-4 ${
            mobileTab === 'inspector' ? 'block' : 'hidden md:block'
          }`}
        >
          <InspectorPanel
            profile={profile}
            minimizedPayload={minimizedPayload}
            metrics={metrics}
            policies={policies}
            willTransmitRemote={willTransmitRemote}
            gateStatus={gateStatus}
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

      <DevToolsGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
