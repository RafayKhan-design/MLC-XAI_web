import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { CLASS_NAMES, XAI_METHODS, formatClassName } from '../data/platformData';
import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';
import { useAuth } from '../context/AuthContext';

export function LearnPage() {
  const { isAuthenticated } = useAuth();

  return (
    <PageTransition className="mx-auto max-w-[1440px] px-6 py-12 lg:px-12">
      <PageIntro
        eyebrow="Learn & Field Guide"
        title="How MLC-XAI works"
        description={`Classify satellite scenes across ${CLASS_NAMES.length} MLRSNet categories and understand why the model made each decision.`}
      />

      {/* Quick anchor chips */}
      <nav className="mb-8 flex flex-wrap gap-2 text-sm" aria-label="Learn sections">
        {[
          ['#how', 'How it works'],
          ['#methods', 'The 9 XAI methods'],
          ['#classes', `${CLASS_NAMES.length} scene classes`],
          ['#accounts', 'Account roles'],
        ].map(([href, label]) => (
          <a
            key={href}
            href={href}
            className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            {label}
          </a>
        ))}
      </nav>

      {/* How it works */}
      <section
        id="how"
        className="mb-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8"
      >
        <h2 className="font-heading text-xl font-semibold text-[var(--text)]">
          How it works
        </h2>
        <ol className="mt-5 grid gap-4 sm:grid-cols-3">
          {[
            ['1. Upload', 'Drop a PNG or JPG satellite scene (up to 10 MB per image).'],
            ['2. Classify', 'The EfficientNet-B3 network predicts the scene class and top-5 probabilities.'],
            ['3. Explain', 'Researchers receive nine streamed XAI heatmaps showing which pixels drove the prediction.'],
          ].map(([step, text]) => (
            <li
              key={step}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-4 text-sm text-[var(--secondary)]"
            >
              <span className="font-semibold text-[var(--accent)]">{step}</span>
              <p className="mt-1.5 leading-relaxed">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* 9 XAI Methods */}
      <section id="methods" className="mb-10">
        <h2 className="font-heading text-2xl font-semibold text-[var(--text)]">
          The 9 XAI methods
        </h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {XAI_METHODS.map((m) => (
            <article
              key={m.key}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
            >
              <h3 className="font-heading text-base font-semibold text-[var(--text)]">
                {m.label}
              </h3>
            </article>
          ))}
        </div>
      </section>

      {/* 46 Scene Classes */}
      <section
        id="classes"
        className="mb-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8"
      >
        <h2 className="font-heading text-2xl font-semibold text-[var(--text)]">
          {CLASS_NAMES.length} MLRSNet scene classes
        </h2>
        <p className="mt-2 mb-5 text-sm text-[var(--secondary)]">
          The classifier recognizes all 46 categories below.
        </p>
        <div className="flex flex-wrap gap-2">
          {CLASS_NAMES.map((cls) => (
            <span
              key={cls}
              className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1 text-xs font-medium capitalize text-[var(--secondary)]"
            >
              {formatClassName(cls)}
            </span>
          ))}
        </div>
      </section>

      {/* Accounts */}
      <section id="accounts" className="mb-10 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="font-heading text-lg font-semibold text-[var(--text)]">
            General User
          </h2>
          <p className="mt-2 text-sm leading-6 text-[var(--secondary)]">
            Fast classification: predicted class, confidence score, and top-5 probabilities
            in single or batch mode, plus saved prediction history and interactive analytics charts.
          </p>
        </div>
        <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--surface)] p-6">
          <h2 className="font-heading text-lg font-semibold text-[var(--accent)]">
            Researcher
          </h2>
          <p className="mt-2 text-sm leading-6 text-[var(--secondary)]">
            Everything in General User, plus all nine XAI heatmaps, runtime heatmap
            explanations, side-by-side image comparison, and Model Performance analytics.
          </p>
        </div>
      </section>

      <div className="text-center">
        <Link
          to={isAuthenticated ? '/classify' : '/signup'}
          className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-[var(--accent)] px-6 text-sm font-semibold text-[var(--on-accent)] transition hover:brightness-110"
        >
          {isAuthenticated ? 'Try it on an image' : 'Create a free account'}
          <ArrowRight size={16} />
        </Link>
      </div>
    </PageTransition>
  );
}
