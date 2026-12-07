import { Satellite } from 'lucide-react';

export function Brand({ small = false, lightText = false }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-sky-400/40 bg-sky-400/10 text-sky-400">
        <Satellite size={22} strokeWidth={1.75} />
      </div>
      <div className="text-left">
        <div
          className={`${small ? 'text-base' : 'text-lg'} font-bold tracking-[0.12em] ${
            lightText ? 'text-white' : 'text-[var(--text)]'
          }`}
        >
          MLC-XAI
        </div>
        <div
          className={`text-[10px] font-semibold tracking-[0.17em] max-[359px]:hidden ${
            lightText ? 'text-slate-400' : 'text-[var(--muted)]'
          }`}
        >
          LAND INTELLIGENCE
        </div>
      </div>
    </div>
  );
}
