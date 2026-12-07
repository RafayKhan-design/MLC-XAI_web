import { RemoteImage } from '../components/common/RemoteImage';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { EARTH_SATELLITE_BG } from '../data/platformData';
import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';
import { useAuth } from '../context/AuthContext';

export function PlatformPage() {
  const { isAuthenticated } = useAuth();

  return (
    <PageTransition className="mx-auto max-w-[1440px] px-6 py-12 lg:px-12">
      <PageIntro
        eyebrow="The platform"
        title="One landscape. Multiple perspectives."
        description="A cohesive workspace for recognition, exploration, and explainable geospatial research."
      />

      <section className="mb-6 grid overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] lg:grid-cols-2">
        <RemoteImage
          src={EARTH_SATELLITE_BG}
          alt="Earth satellite observation view"
          className="h-full min-h-80 w-full object-cover"
        />
        <div className="flex flex-col justify-center p-8">
          <span className="text-[12px] font-semibold uppercase tracking-[0.15em] text-[var(--accent)]">
            Your Research Workspace
          </span>
          <h2 className="mt-4 font-heading text-3xl font-semibold text-[var(--text)]">
            Purpose-built for the bigger picture.
          </h2>
          <p className="mt-5 text-sm leading-7 text-[var(--secondary)]">
            Single-image and batch classification. Clear class predictions, top-5
            probabilities, and confidence scores. User-specific history and analytics.
            And a dedicated Explainability Studio for Researcher accounts.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to={isAuthenticated ? '/classify' : '/signup'}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--on-accent)] transition hover:brightness-110"
            >
              {isAuthenticated ? 'Launch Classifier' : 'Create Account'}
              <ArrowRight size={16} />
            </Link>
            <Link
              to="/login"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--hover)]"
            >
              Sign In
            </Link>
          </div>
        </div>
      </section>
    </PageTransition>
  );
}
