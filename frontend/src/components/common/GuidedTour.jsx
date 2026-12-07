import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';

/**
 * First-login walkthrough of the Home screen (upload -> result -> heatmaps -> history ->
 * shortcuts). Shows once per account on this browser; can be replayed from the command
 * palette or the "Take a tour" button on Home.
 *
 * Automated tests can suppress the automatic start with localStorage['xai-skip-tour']='1'.
 */

const PAD = 8;

function buildSteps(isResearcher) {
  return [
    {
      id: 'welcome',
      target: null,
      title: 'Welcome to MLC-XAI',
      body: 'A 30-second tour of how a satellite image becomes a prediction you can actually verify.',
    },
    {
      id: 'upload',
      target: '[data-tour="classify-card"]',
      title: '1 · Upload an image',
      body: 'Open Classify and choose a PNG or JPG (up to 10 MB). You can also drag a file anywhere on the page or paste it with Ctrl/⌘+V.',
    },
    {
      id: 'result',
      target: '[data-tour="hero-cta"]',
      title: '2 · Watch it get scanned',
      body: 'The scene is scanned, then you get the predicted class, an animated confidence ring and the top-5 probabilities.',
    },
    isResearcher
      ? {
          id: 'xai',
          target: '[data-tour="nav-explain"]',
          title: '3 · See why it decided that',
          body: 'Nine explainability heatmaps stream in per image. Hover one and a crosshair marks the same spot on all nine; zoom and pan move together. The Explainability Studio opens any of them full size.',
        }
      : {
          id: 'xai',
          target: '[data-tour="xai-card"]',
          title: '3 · Heatmaps are for Researchers',
          body: 'Your General User account returns the class, confidence and top-5. Researcher accounts also stream nine explainability heatmaps per image.',
        },
    {
      id: 'history',
      target: '[data-tour="nav-history"]',
      title: '4 · Everything is saved',
      body: 'Every prediction is stored on your account and listed on the History page, where you can delete one or clear all. Download a one-page PDF report from any result.',
    },
    {
      id: 'shortcuts',
      target: '[data-tour="cmdk"]',
      title: '5 · Shortcuts',
      body: 'Press Ctrl/⌘+K to jump anywhere or run an action. Drop an image anywhere to classify it. Replay this tour any time from the palette.',
    },
  ];
}

function visibleRect(selector) {
  if (!selector) return null;
  const el = document.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  return { el, top: r.top, left: r.left, width: r.width, height: r.height };
}

export function GuidedTour() {
  const { user, isResearcher } = useAuth();
  const location = useLocation();
  const steps = useMemo(() => buildSteps(isResearcher), [isResearcher]);
  const [active, setActive] = useState(false);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const [tipSize, setTipSize] = useState({ w: 360, h: 220 });
  const tipRef = useRef(null);
  const nextRef = useRef(null);

  const storageKey = user?.email ? `xai-tour-seen:${user.email}` : null;
  const step = steps[index];

  const finish = useCallback(() => {
    setActive(false);
    try {
      if (storageKey) localStorage.setItem(storageKey, '1');
    } catch {
      // ignore
    }
  }, [storageKey]);

  const start = useCallback(() => {
    setIndex(0);
    setActive(true);
  }, []);

  // First-login auto start (Home only, once per account per browser).
  useEffect(() => {
    if (!storageKey || location.pathname !== '/home') return undefined;
    let skip = false;
    try {
      skip = localStorage.getItem(storageKey) === '1' || localStorage.getItem('xai-skip-tour') === '1';
    } catch {
      skip = false;
    }
    if (skip) return undefined;
    const id = window.setTimeout(start, 900);
    return () => window.clearTimeout(id);
  }, [storageKey, location.pathname, start]);

  // Manual replay.
  useEffect(() => {
    window.addEventListener('xai:start-tour', start);
    return () => window.removeEventListener('xai:start-tour', start);
  }, [start]);

  // Leaving Home ends the tour.
  useEffect(() => {
    if (active && location.pathname !== '/home') setActive(false);
  }, [active, location.pathname]);

  const measure = useCallback(() => {
    const r = visibleRect(step?.target);
    setRect(r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null);
  }, [step]);

  // Scroll the target into view, then measure; keep in sync on resize/scroll.
  useEffect(() => {
    if (!active) return undefined;
    const found = visibleRect(step?.target);
    if (found?.el) found.el.scrollIntoView({ block: 'center', behavior: 'auto' });
    const id = window.setTimeout(measure, 60);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [active, step, measure]);

  useLayoutEffect(() => {
    if (!active || !tipRef.current) return;
    const b = tipRef.current.getBoundingClientRect();
    if (Math.abs(b.width - tipSize.w) > 1 || Math.abs(b.height - tipSize.h) > 1) {
      setTipSize({ w: b.width, h: b.height });
    }
  });

  useEffect(() => {
    if (active) nextRef.current?.focus();
  }, [active, index]);

  const next = useCallback(() => {
    setIndex((i) => {
      if (i >= steps.length - 1) {
        finish();
        return i;
      }
      return i + 1;
    });
  }, [steps.length, finish]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') finish();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, finish, next, back]);

  if (!active || !step) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const compact = vw < 640;
  let tipStyle;
  if (!rect || compact) {
    tipStyle = compact
      ? { left: 12, right: 12, bottom: 12 }
      : { left: Math.max(12, (vw - tipSize.w) / 2), top: Math.max(12, (vh - tipSize.h) / 2) };
  } else {
    const below = rect.top + rect.height + PAD + 14;
    const placeBelow = below + tipSize.h < vh - 12;
    const top = placeBelow ? below : Math.max(12, rect.top - PAD - 14 - tipSize.h);
    const left = Math.min(Math.max(12, rect.left + rect.width / 2 - tipSize.w / 2), vw - tipSize.w - 12);
    tipStyle = { top, left };
  }

  const isLast = index === steps.length - 1;

  return (
    <div className="fixed inset-0 z-[90]" data-testid="guided-tour" role="presentation">
      {/* click-blocker */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />

      {rect ? (
        <motion.div
          key={step.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="pointer-events-none absolute rounded-xl ring-2 ring-[#38bdf8]"
          style={{
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            boxShadow: '0 0 0 9999px rgba(3, 8, 16, 0.72), 0 0 24px 4px rgba(56,189,248,0.45)',
          }}
        />
      ) : (
        <div className="pointer-events-none absolute inset-0 bg-[#030810]/72" />
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={step.id}
          ref={tipRef}
          role="dialog"
          aria-modal="true"
          aria-label={step.title}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="absolute w-[min(360px,calc(100vw-24px))] rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl"
          style={tipStyle}
        >
          <button
            type="button"
            aria-label="Skip tour"
            onClick={finish}
            className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
          >
            <X size={16} />
          </button>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
            Step {index + 1} of {steps.length}
          </div>
          <h2 className="mt-1.5 pr-8 font-heading text-base font-semibold text-[var(--text)]">{step.title}</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--secondary)]">{step.body}</p>

          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="flex gap-1.5" aria-hidden="true">
              {steps.map((s, i) => (
                <span
                  key={s.id}
                  className={`h-1.5 rounded-full transition-all ${
                    i === index ? 'w-5 bg-[var(--accent)]' : 'w-1.5 bg-[var(--border)]'
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center gap-2">
              {index > 0 ? (
                <button
                  type="button"
                  onClick={back}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs font-medium text-[var(--text)] hover:bg-[var(--hover)]"
                >
                  <ArrowLeft size={14} />
                  Back
                </button>
              ) : (
                <button
                  type="button"
                  onClick={finish}
                  className="inline-flex min-h-10 items-center rounded-lg px-3 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)]"
                >
                  Skip
                </button>
              )}
              <button
                ref={nextRef}
                type="button"
                onClick={next}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--on-accent)] hover:brightness-110"
              >
                {isLast ? 'Done' : index === 0 ? 'Start tour' : 'Next'}
                {!isLast && <ArrowRight size={14} />}
              </button>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
