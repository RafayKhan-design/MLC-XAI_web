import { ARCHITECTURE_STAGES } from '../../data/platformData';

export function ArchitecturePipeline() {
  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-base font-semibold text-[var(--text)]">
          Built for land intelligence
        </h2>
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
          Model Architecture
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {ARCHITECTURE_STAGES.map((stage, idx) => (
          <div
            key={stage}
            className="relative rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-4"
          >
            <div className="mb-3 font-mono text-[12px] font-semibold text-[var(--accent)]">
              0{idx + 1}
            </div>
            <div className="text-sm font-medium leading-6 text-[var(--text)]">
              {stage}
            </div>
          </div>
        ))}
      </div>

      <p className="mt-5 text-sm leading-relaxed text-[var(--secondary)]">
        EfficientNet-B3 backbone paired with ASGR2D, DDFSG2D, and HMCA2D feature
        refinement modules trained on 46 MLRSNet scene classes. Nine attribution
        methods are streamed for Researcher accounts.
      </p>
    </section>
  );
}
