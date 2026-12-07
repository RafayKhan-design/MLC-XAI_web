import { useNavigate } from 'react-router-dom';
import { Check, LogOut, Monitor, Moon, Shield, Sun, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';

export function ProfilePage() {
  const { user, isResearcher, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();

  const initials = (user?.email || 'U').slice(0, 2).toUpperCase();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <PageTransition>
      <PageIntro
        eyebrow="Account"
        title="Account Settings"
        description="Manage your authenticated profile and workspace appearance preferences."
      />

      <div className="max-w-3xl space-y-6">
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="font-heading text-base font-semibold text-[var(--text)]">
            Account information
          </h2>
          <div className="mt-6 flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[var(--selected)] font-heading text-lg font-semibold text-[var(--accent)]">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="truncate font-medium text-[var(--text)]">
                {user?.email || 'Authenticated User'}
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-[var(--muted)]">
                <User size={14} />
                Active Flask-Login session
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5 text-sm">
            <span className="text-[var(--secondary)]">Assigned Role</span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1 font-medium text-[var(--accent)]">
              <Shield size={14} />
              {user?.roleLabel || 'General User'}
            </span>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">
            {isResearcher
              ? 'Researcher accounts have access to single and batch classification, prediction history, Analytics, and all 9 Explainable AI attribution methods.'
              : 'General User accounts have access to single and batch classification, top-5 probabilities, prediction history, and Analytics.'}
          </p>
        </section>

        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="font-heading text-base font-semibold text-[var(--text)]">
            Appearance
          </h2>
          <p className="mb-5 mt-2 text-sm text-[var(--secondary)]">
            Choose your preferred workspace color theme. Saved on this device.
          </p>
          <div className="flex flex-wrap gap-3">
            {[
              { id: 'dark', label: 'Dark', Icon: Moon },
              { id: 'light', label: 'Light', Icon: Sun },
              { id: 'system', label: 'System', Icon: Monitor },
            ].map(({ id, label, Icon }) => {
              const active = theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTheme(id)}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--selected)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] hover:bg-[var(--hover)]'
                  }`}
                >
                  <Icon size={17} />
                  {label}
                  {active && <Check size={15} />}
                </button>
              );
            })}
          </div>
        </section>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-5 text-sm font-semibold text-[var(--error)] hover:bg-red-500/20"
        >
          <LogOut size={17} />
          Sign Out
        </button>
      </div>
    </PageTransition>
  );
}
