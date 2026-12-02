import type { FieldClassification } from '../engine/types';

interface FieldClassificationTableProps {
  classifications: FieldClassification[];
}

export function FieldClassificationTable({ classifications }: FieldClassificationTableProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
          Field Classifier ({classifications.length} fields)
        </span>
        <span className="font-mono text-[11px] text-muted">Luhn · Verhoeff · Regex</span>
      </div>

      <div className="max-h-60 overflow-y-auto rounded-card border border-hairline divide-y divide-hairline bg-surface">
        {classifications.map((item) => {
          const isLocal = item.sensitivity !== 'LOW';
          return (
            <div
              key={item.field}
              className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono font-medium text-ink">{item.field}</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-paper border border-hairline text-muted">
                    {item.detector}
                  </span>
                </div>
                <div className="text-[11px] text-muted truncate">{item.reason}</div>
              </div>

              <span
                className={`shrink-0 font-mono text-[10px] px-2 py-0.5 rounded border ${
                  isLocal
                    ? 'border-forest/30 bg-forest/5 text-forest'
                    : 'border-clay/30 bg-clay/5 text-clay'
                }`}
              >
                {isLocal ? 'LOCAL ONLY' : 'BANDED'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
