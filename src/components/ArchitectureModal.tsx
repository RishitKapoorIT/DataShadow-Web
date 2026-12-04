import { useEffect } from 'react';
import { ArrowRight, CheckCircle2, Layers, Lock, Server, ShieldAlert, X } from 'lucide-react';

interface ArchitectureModalProps {
  open: boolean;
  onClose: () => void;
}

export function ArchitectureModal({ open, onClose }: ArchitectureModalProps) {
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
      aria-labelledby="arch-modal-title"
    >
      <div className="bg-surface border border-hairline rounded-card max-w-3xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-card bg-paper border border-hairline text-ink">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h2 id="arch-modal-title" className="font-serif text-xl font-medium text-ink">
                Architecture &amp; Threat Model
              </h2>
              <p className="text-xs text-muted">
                Three-zone zero-trust split and explicit security boundaries
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close architecture modal"
            className="p-1.5 rounded-card text-muted hover:text-ink hover:bg-paper"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Zone Architecture Flow */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3.5 rounded-card bg-forest/[0.04] border border-forest/25 space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-forest flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              Zone 1 · Browser &amp; Worker
            </div>
            <ul className="space-y-1 text-ink">
              <li>• Cross-field Luhn, Verhoeff &amp; Regex scan</li>
              <li>• Exact DTI &amp; affordability math</li>
              <li>• Generalization + widening heuristic</li>
              <li>• IndexedDB cache &amp; offline queue</li>
            </ul>
          </div>

          <div className="p-3.5 rounded-card bg-clay/[0.04] border border-clay/25 space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-clay flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5" />
              Zone 2 · 422 Server Gate
            </div>
            <ul className="space-y-1 text-ink">
              <li>• HMAC capability token check</li>
              <li>• 16KB hard payload cap (413)</li>
              <li>• Strict 5-key allowlist &amp; PII scan (422)</li>
              <li>• Read-only cohort lookup (0 PII stored)</li>
            </ul>
          </div>

          <div className="p-3.5 rounded-card bg-forest/[0.04] border border-forest/25 space-y-2">
            <div className="font-mono text-[10px] uppercase tracking-wider text-forest flex items-center gap-1.5">
              <ArrowRight className="w-3.5 h-3.5" />
              Zone 3 · Local Rebuild
            </div>
            <ul className="space-y-1 text-ink">
              <li>• Receives generalized cohort rates</li>
              <li>• Re-joins with exact local income/EMI</li>
              <li>• Computes personalized offer &amp; APR</li>
              <li>• Exports zero-PII audit receipt</li>
            </ul>
          </div>
        </div>

        {/* Zero-Trust Principles */}
        <div className="p-4 rounded-card bg-paper border border-hairline space-y-2 text-xs">
          <div className="font-mono text-[10px] uppercase tracking-wider text-muted">
            Zero-Trust Alignment
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <div className="font-semibold text-ink">Verify explicitly</div>
              <p className="text-muted mt-0.5">
                Server never trusts the client; every request is checked against a strict schema and
                PII gate.
              </p>
            </div>
            <div>
              <div className="font-semibold text-ink">Least privilege</div>
              <p className="text-muted mt-0.5">
                Short-lived capability tokens authorize only cohort lookups—zero user identity.
              </p>
            </div>
            <div>
              <div className="font-semibold text-ink">Assume breach</div>
              <p className="text-muted mt-0.5">
                Zero PII tables and metadata-only server logs mean a server breach leaks no raw user
                data.
              </p>
            </div>
          </div>
        </div>

        {/* Honest Threat Model & Limits */}
        <div className="p-4 rounded-card bg-surface border border-hairline space-y-2 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-ink">
            <ShieldAlert className="w-4 h-4 text-clay" />
            Threat Model &amp; Known Limitations
          </div>
          <ul className="space-y-1.5 text-muted list-disc list-inside">
            <li>
              <strong className="text-ink">Trusted client device:</strong> Protects against
              unnecessary server exposure and server breaches, not a compromised device or malicious
              browser extension.
            </li>
            <li>
              <strong className="text-ink">Pattern &amp; heuristic limits:</strong> The 422 gate
              blocks known raw-PII patterns and disallowed keys, and bucket widening is a
              rare-combination heuristic rather than a mathematical <em>k</em>-anonymity guarantee.
            </li>
            <li>
              <strong className="text-ink">Best-effort rate limiting:</strong> In-memory per-IP
              throttling on serverless functions applies per active instance.
            </li>
            <li>
              <strong className="text-ink">Synthetic data only:</strong> Demo presets and cohort
              benchmarks are synthetic.
            </li>
          </ul>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-card text-xs font-semibold bg-ink hover:bg-ink/90 text-surface transition"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
