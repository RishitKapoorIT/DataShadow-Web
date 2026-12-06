import { useState } from 'react';
import { ChevronDown, ChevronUp, Download, Eye, EyeOff, Lock, RefreshCw } from 'lucide-react';
import { buildPrivacyReceipt, formatReceiptMarkdown } from '../engine/auditExport';
import type { QueuedCohortJob } from '../engine/offlineStore';
import type {
  ApplicantProfile,
  AuditEntry,
  FieldClassification,
  MinimizationMetrics,
  MinimizedPayload,
  PolicyDecision,
} from '../engine/types';
import { FieldClassificationTable } from './FieldClassificationTable';

type TechTab = 'diff' | 'classifier' | 'audit' | 'queue' | 'security';

interface InspectorPanelProps {
  profile: ApplicantProfile;
  minimizedPayload: MinimizedPayload;
  metrics: MinimizationMetrics;
  classifications: FieldClassification[];
  policies: PolicyDecision[];
  willTransmitRemote: boolean;
  hasExecuted: boolean;
  lastHttpStatus: number | null;
  rawPiiAttempted: boolean;
  gateStatus: string;
  gateBlocked: boolean;
  auditLog: AuditEntry[];
  queuedJobs: QueuedCohortJob[];
  onFlushQueue: () => void;
  isOnline: boolean;
  maskedToken: string | null;
  usedWebWorker: boolean;
  workerDurationMs: number;
}

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function maskProfileForDisplay(profile: ApplicantProfile): Record<string, string | number> {
  const maskStr = (val: string, keepEnd = 2) => {
    if (!val) return '';
    if (val.length <= keepEnd) return '••••';
    return `${'•'.repeat(Math.min(8, val.length - keepEnd))}${val.slice(-keepEnd)}`;
  };
  return {
    fullName: maskStr(profile.fullName, 1),
    email: maskStr(profile.email, 4),
    phone: maskStr(profile.phone, 2),
    pan: maskStr(profile.pan, 2),
    aadhaarId: maskStr(profile.aadhaarId, 4),
    cardNumber: maskStr(profile.cardNumber, 4),
    age: profile.age,
    cityTier: profile.cityTier,
    monthlyIncome: profile.monthlyIncome,
    existingEmi: profile.existingEmi,
    requestedLoan: profile.requestedLoan,
    tenureMonths: profile.tenureMonths,
  };
}

const STAYED_LOCAL = [
  'Full name',
  'Email & phone',
  'PAN & Aadhaar ID',
  'Card number',
  'Exact income & EMI',
  'Requested loan',
];

export function InspectorPanel({
  profile,
  minimizedPayload,
  metrics,
  classifications,
  policies,
  willTransmitRemote,
  hasExecuted,
  lastHttpStatus,
  rawPiiAttempted,
  gateStatus,
  gateBlocked,
  auditLog,
  queuedJobs,
  onFlushQueue,
  isOnline,
  maskedToken,
  usedWebWorker,
  workerDurationMs,
}: InspectorPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [revealRaw, setRevealRaw] = useState(false);
  const [tab, setTab] = useState<TechTab>('diff');

  const wireObject = willTransmitRemote
    ? {
        ageBand: minimizedPayload.ageBand,
        incomeBand: minimizedPayload.incomeBand,
        cityTier: minimizedPayload.cityTier,
        dtiBucket: minimizedPayload.dtiBucket,
        tenureBand: minimizedPayload.tenureBand,
      }
    : { status: '0 bytes transmitted (local execution only)' };

  const transmittedRows = [
    { label: 'Age range', value: minimizedPayload.ageBand },
    { label: 'Income range', value: minimizedPayload.incomeBand },
    { label: 'City tier', value: minimizedPayload.cityTier },
    { label: 'Debt-to-income', value: minimizedPayload.dtiBucket },
    { label: 'Tenure', value: minimizedPayload.tenureBand },
  ];

  const wireHeading = !hasExecuted || !willTransmitRemote
    ? `Prepared payload (${metrics.minimizedBytes} B — not sent yet)`
    : gateBlocked
    ? `Attempted test payload (POST /api/process · HTTP ${lastHttpStatus ?? 422} Rejected)`
    : `Transmitted payload (${metrics.minimizedBytes} B · POST /api/process · HTTP ${lastHttpStatus ?? 200})`;

  return (
    <div className="space-y-5">
      {/* 3 Headline Numbers */}
      <div className="bg-surface border border-hairline rounded-card p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-lg font-medium text-ink">Privacy Ledger</h3>
          <span
            className={`font-mono text-[11px] px-2 py-0.5 rounded border ${
              gateBlocked
                ? 'border-crimson/40 text-crimson bg-crimson/5'
                : lastHttpStatus === 200
                ? 'border-forest/30 text-forest bg-forest/5'
                : 'border-hairline text-muted bg-paper'
            }`}
          >
            {gateBlocked
              ? `HTTP ${lastHttpStatus ?? 422} Blocked`
              : lastHttpStatus === 200
              ? 'HTTP 200 Verified'
              : 'Gate Ready'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3 border-y border-hairline py-3.5">
          <div>
            <div className="font-serif text-2xl sm:text-3xl font-medium text-ink">
              {rawPiiAttempted && gateBlocked ? metrics.totalFields : metrics.fieldsTransmitted}
              <span className="text-base text-muted">/{metrics.totalFields}</span>
            </div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
              {rawPiiAttempted && gateBlocked
                ? 'Fields attempted (0 accepted)'
                : hasExecuted && willTransmitRemote
                ? 'Fields transmitted'
                : 'Fields prepared'}
            </div>
          </div>
          <div>
            <div
              className={`font-serif text-2xl sm:text-3xl font-medium ${
                rawPiiAttempted && gateBlocked ? 'text-crimson' : 'text-forest'
              }`}
            >
              {rawPiiAttempted && gateBlocked ? '0%' : `${metrics.byteReductionPct}%`}
            </div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
              {rawPiiAttempted && gateBlocked ? 'Fewer bytes attempted' : 'Fewer bytes'}
            </div>
          </div>
          <div>
            <div
              className={`font-serif text-2xl sm:text-3xl font-medium ${
                gateBlocked ? 'text-crimson' : 'text-ink'
              }`}
            >
              0
            </div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
              {rawPiiAttempted && gateBlocked
                ? `Raw PII accepted (${metrics.sensitiveFieldsBlocked} blocked)`
                : rawPiiAttempted
                ? 'Raw PII accepted'
                : 'Raw PII sent'}
            </div>
          </div>
        </div>

        {/* Plain-English Two-Column Ledger */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-clay">
              {rawPiiAttempted && gateBlocked
                ? `Attempted raw test (${lastHttpStatus ?? 422} Rejected)`
                : willTransmitRemote
                ? hasExecuted
                  ? 'Shared with server'
                  : 'Prepared for server'
                : 'Not shared (local only)'}
            </div>
            <ul className="space-y-1.5">
              {transmittedRows.map((row) => (
                <li
                  key={row.label}
                  className="flex items-center justify-between py-1 border-b border-hairline/70"
                >
                  <span className="text-muted">{row.label}</span>
                  <span className="font-mono text-ink">
                    {willTransmitRemote ? row.value : '—'}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-forest">
              Kept on this device
            </div>
            <ul className="space-y-1.5">
              {STAYED_LOCAL.map((item) => (
                <li
                  key={item}
                  className="flex items-center justify-between py-1 border-b border-hairline/70"
                >
                  <span className="text-ink">{item}</span>
                  <Lock className="w-3 h-3 text-forest shrink-0" />
                </li>
              ))}
            </ul>
          </div>
        </div>

        <p role="status" aria-live="polite" className="text-xs text-muted">
          {gateStatus}
        </p>

        {minimizedPayload.guardrailsApplied.length > 0 && (
          <div className="p-2.5 rounded-card bg-paper border border-hairline text-xs text-ink">
            {minimizedPayload.guardrailsApplied[0]}
          </div>
        )}

        {/* Progressive Disclosure Toggle */}
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink hover:text-forest transition"
        >
          {expanded ? 'Hide technical details' : 'View technical details'}
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {/* Collapsible Technical Proof */}
      {expanded && (
        <div className="bg-surface border border-hairline rounded-card p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
              Technical Proof
            </span>
            <span className="font-mono text-[11px] text-muted">
              {usedWebWorker ? `Web Worker (${workerDurationMs}ms)` : `Local (${workerDurationMs}ms)`}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5 border-b border-hairline pb-2.5">
            {(
              [
                { id: 'diff', label: 'Payload Diff' },
                { id: 'classifier', label: 'Classifier' },
                { id: 'audit', label: `Audit (${auditLog.length})` },
                { id: 'queue', label: `Queue (${queuedJobs.length})` },
                { id: 'security', label: 'Token & DB' },
              ] as const
            ).map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-2.5 py-1 rounded-card text-xs font-medium border transition ${
                  tab === id
                    ? 'bg-ink text-surface border-ink'
                    : 'bg-paper text-muted hover:text-ink border-hairline'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'diff' && (
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="font-mono text-[11px] text-clay">{wireHeading}</div>
                <pre className="p-3 rounded-card bg-paper border border-hairline font-mono text-[11px] text-ink overflow-x-auto">
                  {JSON.stringify(wireObject, null, 2)}
                </pre>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-forest">
                    Raw Local Profile ({metrics.rawBytes} B — Masked by default)
                  </span>
                  <button
                    type="button"
                    onClick={() => setRevealRaw((r) => !r)}
                    className="inline-flex items-center gap-1 font-mono text-[10px] px-2 py-0.5 rounded bg-paper border border-hairline text-muted hover:text-ink"
                  >
                    {revealRaw ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {revealRaw ? 'Mask values' : 'Reveal synthetic'}
                  </button>
                </div>
                <pre className="p-3 rounded-card bg-paper border border-hairline font-mono text-[11px] text-muted overflow-x-auto max-h-44">
                  {JSON.stringify(revealRaw ? profile : maskProfileForDisplay(profile), null, 2)}
                </pre>
              </div>
            </div>
          )}

          {tab === 'classifier' && (
            <FieldClassificationTable classifications={classifications} />
          )}

          {tab === 'audit' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-muted">
                  Export Zero-PII Proof Receipt
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const receipt = buildPrivacyReceipt(
                        metrics,
                        minimizedPayload,
                        policies,
                        auditLog
                      );
                      downloadTextFile(
                        'datashadow-privacy-receipt.json',
                        JSON.stringify(receipt, null, 2),
                        'application/json'
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-card bg-paper hover:bg-peach text-[11px] text-ink border border-hairline"
                  >
                    <Download className="w-3 h-3" />
                    JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const receipt = buildPrivacyReceipt(
                        metrics,
                        minimizedPayload,
                        policies,
                        auditLog
                      );
                      downloadTextFile(
                        'datashadow-privacy-receipt.md',
                        formatReceiptMarkdown(receipt),
                        'text/markdown'
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-card bg-paper hover:bg-peach text-[11px] text-ink border border-hairline"
                  >
                    <Download className="w-3 h-3" />
                    MD
                  </button>
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto space-y-1.5">
                {auditLog.length === 0 ? (
                  <div className="p-3 rounded-card bg-paper border border-hairline text-xs text-muted">
                    Click <strong>Check my eligibility →</strong> to record live events.
                  </div>
                ) : (
                  auditLog.map((entry, idx) => (
                    <div
                      key={`${entry.timestamp}-${idx}`}
                      className="p-2 rounded-card bg-paper border border-hairline text-[11px] flex items-start gap-2"
                    >
                      <span className="font-mono text-muted shrink-0">{entry.timestamp}</span>
                      <span className="font-mono px-1.5 py-0.2 rounded bg-surface border border-hairline text-ink shrink-0">
                        {entry.stage}
                      </span>
                      <span className="text-ink">{entry.message}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'queue' && (
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-medium text-ink">IndexedDB Offline Sync Queue</span>
                <button
                  type="button"
                  onClick={onFlushQueue}
                  disabled={!isOnline || queuedJobs.length === 0}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-card bg-paper text-ink border border-hairline disabled:opacity-40"
                >
                  <RefreshCw className="w-3 h-3" />
                  Sync Now
                </button>
              </div>
              {queuedJobs.length === 0 ? (
                <div className="p-3 rounded-card bg-paper border border-hairline text-muted">
                  No pending operations. Switch to <strong>Offline</strong> and check eligibility to
                  queue a minimized lookup in IndexedDB.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {queuedJobs.map((job) => (
                    <div
                      key={job.id}
                      className="p-2.5 rounded-card bg-paper border border-hairline text-[11px] space-y-1"
                    >
                      <div className="flex justify-between font-mono text-ink">
                        <span>Queued Cohort Sync</span>
                        <span className="text-muted">{job.createdAt}</span>
                      </div>
                      <div className="font-mono text-muted truncate">
                        {JSON.stringify(job.wirePayload)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'security' && (
            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-card bg-paper border border-hairline space-y-1">
                <div className="font-semibold text-ink">
                  Capability-Based Authorization (In-Memory)
                </div>
                <p className="text-[11px] text-muted">
                  Short-lived HMAC capability token (not user authentication). Kept in memory only—
                  never <code className="font-mono">localStorage</code>—with scopes{' '}
                  <code className="font-mono">cohort:read</code> &amp;{' '}
                  <code className="font-mono">process:minimized</code>.
                </p>
                <div className="font-mono text-[11px] text-forest pt-1">
                  {maskedToken ?? 'Not requested yet (runs on first remote sync)'}
                </div>
              </div>

              <div className="p-3 rounded-card bg-paper border border-hairline space-y-1">
                <div className="font-semibold text-ink">Zero-Trust Database Split &amp; Limits</div>
                <p className="text-[11px] text-muted leading-relaxed">
                  <strong>Server:</strong> Read-only{' '}
                  <code className="font-mono">cohortBenchmarks.json</code> (zero PII tables), 16KB
                  payload cap, best-effort per-instance rate limiting. <strong>Client:</strong>{' '}
                  IndexedDB stores cached cohort baselines, offline sync queue, and local audit
                  history.
                </p>
              </div>
            </div>
          )}
        </div>
      )}
      
    </div>
  );
}
