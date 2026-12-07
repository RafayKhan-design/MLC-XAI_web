import { RemoteImage } from '../components/common/RemoteImage';
import { FOREST_CANOPY_IMG } from '../data/platformData';
import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';

export function AboutPage() {
  return (
    <PageTransition className="mx-auto max-w-[1440px] px-6 py-12 lg:px-12">
      <PageIntro
        eyebrow="About the project"
        title="Land recognition. Made interpretable."
        description="A research platform at the intersection of remote sensing and explainable AI."
      />

      <div className="grid items-center gap-10 md:grid-cols-2">
        <RemoteImage
          src={FOREST_CANOPY_IMG}
          alt="Aerial forest canopy"
          className="h-96 w-full rounded-xl border border-[var(--border)] object-cover"
        />
        <div>
          <h2 className="font-heading text-2xl font-semibold text-[var(--text)]">
            A prediction is only the beginning.
          </h2>
          <p className="mt-5 text-base leading-8 text-[var(--secondary)]">
            MLC-XAI explores how deep learning can recognize land-use and
            land-cover patterns while making model behavior transparent. The platform
            brings real-time PyTorch classification and visual attribution into one
            cohesive research workflow.
          </p>
          <p className="mt-5 text-base leading-8 text-[var(--secondary)]">
            MLC-XAI supports 46 MLRSNet scene classes and nine distinct explainability
            methods for Researcher users.
          </p>
        </div>
      </div>
    </PageTransition>
  );
}
