import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

export type StageOutcome =
  | 'LOCAL'
  | 'REMOTE'
  | 'LOCAL_CACHED'
  | 'QUEUED'
  | 'BLOCKED'
  | 'SKIPPED'
  | 'READY';

export interface ExecutionStage {
  id: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  outcome: StageOutcome;
  durationMs?: number;
  details: {
    operation: string;
    inputSummary: string;
    sensitivity: string;
    executionLocation: string;
    outputSummary: string;
  };
}

interface ExecutionObservatoryProps {
  stages: ExecutionStage[];
  hasExecuted: boolean;
}

function outcomeBadgeClass(outcome: StageOutcome): string {
  switch (outcome) {
    case 'LOCAL':
      return 'border-forest/30 bg-forest/5 text-forest';
    case 'REMOTE':
      return 'border-clay/30 bg-clay/5 text-clay';
    case 'BLOCKED':
      return 'border-crimson/40 bg-crimson/5 text-crimson';
    case 'LOCAL_CACHED':
    case 'QUEUED':
    case 'SKIPPED':
    case 'READY':
      return 'border-hairline bg-paper text-muted';
  }
}

export function ExecutionObservatory({ stages, hasExecuted }: ExecutionObservatoryProps) {
  const [openStageId, setOpenStageId] = useState<string | null>(null);

  return (
    <div className="bg-surface border border-hairline rounded-card p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-serif text-lg font-medium text-ink">Live execution</h3>
          <p className="text-xs text-muted">
            {hasExecuted
              ? 'Click any stage to inspect operation placement and transformation.'
              : 'Click Check my eligibility to watch each operation route live.'}
          </p>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-paper border border-hairline text-muted">
          {hasExecuted ? 'Observed' : 'Idle'}
        </span>
      </div>

      <div className="divide-y divide-hairline border border-hairline rounded-card bg-surface">
        {stages.map((stage) => {
          const isOpen = openStageId === stage.id;
          return (
            <div key={stage.id} className="text-xs">
              <button
                type="button"
                onClick={() => setOpenStageId(isOpen ? null : stage.id)}
                aria-expanded={isOpen}
                className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-paper/70 transition"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-muted shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-muted shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-medium text-ink flex items-center gap-1.5">
                      <span className="font-mono text-[10px] text-muted">{stage.id}</span>
                      <span className="truncate">{stage.title}</span>
                    </div>
                    <div className="text-[11px] text-muted truncate">{stage.subtitle}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {typeof stage.durationMs === 'number' && stage.durationMs > 0 && (
                    <span className="font-mono text-[10px] text-muted hidden sm:inline">
                      {stage.durationMs}ms
                    </span>
                  )}
                  <span
                    className={`font-mono text-[10px] px-2 py-0.5 rounded border ${outcomeBadgeClass(
                      stage.outcome
                    )}`}
                  >
                    {stage.outcome}
                  </span>
                </div>
              </button>

              {isOpen && (
                <div className="px-3 pb-3 pt-1 bg-paper/70 border-t border-hairline/70 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="font-mono text-muted">Operation:</span>{' '}
                    <span className="text-ink">{stage.details.operation}</span>
                  </div>
                  <div>
                    <span className="font-mono text-muted">Sensitivity:</span>{' '}
                    <span className="text-ink">{stage.details.sensitivity}</span>
                  </div>
                  <div>
                    <span className="font-mono text-muted">Input:</span>{' '}
                    <span className="text-ink">{stage.details.inputSummary}</span>
                  </div>
                  <div>
                    <span className="font-mono text-muted">Executed in:</span>{' '}
                    <span className="text-ink">{stage.details.executionLocation}</span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="font-mono text-muted">Output:</span>{' '}
                    <span className="text-ink">{stage.details.outputSummary}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
