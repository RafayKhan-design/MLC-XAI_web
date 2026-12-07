import { MetricCards } from '../components/common/MetricCards';
import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';

export function ModelPerformancePage() {
  return (
    <PageTransition>
      <PageIntro
        eyebrow="Research / Evaluation"
        title="Model Performance"
        description="Verified MLRSNet benchmark metrics for Researcher accounts."
      />

      <div className="mb-6">
        <MetricCards />
      </div>

      <div className="mb-6">
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="mb-5 font-heading text-base font-semibold text-[var(--text)]">
            Evaluation summary
          </h2>
          <div className="space-y-4">
            {[
              ['Backbone', 'EfficientNet-B3'],
              ['Feature Refinement', 'ASGR2D · DDFSG2D · HMCA2D'],
              ['Validation Accuracy', '98.37%'],
              ['Evaluation Accuracy (EFGH-Net)', '98.47%'],
              ['Macro-F1 Score', '0.9847'],
              ["Cohen's Kappa", '0.9844'],
              ['Expected Calibration Error', '0.198'],
            ].map(([k, v]) => (
              <div
                key={k}
                className="flex justify-between gap-4 border-b border-[var(--border)] pb-3 text-sm last:border-0"
              >
                <span className="text-[var(--secondary)]">{k}</span>
                <span className="font-mono font-medium text-[var(--text)]">{v}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </PageTransition>
  );
}
