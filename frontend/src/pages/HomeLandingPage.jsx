import { RemoteImage } from '../components/common/RemoteImage';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Layers, Scan, ShieldCheck } from 'lucide-react';
import { motion } from 'framer-motion';
import {
  EARTH_SATELLITE_BG,
  FOREST_CANOPY_IMG,
  USE_CASES,
} from '../data/platformData';
import { OrbitGlobe } from '../components/common/OrbitGlobe';
import { FadeUp, PageTransition } from '../components/common/MotionPrimitives';
import { useAuth } from '../context/AuthContext';

export function HomeLandingPage() {
  const { isAuthenticated } = useAuth();
  const primaryHref = isAuthenticated ? '/classify' : '/signup';

  return (
    <PageTransition>
      {/* Hero with original Earth satellite background preserved prominently */}
      <section className="relative overflow-hidden border-b border-[var(--border)] bg-[#080d16]">
        <RemoteImage
          src={EARTH_SATELLITE_BG}
          alt="Satellite view of Earth from orbit"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#080d16]/95 via-[#080d16]/80 to-[#080d16]/45" />
        <div className="geo-grid pointer-events-none absolute inset-0 opacity-25" />

        <div className="relative mx-auto grid max-w-[1440px] items-center gap-10 px-6 py-16 lg:grid-cols-[1.05fr_0.95fr] lg:px-12 lg:py-24">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="mb-5 inline-flex items-center gap-2 rounded-md border border-sky-300/30 bg-[#102c42]/80 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.17em] text-sky-300">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-300" />
              Remote Sensing. Real Understanding.
            </div>

            <h1 className="font-heading text-4xl font-semibold leading-[1.08] tracking-[-0.045em] text-white sm:text-6xl lg:text-7xl">
              See beyond
              <br />
              the prediction<span className="text-[#38bdf8]">.</span>
            </h1>

            <p className="mt-6 max-w-lg text-base leading-7 text-slate-200 sm:text-lg sm:leading-8">
              Explainable land-use and land-cover recognition powered by deep learning.
              Classify 46 satellite scene categories and inspect pixel-level evidence
              across nine attribution methods.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to={primaryHref}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#38bdf8] px-5 text-sm font-semibold text-[#071521] transition hover:brightness-110"
              >
                {isAuthenticated ? 'Open Classifier' : 'Get Started'}
                <ArrowRight size={17} />
              </Link>
              <Link
                to="/platform"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-white/25 bg-[#080d16]/70 px-5 text-sm font-medium text-white backdrop-blur-sm transition hover:bg-white/10"
              >
                Explore Platform
              </Link>
              <Link
                to="/research"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-white/15 bg-transparent px-4 text-sm font-medium text-slate-200 transition hover:text-white"
              >
                View Research
              </Link>
            </div>

            <p className="mt-8 text-sm text-slate-300">
              46 MLRSNet land-cover classes &middot; 9 explanation methods &middot; Real-time SSE streaming
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="relative overflow-hidden rounded-xl border border-white/20 bg-[#080d16]/50 shadow-2xl backdrop-blur-xs"
          >
            <RemoteImage
              src={EARTH_SATELLITE_BG}
              alt="Earth observation satellite view"
              className="h-[400px] w-full object-cover object-center sm:h-[480px]"
            />
            <div className="geo-grid pointer-events-none absolute inset-0 opacity-30" />
            <div className="absolute inset-0 bg-gradient-to-b from-[#050a12]/55 via-[#050a12]/20 to-[#050a12]/70" />
            <div className="absolute inset-0">
              <OrbitGlobe />
            </div>
            <div className="absolute bottom-5 left-5 right-5 rounded-lg border border-white/20 bg-[#080d16]/95 p-5 text-white">
              <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-sky-300">
                Observe / Classify / Understand
              </div>
              <p className="mt-2 text-sm text-slate-200">
                A landscape is more than a label. Inspect spatial attributions before
                trusting a model decision using EFGHNET Model.
              </p>
            </div>
          </motion.div>
        </div>
      </section>

      <div className="mx-auto max-w-[1440px] px-6 py-12 lg:px-12">
        {/* The Platform 3-step section */}
        <FadeUp className="grid gap-10 border-t border-[var(--border)] py-14 lg:grid-cols-2">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
              The Platform
            </p>
            <h2 className="mt-4 font-heading text-3xl font-semibold text-[var(--text)]">
              From orbital imagery
              <br />
              to verifiable evidence.
            </h2>
            <p className="mt-5 max-w-lg text-sm leading-7 text-[var(--secondary)]">
              Bring land-cover classification and interpretable deep learning into one
              focused research environment. A shared classification pipeline serves
              General Users and Researchers with backend-enforced role capabilities.
            </p>
            <div className="mt-6 flex flex-wrap gap-4">
              <Link
                to="/platform"
                className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[var(--accent)] hover:underline"
              >
                Discover the workspace <ArrowRight size={15} />
              </Link>
              <Link
                to="/learn"
                className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[var(--secondary)] hover:text-[var(--text)]"
              >
                Read field guide <ArrowRight size={15} />
              </Link>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-7">
            {[
              [
                '01',
                'Upload a landscape',
                'Submit a single satellite scene or a batch of up to five PNG/JPG images (up to 10 MB each).',
              ],
              [
                '02',
                'Recognize land cover',
                'Receive the top predicted MLRSNet class, confidence percentage, and top-5 probability distribution.',
              ],
              [
                '03',
                'Understand the evidence',
                'Researcher accounts stream nine XAI heatmaps and measured visual interpretations in real time.',
              ],
            ].map(([n, t, d], idx) => (
              <div
                key={n}
                className={`flex gap-5 py-4 ${
                  idx < 2 ? 'border-b border-[var(--border)]' : ''
                }`}
              >
                <span className="font-mono text-sm font-semibold text-[var(--accent)]">
                  {n}
                </span>
                <div>
                  <h3 className="font-semibold text-[var(--text)]">{t}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--secondary)]">
                    {d}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </FadeUp>

        {/* Real-World Applications / Use Cases */}
        <FadeUp className="mb-14">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
                Applications
              </p>
              <h2 className="mt-2 font-heading text-2xl font-semibold text-[var(--text)] sm:text-3xl">
                Geospatial intelligence across domains
              </h2>
            </div>
            <Link
              to="/learn#classes"
              className="text-sm font-medium text-[var(--accent)] hover:underline"
            >
              Browse all 46 scene classes &rarr;
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {USE_CASES.map((uc) => (
              <article
                key={uc.title}
                className="group relative h-72 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
              >
                <RemoteImage
                  src={uc.image}
                  alt={uc.title}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#080d16] via-[#080d16]/50 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-5">
                  <h3 className="font-heading text-lg font-semibold text-white">
                    {uc.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-snug text-slate-300">
                    {uc.description}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </FadeUp>

        {/* Explainable by design */}
        <FadeUp>
          <section className="grid overflow-hidden rounded-xl border border-[var(--border)] md:grid-cols-2">
            <RemoteImage
              src={FOREST_CANOPY_IMG}
              alt="Aerial forest canopy landscape"
              className="h-72 w-full object-cover md:h-full"
            />
            <div className="flex flex-col justify-center bg-[var(--surface)] p-8">
              <p className="text-[12px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
                Explainable by Design
              </p>
              <h2 className="mt-4 font-heading text-2xl font-semibold text-[var(--text)]">
                Not just what. Why.
              </h2>
              <p className="mt-4 text-sm leading-7 text-[var(--secondary)]">
                Explore nine attribution methods—from gradient sensitivity (Saliency,
                SmoothGrad, Integrated Gradients, DeepLIFT, Gradient &times; Input) to
                activation and perturbation explanations (Score-CAM, Occlusion, LIME,
                SHAP)—rendered from live PyTorch inference.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  to="/explainability"
                  className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-[var(--accent)] hover:underline"
                >
                  Explore the 9 methods <ArrowRight size={15} />
                </Link>
              </div>
            </div>
          </section>
        </FadeUp>

        {/* Role comparison strip */}
        <FadeUp className="mt-14 grid gap-5 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
              <Layers size={15} className="text-[var(--accent)]" />
              General User
            </div>
            <h3 className="font-heading text-xl font-semibold text-[var(--text)]">
              Fast classification &amp; tracking
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--secondary)]">
              <li className="flex items-start gap-2">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                Single-image and 5-image batch land-cover classification
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                Predicted class, confidence score, and top-5 probabilities
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                Personal prediction history and interactive analytics
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--surface)] p-6">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
              <ShieldCheck size={15} />
              Researcher (Advanced)
            </div>
            <h3 className="font-heading text-xl font-semibold text-[var(--text)]">
              Full classification + Explainable AI
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--secondary)]">
              <li className="flex items-start gap-2">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                Everything in General User, plus live SSE-streamed XAI heatmaps
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                All 9 attribution methods with side-by-side comparison &amp; PNG download
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                Measured visual evidence summaries and Model Performance view
              </li>
            </ul>
          </div>
        </FadeUp>

        <section className="py-16 text-center">
          <h2 className="font-heading text-3xl font-semibold text-[var(--text)]">
            A new perspective starts here.
          </h2>
          <p className="mb-6 mt-4 text-sm text-[var(--secondary)] sm:text-base">
            Sign in to classify satellite scenes and audit predictions with transparent XAI.
          </p>
          <Link
            to={isAuthenticated ? '/classify' : '/login'}
            className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-[var(--accent)] px-6 text-sm font-semibold text-[var(--on-accent)] transition hover:brightness-110"
          >
            <Scan size={17} />
            {isAuthenticated ? 'Go to Classification' : 'Open the Workspace'}
            <ArrowRight size={16} />
          </Link>
        </section>
      </div>
    </PageTransition>
  );
}
