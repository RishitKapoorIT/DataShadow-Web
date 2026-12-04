import { useEffect } from 'react';
import { CheckCircle2, Eye, HelpCircle, ShieldCheck, X } from 'lucide-react';

interface DevToolsGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function DevToolsGuideModal({ open, onClose }: DevToolsGuideModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
    >
      <div className="bg-surface border border-hairline rounded-card max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-card bg-forest/10 text-forest">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 id="guide-modal-title" className="font-serif text-xl font-medium text-ink">
                How DataShadow Works &amp; How to Verify
              </h2>
              <p className="text-xs text-muted">
                Plain-English guide to verifying zero raw personal data leaves your browser
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="p-1.5 rounded-card text-muted hover:text-ink hover:bg-paper"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-card bg-paper border border-hairline space-y-1">
            <div className="font-semibold text-forest">1. Scanned on your device</div>
            <p className="text-muted leading-relaxed">
              A background Web Worker detects your name, PAN, Aadhaar, card number, and exact
              salary and locks them on your device.
            </p>
          </div>
          <div className="p-3.5 rounded-card bg-paper border border-hairline space-y-1">
            <div className="font-semibold text-clay">2. Only broad ranges leave</div>
            <p className="text-muted leading-relaxed">
              Instead of sending exact figures, your browser sends 5 broad bands. Rare combinations
              are widened automatically.
            </p>
          </div>
          <div className="p-3.5 rounded-card bg-paper border border-hairline space-y-1">
            <div className="font-semibold text-ink">3. Server checks group averages</div>
            <p className="text-muted leading-relaxed">
              The server holds only a read-only cohort dataset (zero user tables) and rejects any
              raw personal data with HTTP 422.
            </p>
          </div>
          <div className="p-3.5 rounded-card bg-paper border border-hairline space-y-1">
            <div className="font-semibold text-forest">4. Rebuilt locally for you</div>
            <p className="text-muted leading-relaxed">
              Your browser combines the group rate with your exact local salary to show your
              personal offer.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-card bg-forest/[0.04] border border-forest/25 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-forest">
            <Eye className="w-4 h-4" />
            Verify Yourself in Browser DevTools (10 Seconds)
          </div>
          <ol className="text-xs text-ink space-y-1.5 list-decimal list-inside">
            <li>
              Press{' '}
              <kbd className="font-mono px-1.5 py-0.5 rounded bg-surface border border-hairline">
                F12
              </kbd>{' '}
              and open the <strong>Network</strong> tab.
            </li>
            <li>
              Filter by <strong>Fetch/XHR</strong>, then click{' '}
              <strong>Check my eligibility →</strong>.
            </li>
            <li>
              Click the <code className="font-mono text-clay">process</code> request and open its{' '}
              <strong>Payload</strong> tab.
            </li>
            <li>
              Confirm only 5 broad bands appear—never your name, PAN, Aadhaar, card, or exact
              income.
            </li>
          </ol>
          <div className="pt-1 flex items-center gap-2 text-[11px] text-forest">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              Want negative proof? Turn on <strong>Show what a typical site would send</strong> and
              run again—the server returns <strong>422 Rejected</strong>.
            </span>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-card text-xs font-semibold bg-ink hover:bg-ink/90 text-surface transition"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
