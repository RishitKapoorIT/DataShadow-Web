import { CheckCircle2, Eye, HelpCircle, ShieldCheck, X } from 'lucide-react';

interface DevToolsGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function DevToolsGuideModal({ open, onClose }: DevToolsGuideModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/15 text-emerald-400">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 id="guide-modal-title" className="text-base sm:text-lg font-semibold text-slate-100">
                How DataShadow Works (Plain-English Guide)
              </h2>
              <p className="text-xs text-slate-400">
                No jargon — how we prove your private data never leaves your device
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4-Step Non-Techie Explanation */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
            <div className="font-semibold text-emerald-300">1. Locked on Your Device</div>
            <p className="text-slate-300 leading-relaxed">
              Your browser scans for private info (Name, PAN, Aadhaar, Card, exact salary) using a
              background Web Worker and locks it locally.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
            <div className="font-semibold text-sky-300">2. Only Broad Ranges Leave</div>
            <p className="text-slate-300 leading-relaxed">
              Instead of sending &ldquo;₹95,000/mo&rdquo;, your browser sends &ldquo;80k–150k&rdquo;.
              Rare age + income combos are automatically widened (K-Anonymity).
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
            <div className="font-semibold text-indigo-300">3. Server Checks Group Averages</div>
            <p className="text-slate-300 leading-relaxed">
              The server only holds a read-only loan cohort dataset (zero user tables). If raw PII
              ever arrives, the server blocks it with HTTP 422.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
            <div className="font-semibold text-amber-300">4. Built Locally for You</div>
            <p className="text-slate-300 leading-relaxed">
              Your browser combines the server&apos;s group rate with your exact local salary to
              calculate your personal loan offer—without the server knowing who you are.
            </p>
          </div>
        </div>

        {/* 10-Second DevTools Proof */}
        <div className="p-4 rounded-xl bg-emerald-950/25 border border-emerald-500/30 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
            <Eye className="w-4 h-4" />
            How to Verify Yourself in Browser DevTools (10 Seconds)
          </div>
          <ol className="text-xs text-slate-200 space-y-1.5 list-decimal list-inside">
            <li>
              Press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700">F12</kbd>{' '}
              (or right-click → Inspect) and open the <strong>Network</strong> tab.
            </li>
            <li>
              Filter by <strong>Fetch/XHR</strong>, then click <strong>Run Zero-Trust Flow</strong>.
            </li>
            <li>
              Click the <code className="text-emerald-300">process</code> request and open its{' '}
              <strong>Payload</strong> tab.
            </li>
            <li>
              Confirm only 5 broad ranges appear—your Name, PAN, Aadhaar, Card, and exact salary are
              not in the request.
            </li>
          </ol>
          <div className="pt-1 flex items-center gap-2 text-[11px] text-emerald-200/90">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              Want negative proof? Turn on <strong>Naive Mode</strong> and run again—the server
              returns <strong>422 Rejected</strong>.
            </span>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
