import { ArrowRight, Lock, ShieldAlert } from 'lucide-react';
import type { MinimizedPayload, NetworkState, PolicyDecision, PrivacyMode } from '../engine/types';

interface BoundaryHeroProps {
  minimizedPayload: MinimizedPayload;
  privacyMode: PrivacyMode;
  networkState: NetworkState;
  naiveMode: boolean;
  gateBlocked: boolean;
  runCount: number;
  policies: PolicyDecision[];
}

const LOCAL_CHIPS = [
  'Full name',
  'Email',
  'Phone',
  'PAN',
  'Aadhaar ID',
  'Card no.',
  'Exact income',
  'Existing EMI',
  'Loan amount',
  'Age',
  'City tier',
  'Tenure',
];

export function BoundaryHero({
  minimizedPayload,
  privacyMode,
  networkState,
  naiveMode,
  gateBlocked,
  runCount,
  policies,
}: BoundaryHeroProps) {
  const transmitsRemote = privacyMode === 'balanced' && networkState === 'online';
  const bandChips = [
    { key: 'ageBand', val: minimizedPayload.ageBand },
    { key: 'incomeBand', val: minimizedPayload.incomeBand },
    { key: 'cityTier', val: minimizedPayload.cityTier },
    { key: 'dtiBucket', val: minimizedPayload.dtiBucket },
    { key: 'tenureBand', val: minimizedPayload.tenureBand },
  ];

  const cohortPolicy = policies.find((p) => p.operation === 'cohort_benchmarking');
  const pipelineStages = [
    { id: '01', label: 'SCAN', state: 'done' as const },
    { id: '02', label: 'MINIMIZE', state: 'done' as const },
    {
      id: '03',
      label: '422 GATE',
      state: gateBlocked ? ('blocked' as const) : transmitsRemote ? ('boundary' as const) : ('cached' as const),
    },
    {
      id: '04',
      label: 'COHORT',
      state:
        cohortPolicy?.execution === 'REMOTE'
          ? ('boundary' as const)
          : ('cached' as const),
    },
    { id: '05', label: 'RECONSTRUCT', state: 'done' as const },
  ];

  return (
    <section className="bg-peach/65 border-b border-hairline">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-7 sm:py-9 space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
            Zero-Trust Personal Data Architecture · SNH &apos;26
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-medium tracking-tight text-ink leading-[1.15]">
            Your financial decision.
            <br />
            Your data stays yours.
          </h2>
          <p className="text-sm sm:text-base text-muted leading-relaxed">
            Sensitive identity and exact financial numbers stay on your device. Only broad,
            non-identifying ranges cross the boundary.
          </p>
        </div>

        {/* Signature Boundary Diagram */}
        <div className="bg-surface border border-hairline rounded-card p-4 sm:p-5">
          <div className="grid grid-cols-1 md:grid-cols-11 gap-4 items-center">
            {/* Left Box: On This Device */}
            <div className="md:col-span-5 rounded-card border border-forest/25 bg-forest/[0.03] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-wider text-forest font-medium flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  On this device (12 fields)
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {LOCAL_CHIPS.map((chip) => (
                  <span
                    key={chip}
                    className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface border border-hairline text-ink"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </div>

            {/* Center: Dashed Boundary */}
            <div className="md:col-span-1 flex md:flex-col items-center justify-center gap-1.5 py-1">
              <div className="h-px w-full md:w-px md:h-8 border-t md:border-t-0 md:border-l border-dashed border-muted/50" />
              <span className="font-mono text-[10px] uppercase tracking-widest text-muted px-1.5 py-0.5 bg-paper border border-hairline rounded flex items-center gap-1">
                <ArrowRight className="w-3 h-3 text-clay" />
                <span className="md:hidden">Boundary</span>
              </span>
              <div className="h-px w-full md:w-px md:h-8 border-t md:border-t-0 md:border-l border-dashed border-muted/50" />
            </div>

            {/* Right Box: Sent to Server */}
            <div
              key={runCount}
              className={`md:col-span-5 rounded-card border p-3.5 space-y-2.5 animate-boundary-cross ${
                gateBlocked
                  ? 'border-crimson/40 bg-crimson/[0.04]'
                  : transmitsRemote
                  ? 'border-clay/30 bg-clay/[0.03]'
                  : 'border-hairline bg-paper'
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`font-mono text-[11px] uppercase tracking-wider font-medium flex items-center gap-1.5 ${
                    gateBlocked
                      ? 'text-crimson'
                      : transmitsRemote
                      ? 'text-clay'
                      : 'text-muted'
                  }`}
                >
                  {gateBlocked && <ShieldAlert className="w-3.5 h-3.5" />}
                  {gateBlocked
                    ? 'Server Gate: 422 Blocked'
                    : transmitsRemote
                    ? naiveMode
                      ? 'Typical site (Demo: 12 fields)'
                      : 'Sent to server (5 bands)'
                    : 'Sent to server (0 bytes)'}
                </span>
              </div>

              {gateBlocked ? (
                <p className="text-xs text-crimson leading-relaxed">
                  The server refused this request because it contained raw personal data instead of
                  generalized bands.
                </p>
              ) : transmitsRemote ? (
                <div className="flex flex-wrap gap-1.5">
                  {bandChips.map((b) => (
                    <span
                      key={b.key}
                      className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface border border-clay/30 text-clay"
                    >
                      {b.key}: {b.val}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted leading-relaxed">
                  {privacyMode === 'max_privacy'
                    ? 'Maximum Privacy active — calculation stays 100% on your device.'
                    : 'Offline — using your cached cohort baseline locally.'}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* 5-Dot Pipeline Row */}
        <div
          aria-label="Zero-trust execution pipeline"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1"
        >
          {pipelineStages.map((stage, idx) => (
            <div key={stage.id} className="flex items-center gap-2 flex-1">
              <span
                className={`w-2.5 h-2.5 rounded-full shrink-0 border ${
                  stage.state === 'blocked'
                    ? 'bg-crimson border-crimson'
                    : stage.state === 'boundary'
                    ? 'bg-clay border-clay'
                    : stage.state === 'cached'
                    ? 'bg-paper border-muted'
                    : 'bg-ink border-ink'
                }`}
              />
              <span className="font-mono text-[11px] tracking-wider text-ink whitespace-nowrap">
                <span className="text-muted mr-1">{stage.id}</span>
                {stage.label}
              </span>
              {idx < pipelineStages.length - 1 && (
                <div className="hidden sm:block flex-1 h-px bg-hairline mx-1" />
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
