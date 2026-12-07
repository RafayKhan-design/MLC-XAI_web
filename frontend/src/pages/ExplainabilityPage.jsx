import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { XAI_METHODS } from '../data/platformData';
import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';
import { useAuth } from '../context/AuthContext';

export function ExplainabilityPage() {
  const { isAuthenticated, isResearcher } = useAuth();

  return (
    <PageTransition className="mx-auto max-w-[1440px] px-6 py-12 lg:px-12">
      <PageIntro
        eyebrow="Explainable AI"
        title="Understanding, pixel by pixel."
        description="Nine attribution approaches for investigating model behavior on real MLRSNet inference."
        action={
          <Link
            to={isAuthenticated && isResearcher ? '/classify' : '/signup'}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)] transition hover:brightness-110"
          >
            {isAuthenticated && isResearcher ? 'Run Live Classification' : 'Create Researcher Account'}
            <ArrowRight size={15} />
          </Link>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        {XAI_METHODS.map((m, idx) => (
          <section
            key={m.key}
            className="flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-semibold text-[var(--accent)]">
                0{idx + 1} / {m.category.toUpperCase()}
              </span>
              <span className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--secondary)]">
                {m.category}
              </span>
            </div>
            <h2 className="font-heading text-lg font-semibold text-[var(--text)]">
              {m.label}
            </h2>
            <p className="mt-2.5 text-sm leading-6 text-[var(--secondary)]">{m.what}</p>
            <div className="mt-auto pt-4">
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3.5 text-xs leading-5 text-[var(--muted)]">
                <span className="font-semibold text-[var(--accent)]">How to read it: </span>
                {m.howToRead}
              </div>
            </div>
          </section>
        ))}
      </div>
    </PageTransition>
  );
}
