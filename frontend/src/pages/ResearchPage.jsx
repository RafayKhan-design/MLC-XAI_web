import { BarChart3 } from 'lucide-react';
import { MetricCards } from '../components/common/MetricCards';
import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';

export function ResearchPage() {
  return (
    <PageTransition className="mx-auto max-w-[1440px] px-6 py-12 lg:px-12">
      <PageIntro
        eyebrow="Research & Evaluation"
        title="Measured. Not assumed."
        description="Verified model evaluation metrics for the MLRSNet land-cover classifier."
      />

      <div className="mb-6">
        <MetricCards />
      </div>

      <section className="mb-6 flex flex-col items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
        <BarChart3 size={36} className="text-[var(--accent)]" />
        <h2 className="mt-4 font-heading text-base font-semibold text-[var(--text)]">
          Live workspace analytics
        </h2>
        <p className="mt-2 max-w-sm text-sm leading-6 text-[var(--secondary)]">
          Sign in and open Analytics to inspect real-time class distribution,
          confidence histograms, and daily prediction activity from your own runs.
        </p>
      </section>
    </PageTransition>
  );
}
