import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  PieChart,
  BookOpen,
  ChevronDown,
  History,
  Home,
  Layers,
  LogOut,
  Menu,
  Scan,
  Search,
  Settings,
  Target,
  X,
} from 'lucide-react';
import { Brand } from '../common/Brand';
import { ThemeToggle } from '../common/ThemeToggle';
import { useAuth } from '../../context/AuthContext';
import { UploadIntentProvider } from '../../context/UploadIntentContext';
import { ToastProvider } from '../common/Toast';
import { GlobalImageDrop } from '../common/GlobalImageDrop';
import { CommandPalette } from '../common/CommandPalette';
import { GuidedTour } from '../common/GuidedTour';

const BASE_NAV = [
  { to: '/home', label: 'Home', Icon: Home },
  { to: '/analytics', label: 'Analytics', Icon: PieChart },
  { to: '/classify', label: 'Classify', Icon: Scan },
  { to: '/batch', label: 'Batch', Icon: Layers },
  { to: '/history', label: 'History', Icon: History },
];

const RESEARCHER_NAV = [
  { to: '/explain', label: 'Explainability', Icon: Target },
  { to: '/performance', label: 'Performance', Icon: BarChart3 },
];

export function WorkspaceLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const profileRef = useRef(null);

  const { user, isResearcher, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const initials = (user?.email || 'U').slice(0, 2).toUpperCase();
  const navItems = isResearcher ? [...BASE_NAV, ...RESEARCHER_NAV] : BASE_NAV;

  useEffect(() => {
    setMenuOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false);
        setProfileOpen(false);
        setMenuOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <UploadIntentProvider>
    <ToastProvider>
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--text)]">
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--header)]/95 backdrop-blur-md">
        <div className="mx-auto flex h-[72px] max-w-[1600px] items-center justify-between gap-4 px-5 lg:px-8">
          <div className="flex min-w-0 items-center gap-8">
            <Link to="/" aria-label="Visit public homepage" className="shrink-0">
              <Brand small />
            </Link>

            {/* Desktop navigation */}
            <nav className="hidden items-center gap-1 xl:flex" aria-label="Workspace navigation">
              {navItems.map(({ to, label, Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  data-tour={`nav-${to.slice(1)}`}
                  className={({ isActive }) =>
                    `relative inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-[var(--selected)] text-[var(--accent)]'
                        : 'text-[var(--secondary)] hover:bg-[var(--hover)] hover:text-[var(--text)]'
                    }`
                  }
                >
                  <Icon size={16} className="hidden shrink-0 2xl:block" />
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span
              className={`hidden rounded-md border px-2.5 py-1 text-[11px] font-semibold tracking-wide 2xl:inline-flex ${
                isResearcher
                  ? 'border-sky-400/40 bg-[var(--selected)] text-[var(--accent)]'
                  : 'border-[var(--border)] text-[var(--secondary)]'
              }`}
            >
              {user?.roleLabel?.toUpperCase() || 'GENERAL USER'}
            </span>

            <button
              type="button"
              data-tour="cmdk"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              title="Search (Ctrl/⌘ K)"
              className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--secondary)] hover:border-[var(--accent)] hover:text-[var(--text)]"
            >
              <Search size={16} />
              <span className="hidden 2xl:inline">Search</span>
              <kbd className="hidden whitespace-nowrap rounded border border-[var(--border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--muted)] 2xl:inline">
                Ctrl K
              </kbd>
            </button>

            <div className="hidden sm:block">
              <ThemeToggle />
            </div>

            <div className="relative" ref={profileRef}>
              <button
                type="button"
                aria-label="Open profile menu"
                aria-expanded={profileOpen}
                onClick={() => setProfileOpen((prev) => !prev)}
                className="flex min-h-11 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-2)] py-1 pl-1 pr-2 text-[var(--text)] hover:border-[var(--accent)] sm:pr-3"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--selected)] text-[12px] font-semibold text-[var(--accent)]">
                  {initials}
                </span>
                <ChevronDown size={14} className="hidden text-[var(--muted)] sm:block" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 top-14 z-50 w-64 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl">
                  <div className="border-b border-[var(--border)] px-3 py-2.5">
                    <div className="truncate text-sm font-semibold text-[var(--text)]">
                      {user?.email}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--accent)]">{user?.roleLabel}</div>
                  </div>
                  <Link
                    to="/profile"
                    className="mt-1 flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm text-[var(--secondary)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
                  >
                    <Settings size={15} />
                    Account Settings
                  </Link>
                  <Link
                    to="/learn"
                    className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm text-[var(--secondary)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
                  >
                    <BookOpen size={15} />
                    Documentation &amp; Guide
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg border-t border-[var(--border)] px-3 pt-1 text-left text-sm text-[var(--error)] hover:bg-[var(--hover)]"
                  >
                    <LogOut size={15} />
                    Sign Out
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--secondary)] xl:hidden"
            >
              {menuOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>

        {/* Tablet / phone navigation */}
        {menuOpen && (
          <div className="border-t border-[var(--border)] bg-[var(--header)] px-5 py-3 xl:hidden">
            <nav
              className="mx-auto grid max-w-[1600px] gap-1 sm:grid-cols-2"
              aria-label="Workspace navigation (menu)"
            >
              {navItems.map(({ to, label, Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                      isActive
                        ? 'bg-[var(--selected)] text-[var(--accent)]'
                        : 'text-[var(--secondary)] hover:bg-[var(--hover)] hover:text-[var(--text)]'
                    }`
                  }
                >
                  <Icon size={17} />
                  {label}
                </NavLink>
              ))}
            </nav>
            <div className="mx-auto mt-3 flex max-w-[1600px] items-center justify-between border-t border-[var(--border)] pt-3 sm:hidden">
              <span className="text-sm text-[var(--secondary)]">Appearance</span>
              <ThemeToggle />
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-[1600px] flex-1 p-5 sm:p-7 lg:px-8 lg:py-8">
        <Outlet />

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5 text-[12px] text-[var(--muted)]">
          <span>
            MLC-XAI <span className="mx-2">&middot;</span> MLRSNet Deep Learning Workspace
          </span>
          <div className="flex gap-5">
            <Link to="/learn" className="inline-flex min-h-10 items-center hover:text-[var(--text)]">
              Field Guide
            </Link>
            <Link to="/research" className="inline-flex min-h-10 items-center hover:text-[var(--text)]">
              Research Metrics
            </Link>
            <Link to="/about" className="inline-flex min-h-10 items-center hover:text-[var(--text)]">
              About &#8599;
            </Link>
          </div>
        </footer>
      </main>

      <GlobalImageDrop />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <GuidedTour />
    </div>
    </ToastProvider>
    </UploadIntentProvider>
  );
}
