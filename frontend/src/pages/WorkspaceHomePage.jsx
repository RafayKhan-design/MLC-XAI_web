import { RemoteImage } from '../components/common/RemoteImage';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Route,
  Layers,
  Scan,
} from 'lucide-react';
import { EARTH_SATELLITE_BG } from '../data/platformData';
import { useAuth } from '../context/AuthContext';
import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';

export function WorkspaceHomePage() {
  const { user, isResearcher } = useAuth();
  const displayName = user?.email ? user.email.split('@')[0] : 'Researcher';

  return (
    <PageTransition>
      <PageIntro
        eyebrow={user?.roleLabel || 'Workspace'}
        title={`Welcome back, ${displayName}`}
        description={
          isResearcher
            ? 'Classify satellite scenes and inspect nine explainable-AI heatmaps for every prediction.'
            : 'Classify satellite scenes and track land-use predictions across 46 MLRSNet classes.'
        }
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('xai:start-tour'))}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--hover)]"
            >
              <Route size={16} />
              Take a tour
            </button>
            <Link
              to="/learn"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--hover)]"
            >
              <BookOpen size={16} />
              Quick start guide
              <ArrowRight size={15} />
            </Link>
          </div>
        }
      />

      {/* Hero Banner with preserved Earth satellite image */}
      <section className="relative mb-6 overflow-hidden rounded-xl border border-[var(--border)] bg-[#080d16]">
        <RemoteImage
          src={EARTH_SATELLITE_BG}
          alt="Satellite view of Earth"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#080d16] via-[#080d16]/90 to-[#080d16]/30" />
        <div className="geo-grid pointer-events-none absolute inset-0 opacity-20" />

        <div className="relative flex min-h-[260px] items-center px-6 py-8 sm:px-8">
          <div className="max-w-lg">
            <span className="mb-4 inline-flex items-center gap-2 rounded-md border border-sky-300/25 bg-[#102c42]/85 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-sky-300">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-300" />
              From pixels to understanding
            </span>
            <h2 className="font-heading text-[28px] font-semibold leading-[1.2] tracking-tight text-white sm:text-[34px]">
              Every landscape tells a story.
              <br />
              Start with an image.
            </h2>
            <p className="mt-3 max-w-md text-sm leading-6 text-slate-300">
              Run real-time MLRSNet classification and stream spatial explanations directly
              from the deep learning model.
            </p>
            <Link
              to="/classify"
              data-tour="hero-cta"
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#38bdf8] px-4 text-sm font-semibold text-[#071521] transition hover:brightness-110"
            >
              <Scan size={17} />
              Classify an image
              <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </section>


      {/* Workspace Quick Actions */}
      <div className="my-6 grid gap-5 xl:grid-cols-[1.65fr_1fr]">
        <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
            <h2 className="font-heading text-base font-semibold text-[var(--text)]">
              Classification workflows
            </h2>
            <span className="rounded-md bg-[var(--selected)] px-2.5 py-1 text-[12px] font-medium text-[var(--accent)]">
              {user?.roleLabel}
            </span>
          </div>

          <div className="grid sm:grid-cols-2">
            <Link
              to="/classify"
              data-tour="classify-card"
              className="group border-b border-[var(--border)] p-6 text-left transition-colors hover:bg-[var(--hover)] sm:border-b-0 sm:border-r"
            >
              <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--selected)] text-[var(--accent)]">
                <Scan size={22} />
              </div>
              <h3 className="flex items-center justify-between text-sm font-semibold text-[var(--text)]">
                Single image classification
                <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
              </h3>
              <p className="mt-2 text-sm leading-6 text-[var(--secondary)]">
                Upload one scene for predicted class, top-5 probabilities
                {isResearcher ? ', and 9 streamed XAI heatmaps.' : '.'}
              </p>
              <span className="mt-4 inline-block text-[12px] text-[var(--muted)]">
                PNG, JPG, JPEG &middot; Max 10 MB
              </span>
            </Link>

            <Link
              to="/batch"
              className="group p-6 text-left transition-colors hover:bg-[var(--hover)]"
            >
              <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--secondary)]">
                <Layers size={22} />
              </div>
              <h3 className="flex items-center justify-between text-sm font-semibold text-[var(--text)]">
                Batch classification
                <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
              </h3>
              <p className="mt-2 text-sm leading-6 text-[var(--secondary)]">
                Classify up to five satellite images in one streamed session and compare
                results side by side.
              </p>
              <span className="mt-4 inline-block text-[12px] text-[var(--muted)]">
                Up to 5 images per batch
              </span>
            </Link>
          </div>
        </section>

        <section
          data-tour="xai-card"
          className="relative overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6"
        >
          <div className="mb-4 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-widest text-[var(--accent)]">
            {isResearcher ? <Scan size={16} /> : <BarChart3 size={16} />}
            {isResearcher ? 'Beyond the prediction' : 'Analytics & Tracking'}
          </div>
          <h2 className="font-heading text-xl font-semibold text-[var(--text)]">
            {isResearcher ? 'See what the model sees.' : 'Monitor your predictions.'}
          </h2>
          <p className="mt-3 text-sm leading-6 text-[var(--secondary)]">
            {isResearcher
              ? 'Inspect all nine attribution methods in the Explainability Studio or review aggregate model metrics.'
              : 'Review class distributions, confidence scores, and daily activity in Analytics.'}
          </p>
          <div className="mt-6 flex flex-wrap gap-4">
            <Link
              to={isResearcher ? '/explain' : '/analytics'}
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--accent)] hover:underline"
            >
              {isResearcher ? 'Open Explainability Studio' : 'Open Analytics'}
              <ArrowRight size={16} />
            </Link>
          </div>
        </section>
      </div>
    </PageTransition>
  );
}
