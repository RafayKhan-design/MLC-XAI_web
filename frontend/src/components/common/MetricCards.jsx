import { BarChart3, Layers, Scan, Target } from 'lucide-react';
import { PLATFORM_METRICS } from '../../data/platformData';
import { CountUp } from './CountUp';

const ICONS = {
  layers: Layers,
  target: Target,
  chart: BarChart3,
  scan: Scan,
};

export function MetricCards() {
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-5">
      {PLATFORM_METRICS.map((m) => {
        const Icon = ICONS[m.icon] || Layers;
        return (
          <div
            key={m.label}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-5 transition-colors hover:border-[var(--muted)]/50"
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <span className="text-sm text-[var(--secondary)]">{m.label}</span>
              <Icon size={18} className="shrink-0 text-[var(--muted)]" />
            </div>
            <div className="font-heading text-3xl font-semibold tracking-tight text-[var(--text)]">
              <CountUp value={m.value} />
              {m.suffix && (
                <span className="ml-1 text-xl text-[var(--muted)]">{m.suffix}</span>
              )}
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-[12px] text-[var(--muted)]">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
              {m.sub}
            </div>
          </div>
        );
      })}
    </div>
  );
}
