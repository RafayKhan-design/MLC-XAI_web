import { useEffect, useState } from 'react';

/**
 * Satellite-style scan shown over the uploaded image while it is being analysed:
 * a sweeping scan line, corner brackets and a live status read-out.
 */
export function ScanStage({ src, name, stage }) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const t0 = Date.now();
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => window.clearInterval(id);
  }, []);

  const corner = 'absolute h-5 w-5 border-[#7dd3fc]';
  return (
    <div
      data-testid="scan-stage"
      role="status"
      aria-live="polite"
      aria-label="Analysing image"
      className="relative flex min-h-[250px] items-center justify-center overflow-hidden rounded-xl border border-[var(--accent)]/50 bg-[#050a12]"
    >
      <img src={src} alt={name || 'Image being analysed'} className="max-h-[360px] w-full object-contain" />
      <div className="absolute inset-0 bg-[#050a12]/25" />
      <div className="geo-grid pointer-events-none absolute inset-0 opacity-25" />
      <div className="xai-scanline" />

      <span className={`${corner} left-3 top-3 border-l-2 border-t-2`} />
      <span className={`${corner} right-3 top-3 border-r-2 border-t-2`} />
      <span className={`${corner} bottom-3 left-3 border-b-2 border-l-2`} />
      <span className={`${corner} bottom-3 right-3 border-b-2 border-r-2`} />

      <div className="absolute left-4 top-4 flex items-center gap-2 rounded-md bg-[#050a12]/80 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-sky-300">
        <span className="xai-blink h-1.5 w-1.5 rounded-full bg-sky-300" />
        Scanning scene
      </div>
      <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-3 rounded-md bg-[#050a12]/85 px-3 py-2 font-mono text-[11px] text-sky-100">
        <span className="truncate">{stage || 'Analyzing...'}</span>
        <span className="shrink-0 text-sky-300">{elapsed}s</span>
      </div>
    </div>
  );
}
