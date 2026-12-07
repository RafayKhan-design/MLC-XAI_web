import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { ArrowRight, Menu, X } from 'lucide-react';
import { Brand } from '../common/Brand';
import { ThemeToggle } from '../common/ThemeToggle';
import { useAuth } from '../../context/AuthContext';

const PUBLIC_NAV = [
  { to: '/', label: 'Home' },
  { to: '/platform', label: 'Platform' },
  { to: '/explainability', label: 'Explainability' },
  { to: '/research', label: 'Research' },
  { to: '/learn', label: 'Learn' },
  { to: '/about', label: 'About' },
];

export function PublicLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex flex-col">
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--header)]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 py-4 lg:px-12">
          <Link to="/" className="shrink-0" onClick={() => setMobileOpen(false)}>
            <Brand />
          </Link>

          <nav className="hidden lg:flex items-center gap-6" aria-label="Public navigation">
            {PUBLIC_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `min-h-10 inline-flex items-center whitespace-nowrap text-sm font-medium transition-colors ${
                    isActive
                      ? 'text-[var(--accent)]'
                      : 'text-[var(--secondary)] hover:text-[var(--text)]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* On phones the theme switch lives in the menu panel (no room here). */}
            <div className="hidden sm:block">
              <ThemeToggle />
            </div>

            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => navigate('/home')}
                className="hidden sm:inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)] transition hover:brightness-110"
              >
                Open Workspace
                <ArrowRight size={15} />
              </button>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden sm:inline-flex min-h-11 items-center px-3 text-sm font-medium text-[var(--secondary)] hover:text-[var(--text)]"
                >
                  Login
                </Link>
                <Link
                  to="/signup"
                  className="hidden sm:inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)] transition hover:brightness-110"
                >
                  Get Started
                  <ArrowRight size={15} />
                </Link>
              </>
            )}

            <button
              type="button"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((prev) => !prev)}
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--secondary)] lg:hidden"
            >
              {mobileOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-[var(--border)] bg-[var(--header)] px-5 py-4 lg:hidden">
            <nav className="flex flex-col gap-1" aria-label="Mobile public navigation">
              {PUBLIC_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `min-h-11 flex items-center rounded-lg px-3 text-sm font-medium ${
                      isActive
                        ? 'bg-[var(--selected)] text-[var(--accent)]'
                        : 'text-[var(--secondary)] hover:bg-[var(--hover)]'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <NavLink
                to="/about"
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `min-h-11 flex items-center rounded-lg px-3 text-sm font-medium ${
                    isActive
                      ? 'bg-[var(--selected)] text-[var(--accent)]'
                      : 'text-[var(--secondary)] hover:bg-[var(--hover)]'
                  }`
                }
              >
                About
              </NavLink>
            </nav>

            <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-4 sm:hidden">
              <span className="text-sm text-[var(--secondary)]">Appearance</span>
              <ThemeToggle />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-4 sm:hidden">
              {isAuthenticated ? (
                <Link
                  to="/home"
                  onClick={() => setMobileOpen(false)}
                  className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)]"
                >
                  Open Workspace
                  <ArrowRight size={15} />
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMobileOpen(false)}
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium"
                  >
                    Login
                  </Link>
                  <Link
                    to="/signup"
                    onClick={() => setMobileOpen(false)}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)]"
                  >
                    Get Started
                    <ArrowRight size={15} />
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="mt-8 border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-start justify-between gap-8 px-6 py-10 lg:px-12">
          <div>
            <Brand />
            <p className="mt-4 text-sm text-[var(--muted)]">
              Remote sensing scene classification with explainable deep learning.
            </p>
          </div>
          <div className="flex flex-wrap gap-6 text-sm text-[var(--secondary)]">
            <Link to="/learn" className="min-h-11 inline-flex items-center hover:text-[var(--accent)]">
              Learn &amp; Guide
            </Link>
            <Link to="/research" className="min-h-11 inline-flex items-center hover:text-[var(--accent)]">
              Research
            </Link>
            <Link to="/about" className="min-h-11 inline-flex items-center hover:text-[var(--accent)]">
              About
            </Link>
          </div>
        </div>
        <div className="mx-auto max-w-[1440px] border-t border-[var(--border)] px-6 py-5 text-[12px] text-[var(--muted)] lg:px-12">
          &copy; {new Date().getFullYear()} MLC-XAI &middot; MLRSNet Remote Sensing Platform
        </div>
      </footer>
    </div>
  );
}
