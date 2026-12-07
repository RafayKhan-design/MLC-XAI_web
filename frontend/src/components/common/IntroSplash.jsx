import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

/**
 * Intro shown on every full page load / refresh: a satellite orbits a rotating
 * Earth, a scan sweep passes over it and land-cover labels lock on, while the
 * status line walks through what the platform does.
 *
 * - Plays once per page load (not on in-app navigation).
 * - Click, Esc or "Skip intro" dismisses it.
 * - Skipped for people who prefer reduced motion.
 * - Automated tests/dev can disable it with localStorage['xai-skip-intro'] = '1'.
 * - The labels on the globe are decorative; they are NOT model predictions.
 */

const TOTAL_MS = 3200;
const EXIT_S = 0.55;
const STATUS_LINES = [
  'Acquiring satellite imagery',
  'Classifying 46 land-cover classes',
  'Explaining every prediction',
];

let introPlayed = false;

function shouldPlay() {
  if (introPlayed) return false;
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    if (localStorage.getItem('xai-skip-intro') === '1') return false;
  } catch {
    // storage unavailable: just play
  }
  return true;
}

// Orbit in the globe's local frame (centre 200,200; tilted by the parent group).
const ORBIT_PATH = 'M 30 200 a 170 55 0 1 1 340 0 a 170 55 0 1 1 -340 0';
const ORBIT_SECONDS = 2.4;

function Satellite() {
  return (
    <g>
      <circle r="10" fill="#38bdf8" opacity="0.12" />
      <rect x="-17" y="-2.6" width="11" height="5.2" rx="0.8" fill="#0b2a44" stroke="#38bdf8" strokeWidth="0.8" />
      <rect x="6" y="-2.6" width="11" height="5.2" rx="0.8" fill="#0b2a44" stroke="#38bdf8" strokeWidth="0.8" />
      <path d="M-14 0h5M9 0h5" stroke="#38bdf8" strokeWidth="0.5" opacity="0.7" />
      <rect x="-5" y="-4" width="10" height="8" rx="1.6" fill="#e2f3ff" stroke="#38bdf8" strokeWidth="0.9" />
      <path d="M0 -4V-8" stroke="#e2f3ff" strokeWidth="0.8" />
      <circle cx="0" cy="-9" r="1.4" fill="#38bdf8">
        <animate attributeName="opacity" values="1;0.15;1" dur="0.8s" repeatCount="indefinite" />
      </circle>
    </g>
  );
}

function OrbitingSatellite() {
  return (
    <g>
      <Satellite />
      <animateMotion dur={`${ORBIT_SECONDS}s`} repeatCount="indefinite" path={ORBIT_PATH} />
    </g>
  );
}

// Decorative land patches that slide across the globe like a rotation.
const LAND = [
  { cx: 120, cy: 165, rx: 20, ry: 11 },
  { cx: 150, cy: 215, rx: 14, ry: 22 },
  { cx: 185, cy: 150, rx: 11, ry: 8 },
  { cx: 210, cy: 190, rx: 24, ry: 13 },
  { cx: 245, cy: 235, rx: 13, ry: 9 },
  { cx: 265, cy: 170, rx: 15, ry: 17 },
];

const LABELS = [
  { x: 140, y: 168, w: 48, text: 'forest', delay: 1.0 },
  { x: 205, y: 205, w: 62, text: 'farmland', delay: 1.55 },
  { x: 170, y: 243, w: 38, text: 'lake', delay: 2.1 },
];

function Globe() {
  return (
    <svg
      viewBox="20 85 360 230"
      className="h-full w-full overflow-visible"
      role="img"
      aria-label="Satellite orbiting the Earth"
    >
      <defs>
        <radialGradient id="xaiGlobeFill" cx="35%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#1d4a7a" />
          <stop offset="55%" stopColor="#0b1d33" />
          <stop offset="100%" stopColor="#050a12" />
        </radialGradient>
        <radialGradient id="xaiAtmosphere" cx="50%" cy="50%" r="50%">
          <stop offset="82%" stopColor="#38bdf8" stopOpacity="0" />
          <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.35" />
        </radialGradient>
        <linearGradient id="xaiScan" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0" />
          <stop offset="85%" stopColor="#38bdf8" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#bae6fd" stopOpacity="0.95" />
        </linearGradient>
        <clipPath id="xaiGlobeClip">
          <circle cx="200" cy="200" r="90" />
        </clipPath>
        <clipPath id="xaiBackHalf">
          <rect x="0" y="0" width="400" height="200" />
        </clipPath>
        <clipPath id="xaiFrontHalf">
          <rect x="0" y="200" width="400" height="200" />
        </clipPath>
      </defs>

      {/* faint background graticule */}
      <g stroke="#38bdf8" strokeOpacity="0.06">
        {[60, 120, 180, 240, 300, 360].map((p) => (
          <g key={p}>
            <line x1={p} y1="0" x2={p} y2="400" />
            <line x1="0" y1={p} x2="400" y2={p} />
          </g>
        ))}
      </g>

      {/* orbit – back half (behind the globe) */}
      <g transform="rotate(-22 200 200)">
        <path d={ORBIT_PATH} fill="none" stroke="#38bdf8" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="3 5" />
        <g clipPath="url(#xaiBackHalf)">
          <OrbitingSatellite />
        </g>
      </g>

      {/* globe */}
      <circle cx="200" cy="200" r="98" fill="url(#xaiAtmosphere)" />
      <circle cx="200" cy="200" r="90" fill="url(#xaiGlobeFill)" stroke="#38bdf8" strokeOpacity="0.5" />
      <g clipPath="url(#xaiGlobeClip)">
        {/* land sliding left = rotation */}
        <g>
          <animateTransform attributeName="transform" type="translate" from="0 0" to="-180 0" dur="3.2s" repeatCount="indefinite" />
          {[0, 180, 360].map((dx) => (
            <g key={dx} transform={`translate(${dx} 0)`}>
              {LAND.map((l, i) => (
                <ellipse key={i} {...l} fill="#34d399" fillOpacity={0.28 + (i % 3) * 0.07} />
              ))}
            </g>
          ))}
        </g>
        {/* meridians + parallels */}
        <g fill="none" stroke="#7dd3fc" strokeOpacity="0.28" strokeWidth="0.8">
          {[0, 1, 2].map((i) => (
            <ellipse key={i} cx="200" cy="200" ry="90">
              <animate attributeName="rx" values="6;90;6" dur="3.6s" begin={`${-i * 1.2}s`} repeatCount="indefinite" />
            </ellipse>
          ))}
          {[-60, -30, 0, 30, 60].map((y) => (
            <line key={y} x1="100" y1={200 + y} x2="300" y2={200 + y} />
          ))}
        </g>
        {/* scan sweep */}
        <rect x="100" y="95" width="200" height="34" fill="url(#xaiScan)">
          <animate attributeName="y" values="80;286;80" dur="2.4s" repeatCount="indefinite" />
        </rect>
        {/* shading */}
        <circle cx="200" cy="200" r="90" fill="none" stroke="#000" strokeOpacity="0.35" strokeWidth="14" />
      </g>

      {/* detection brackets (decorative) */}
      {LABELS.map((l) => (
        <g key={l.text} opacity="0">
          <animate attributeName="opacity" values="0;1;1;0.0" keyTimes="0;0.08;0.85;1" dur="1.4s" begin={`${l.delay}s`} fill="freeze" />
          <path
            d={`M${l.x} ${l.y + 7}v-7h7 M${l.x + l.w - 7} ${l.y}h7v7 M${l.x + l.w} ${l.y + 16}v7h-7 M${l.x + 7} ${l.y + 23}h-7v-7`}
            fill="none"
            stroke="#bae6fd"
            strokeWidth="1.2"
          />
          <text x={l.x + 4} y={l.y + 15} fontSize="8" fontFamily="ui-monospace, monospace" fill="#e0f2fe" letterSpacing="0.5">
            {l.text}
          </text>
        </g>
      ))}

      {/* orbit – front half (in front of the globe) */}
      <g transform="rotate(-22 200 200)">
        <g clipPath="url(#xaiFrontHalf)">
          <path d={ORBIT_PATH} fill="none" stroke="#38bdf8" strokeOpacity="0.5" strokeWidth="1" strokeDasharray="3 5" />
          <OrbitingSatellite />
        </g>
      </g>
    </svg>
  );
}

export function IntroSplash() {
  const [visible, setVisible] = useState(shouldPlay);
  const [line, setLine] = useState(0);

  const finish = useCallback(() => {
    introPlayed = true;
    setVisible(false);
  }, []);

  useEffect(() => {
    if (!visible) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const end = window.setTimeout(finish, TOTAL_MS);
    const step = window.setInterval(
      () => setLine((n) => Math.min(n + 1, STATUS_LINES.length - 1)),
      TOTAL_MS / STATUS_LINES.length
    );
    const onKey = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') finish();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(end);
      window.clearInterval(step);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [visible, finish]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="xai-intro"
          data-testid="intro-splash"
          role="status"
          aria-live="polite"
          aria-label="Loading MLC-XAI"
          className="fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#03060c] text-white"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.04 }}
          transition={{ duration: EXIT_S, ease: 'easeInOut' }}
          onClick={finish}
        >
          <div className="geo-grid pointer-events-none absolute inset-0 opacity-[0.07]" />
          <div className="pointer-events-none absolute left-1/2 top-[38%] h-[640px] w-[640px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-sky-500/10 blur-3xl" />

          <motion.div
            className="relative aspect-[360/230] w-[min(94vw,640px)]"
            initial={{ opacity: 0, scale: 0.86 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8, ease: 'easeOut' }}
          >
            <Globe />
          </motion.div>

          <div className="relative mt-2 flex flex-col items-center px-6 text-center">
            <motion.div
              className="text-[11px] font-semibold tracking-[0.28em] text-sky-300/80"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3, duration: 0.6 }}
            >
              REMOTE SENSING · EXPLAINABLE AI
            </motion.div>
            <motion.h1
              className="mt-3 font-heading text-3xl font-bold tracking-[0.14em] sm:text-4xl"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.45, duration: 0.7 }}
            >
              XAI <span className="font-light text-slate-500">/</span> LAND INTELLIGENCE
            </motion.h1>

            <div className="mt-4 h-6 text-sm text-slate-300">
              <AnimatePresence mode="wait">
                <motion.span
                  key={line}
                  className="inline-block"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.25 }}
                >
                  {STATUS_LINES[line]}
                  <span className="text-sky-400">…</span>
                </motion.span>
              </AnimatePresence>
            </div>

            <div className="mt-5 h-[3px] w-56 overflow-hidden rounded-full bg-white/10">
              <motion.div
                className="h-full rounded-full bg-sky-400"
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: TOTAL_MS / 1000, ease: 'easeInOut' }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              finish();
            }}
            className="absolute bottom-6 right-6 min-h-11 rounded-lg border border-white/15 px-4 text-xs font-medium tracking-wide text-slate-300 transition-colors hover:border-sky-400/60 hover:text-white"
          >
            Skip intro
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
