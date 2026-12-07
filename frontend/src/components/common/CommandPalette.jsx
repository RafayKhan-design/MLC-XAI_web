import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  PieChart,
  BookOpen,
  CornerDownLeft,
  Globe,
  History,
  Home,
  Layers,
  LogOut,
  Moon,
  Route,
  Scan,
  Search,
  Settings,
  Sun,
  Target,
  Upload,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

/** Ctrl/Cmd+K quick navigator and action launcher for the workspace. */
export function CommandPalette({ open, onClose }) {
  const navigate = useNavigate();
  const { isResearcher, logout } = useAuth();
  const { isDark, setTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const items = useMemo(() => {
    const go = (to) => () => navigate(to);
    const list = [
      { id: 'home', group: 'Go to', label: 'Home', Icon: Home, run: go('/home'), kw: 'welcome start' },
      { id: 'analytics', group: 'Go to', label: 'Analytics', Icon: PieChart, run: go('/analytics'), kw: 'dashboard stats charts' },
      { id: 'classify', group: 'Go to', label: 'Classify an image', Icon: Scan, run: go('/classify'), kw: 'single predict upload' },
      { id: 'batch', group: 'Go to', label: 'Batch classification', Icon: Layers, run: go('/batch'), kw: 'multiple five images' },
      { id: 'history', group: 'Go to', label: 'Prediction history', Icon: History, run: go('/history'), kw: 'past saved predictions' },
    ];
    if (isResearcher) {
      list.push(
        { id: 'explain', group: 'Go to', label: 'Explainability Studio', Icon: Target, run: go('/explain'), kw: 'xai heatmaps lime shap' },
        { id: 'performance', group: 'Go to', label: 'Model performance', Icon: BarChart3, run: go('/performance'), kw: 'metrics accuracy benchmark' }
      );
    }
    list.push(
      { id: 'profile', group: 'Go to', label: 'Account settings', Icon: Settings, run: go('/profile'), kw: 'profile email role' },
      { id: 'learn', group: 'Go to', label: 'Documentation & field guide', Icon: BookOpen, run: go('/learn'), kw: 'help docs guide classes' },
      {
        id: 'upload',
        group: 'Actions',
        label: 'Upload an image to classify',
        Icon: Upload,
        kw: 'browse file choose',
        run: () => {
          navigate('/classify');
          window.setTimeout(() => document.querySelector('input[type=file]')?.click(), 250);
        },
      },
      {
        id: 'tour',
        group: 'Actions',
        label: 'Take the guided tour',
        Icon: Route,
        kw: 'walkthrough onboarding help',
        run: () => {
          navigate('/home');
          window.setTimeout(() => window.dispatchEvent(new Event('xai:start-tour')), 350);
        },
      },
      {
        id: 'theme',
        group: 'Actions',
        label: isDark ? 'Switch to light theme' : 'Switch to dark theme',
        Icon: isDark ? Sun : Moon,
        kw: 'appearance dark light mode',
        run: () => setTheme(isDark ? 'light' : 'dark'),
      },
      { id: 'public', group: 'Actions', label: 'Open public homepage', Icon: Globe, run: go('/'), kw: 'landing website' },
      {
        id: 'logout',
        group: 'Actions',
        label: 'Sign out',
        Icon: LogOut,
        kw: 'logout exit',
        run: async () => {
          await logout();
          navigate('/login');
        },
      }
    );
    return list;
  }, [navigate, isResearcher, isDark, setTheme, logout]);

  const filtered = useMemo(() => {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!tokens.length) return items;
    return items.filter((it) => {
      const hay = `${it.label} ${it.kw || ''} ${it.group}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
  }, [items, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [cursor, filtered]);

  const choose = (item) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => (filtered.length ? (c + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => (filtered.length ? (c - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(filtered[cursor]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  let lastGroup = '';
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-[70] flex items-start justify-center bg-black/60 px-4 pt-[14vh] backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            data-testid="command-palette"
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-center gap-3 border-b border-[var(--border)] px-4">
              <Search size={18} className="shrink-0 text-[var(--muted)]" />
              <input
                ref={inputRef}
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKeyDown}
                role="combobox"
                aria-expanded="true"
                aria-controls="palette-list"
                aria-activedescendant={filtered[cursor] ? `palette-${filtered[cursor].id}` : undefined}
                aria-label="Search pages and actions"
                placeholder="Search pages and actions..."
                className="h-14 w-full bg-transparent text-sm text-[var(--text)] outline-none placeholder:text-[var(--muted)]"
              />
              <kbd className="hidden shrink-0 rounded border border-[var(--border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--muted)] sm:block">
                Esc
              </kbd>
            </div>

            <div ref={listRef} id="palette-list" role="listbox" className="max-h-[52vh] overflow-y-auto p-2">
              {filtered.length === 0 && (
                <p className="px-3 py-8 text-center text-sm text-[var(--muted)]">
                  Nothing matches &ldquo;{query}&rdquo;
                </p>
              )}
              {filtered.map((it, i) => {
                const header = it.group !== lastGroup ? it.group : null;
                lastGroup = it.group;
                const active = i === cursor;
                return (
                  <div key={it.id}>
                    {header && (
                      <div className="px-3 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
                        {header}
                      </div>
                    )}
                    <button
                      type="button"
                      id={`palette-${it.id}`}
                      role="option"
                      aria-selected={active}
                      onMouseMove={() => setCursor(i)}
                      onClick={() => choose(it)}
                      className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm ${
                        active ? 'bg-[var(--selected)] text-[var(--accent)]' : 'text-[var(--text)]'
                      }`}
                    >
                      <it.Icon size={16} className="shrink-0" />
                      <span className="flex-1 truncate">{it.label}</span>
                      {active && <CornerDownLeft size={14} className="shrink-0 opacity-70" />}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--border)] px-4 py-2 text-[11px] text-[var(--muted)]">
              <span>↑↓ to move · Enter to open</span>
              <span>Tip: drop or paste an image anywhere</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
