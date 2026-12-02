import { useState } from 'react';
import {
  CloudOff,
  Database,
  Download,
  FileText,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { buildPrivacyReceipt, formatReceiptMarkdown } from '../engine/auditExport';
import type { QueuedCohortJob } from '../engine/offlineStore';
import type {
  ApplicantProfile,
  AuditEntry,
  MinimizationMetrics,
  MinimizedPayload,
  PolicyDecision,
} from '../engine/types';

type InspectorTab = 'diff' | 'audit' | 'queue' | 'security';

interface InspectorPanelProps {
  profile: ApplicantProfile;
  minimizedPayload: MinimizedPayload;
  metrics: MinimizationMetrics;
  policies: PolicyDecision[];
  willTransmitRemote: boolean;
  gateStatus: string;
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

export function InspectorPanel({
  profile,
  minimizedPayload,
  metrics,
  policies,
  willTransmitRemote,
  gateStatus,
  auditLog,
  queuedJobs,
  onFlushQueue,
  isOnline,
  maskedToken,
  usedWebWorker,
  workerDurationMs,
}: InspectorPanelProps) {
  const [tab, setTab] = useState<InspectorTab>('diff');

  const wireObject = willTransmitRemote
    ? {
        ageBand: minimizedPayload.ageBand,
        incomeBand: minimizedPayload.incomeBand,
        cityTier: minimizedPayload.cityTier,
        dtiBucket: minimizedPayload.dtiBucket,
        tenureBand: minimizedPayload.tenureBand,
      }
    : { status: '0 bytes transmitted (local execution only)' };

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
          <Lock className="w-4 h-4 text-sky-400" />
          3. Zero-Trust Inspector
        </h2>
        <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
          {usedWebWorker ? `Web Worker (${workerDurationMs}ms)` : `Local (${workerDurationMs}ms)`}
        </span>
      </div>

      {/* Live Metrics */}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
          <div className="text-[11px] text-slate-400">Bytes Saved</div>
          <div className="text-base font-bold text-emerald-400">{metrics.byteReductionPct}%</div>
        </div>
        <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
          <div className="text-[11px] text-slate-400">Fields Sent</div>
          <div className="text-base font-bold text-sky-400">
            {metrics.fieldsTransmitted}/{metrics.totalFields}
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
          <div className="text-[11px] text-slate-400">PII Blocked</div>
          <div className="text-base font-bold text-rose-400">{metrics.sensitiveFieldsBlocked}</div>
        </div>
      </div>

      <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs flex items-center gap-2">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
        <span className="text-slate-300">{gateStatus}</span>
      </div>

      {minimizedPayload.guardrailsApplied.length > 0 && (
        <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
          {minimizedPayload.guardrailsApplied[0]}
        </div>
      )}

      {/* Inspector Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-800 pb-2">
        {(
          [
            { id: 'diff', label: 'Payload', icon: FileText },
            { id: 'audit', label: `Audit (${auditLog.length})`, icon: ShieldAlert },
            { id: 'queue', label: `Queue (${queuedJobs.length})`, icon: CloudOff },
            { id: 'security', label: 'Token & DB', icon: KeyRound },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition ${
              tab === id
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'diff' && (
        <div className="space-y-3">
          <div className="space-y-1">
            <div className="text-[11px] font-medium text-emerald-300">
              DataShadow Wire Payload ({metrics.minimizedBytes} B — Sent to Server)
            </div>
            <pre className="p-2.5 rounded-lg bg-slate-950 border border-emerald-500/30 text-[11px] text-emerald-300 overflow-x-auto">
              {JSON.stringify(wireObject, null, 2)}
            </pre>
          </div>

          <div className="space-y-1">
            <div className="text-[11px] font-medium text-rose-300">
              Naive App Payload ({metrics.rawBytes} B — Blocked from Leaving)
            </div>
            <pre className="p-2.5 rounded-lg bg-slate-950 border border-rose-500/30 text-[11px] text-rose-300/90 overflow-x-auto max-h-44">
              {JSON.stringify(profile, null, 2)}
            </pre>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">Zero-PII Proof Receipt</span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const receipt = buildPrivacyReceipt(metrics, minimizedPayload, policies, auditLog);
                  downloadTextFile(
                    'datashadow-privacy-receipt.json',
                    JSON.stringify(receipt, null, 2),
                    'application/json'
                  );
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 border border-slate-700"
              >
                <Download className="w-3 h-3" />
                JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  const receipt = buildPrivacyReceipt(metrics, minimizedPayload, policies, auditLog);
                  downloadTextFile(
                    'datashadow-privacy-receipt.md',
                    formatReceiptMarkdown(receipt),
                    'text/markdown'
                  );
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 border border-slate-700"
              >
                <Download className="w-3 h-3" />
                MD
              </button>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
          {auditLog.length === 0 ? (
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-400">
              Click <strong>Run Zero-Trust Flow</strong> to record live security events.
            </div>
          ) : (
            auditLog.map((entry, idx) => (
              <div
                key={`${entry.timestamp}-${idx}`}
                className="p-2 rounded-lg bg-slate-950 border border-slate-800 text-[11px] flex items-start gap-2"
              >
                <span className="font-mono text-slate-500 shrink-0">{entry.timestamp}</span>
                <span className="px-1.5 py-0.2 rounded bg-slate-800 text-sky-300 font-semibold shrink-0">
                  {entry.stage}
                </span>
                <span className="text-slate-300">{entry.message}</span>
              </div>
            ))
          )}
          </div>
        </div>
      )}

      {tab === 'queue' && (
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-300 font-medium">IndexedDB Offline Sync Queue</span>
            <button
              type="button"
              onClick={onFlushQueue}
              disabled={!isOnline || queuedJobs.length === 0}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40 disabled:opacity-40"
            >
              <RefreshCw className="w-3 h-3" />
              Sync Now
            </button>
          </div>
          {queuedJobs.length === 0 ? (
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-slate-400">
              No pending operations. Switch to <strong>Simulated Offline</strong> and run a flow to
              queue a minimized cohort lookup in IndexedDB.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {queuedJobs.map((job) => (
                <div
                  key={job.id}
                  className="p-2.5 rounded-lg bg-slate-950 border border-amber-500/30 text-[11px] space-y-1"
                >
                  <div className="flex justify-between text-amber-300 font-medium">
                    <span>Queued Cohort Sync</span>
                    <span>{job.createdAt}</span>
                  </div>
                  <div className="font-mono text-slate-300 truncate">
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
          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
            <div className="font-semibold text-slate-200 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-emerald-400" />
              Capability-Based Authorization (In-Memory)
            </div>
            <p className="text-[11px] text-slate-400">
              Short-lived HMAC capability token (not user authentication). Kept in memory only—never{' '}
              <code>localStorage</code>—with scopes <code>cohort:read</code> &amp;{' '}
              <code>process:minimized</code>.
            </p>
            <div className="font-mono text-[11px] text-emerald-300 pt-1">
              {maskedToken ?? 'Not requested yet (runs on first remote sync)'}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
            <div className="font-semibold text-slate-200 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-sky-400" />
              Zero-Trust Database Split &amp; Limits
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              <strong>Server:</strong> Read-only <code>cohortBenchmarks.json</code> (zero PII
              tables), 16KB payload cap, best-effort per-instance rate limiting.{' '}
              <strong>Client:</strong> IndexedDB stores cached cohort baselines, offline sync
              queue, and local audit history.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
