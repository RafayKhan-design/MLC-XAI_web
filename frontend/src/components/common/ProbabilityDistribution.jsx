import { motion } from 'framer-motion';
import { formatClassName } from '../../data/platformData';
import { CountUp } from './CountUp';

export function ProbabilityDistribution({ items, title = 'Top-5 Probability Distribution', className = 'mt-6' }) {
  if (!Array.isArray(items) || items.length === 0) return null;
  return (
    <div className={className}>
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
        {title}
      </h3>
      <div className="space-y-3">
        {items.map((item, idx) => {
          const pct = Math.max(0, Math.min(100, Number(item.confidence) || 0));
          return (
            <div key={item.class_name}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                <span
                  className={`capitalize ${
                    idx === 0
                      ? 'font-semibold text-[var(--text)]'
                      : 'text-[var(--secondary)]'
                  }`}
                >
                  {formatClassName(item.class_name)}
                </span>
                <span
                  className={`font-mono text-xs ${
                    idx === 0
                      ? 'font-semibold text-[var(--accent)]'
                      : 'text-[var(--muted)]'
                  }`}
                >
                  <CountUp value={pct.toFixed(1)} duration={1000} />%
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-2)]">
                <motion.div
                  className={`h-full rounded-full ${
                    idx === 0 ? 'bg-[var(--accent)]' : 'bg-[var(--muted)]/60'
                  }`}
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.9, delay: 0.15 + idx * 0.09, ease: [0.22, 1, 0.36, 1] }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
