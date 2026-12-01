import type { FieldClassification } from '../engine/types';

interface FieldClassificationTableProps {
  classifications: FieldClassification[];
}

export function FieldClassificationTable({ classifications }: FieldClassificationTableProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-300">
          Sensitive Field Classifier ({classifications.length} fields)
        </span>
        <span className="text-[11px] text-slate-400">Luhn · Verhoeff · Regex</span>
      </div>

      <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-800 divide-y divide-slate-800/80 bg-slate-950/60">
        {classifications.map((item) => (
          <div
            key={item.field}
            className="px-2.5 py-2 flex items-center justify-between gap-2 text-[11px]"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-mono font-semibold text-slate-200">{item.field}</span>
                <span className="px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 text-[10px]">
                  {item.detector}
                </span>
              </div>
              <div className="text-slate-400 truncate">{item.reason}</div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={`px-1.5 py-0.5 rounded font-semibold text-[10px] ${
                  item.sensitivity === 'HIGH'
                    ? 'bg-rose-500/15 text-rose-300'
                    : item.sensitivity === 'MEDIUM'
                    ? 'bg-amber-500/15 text-amber-300'
                    : 'bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {item.sensitivity}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">
                {item.sensitivity === 'LOW' ? 'SAFE' : 'LOCAL'}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
