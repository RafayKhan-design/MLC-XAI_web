import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { PageTransition } from '../components/common/MotionPrimitives';

export function NotFoundPage() {
  return (
    <PageTransition className="mx-auto max-w-[1440px] px-6 py-20 lg:px-12">
      <section className="mx-auto max-w-lg rounded-xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
        <p className="font-mono text-sm font-semibold text-[var(--accent)]">404</p>
        <h1 className="mt-3 font-heading text-2xl font-semibold text-[var(--text)]">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-[var(--secondary)]">
          The requested route does not exist in MLC-XAI.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--on-accent)]"
        >
          <ArrowLeft size={16} />
          Return Home
        </Link>
      </section>
    </PageTransition>
  );
}
