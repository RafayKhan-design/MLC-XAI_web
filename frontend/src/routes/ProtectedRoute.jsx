import { Navigate, useLocation, Link } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute({ children, requireResearcher = false }) {
  const { isAuthenticated, isResearcher, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-[var(--text)]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--accent)]" />
          <p className="text-sm text-[var(--secondary)]">Verifying session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (requireResearcher && !isResearcher) {
    return (
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
        <Shield size={36} className="mx-auto text-[var(--accent)]" />
        <h1 className="mt-5 font-heading text-2xl font-semibold text-[var(--text)]">
          Researcher access required
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[var(--secondary)]">
          Your account is registered as a General User. Explainability heatmaps and
          attribution workspaces are enabled for Researcher accounts.
        </p>
        <Link
          to="/analytics"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--on-accent)]"
        >
          Back to Analytics
        </Link>
      </section>
    );
  }

  return children;
}
