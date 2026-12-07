import { useEffect, useRef, useState } from 'react';

function prefersReducedMotion() {
  try {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

/**
 * Eases a number from 0 to `value`. Re-runs whenever `value` changes.
 * With reduced motion enabled it jumps straight to the final value.
 */
export function useCountUp(value, { duration = 900, enabled = true } = {}) {
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [current, setCurrent] = useState(() => (enabled && !prefersReducedMotion() ? 0 : target));

  useEffect(() => {
    if (!enabled) return undefined;
    if (prefersReducedMotion() || duration <= 0) {
      setCurrent(target);
      return undefined;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3); // easeOutCubic
      setCurrent(target * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    setCurrent(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, enabled]);

  return enabled ? current : target;
}

/**
 * Counts up when scrolled into view (once). `value` may be a number or a
 * numeric string such as "98.47"; decimals follow the string's precision.
 */
export function CountUp({ value, decimals, duration = 1100, className = '' }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  const numeric = Number(value);
  const places =
    decimals ?? (typeof value === 'string' && value.includes('.') ? value.split('.')[1].length : 0);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    io.observe(node);
    return () => io.disconnect();
  }, []);

  const shown = useCountUp(numeric, { duration, enabled: visible });
  return (
    <span ref={ref} className={className}>
      {Number.isFinite(numeric) ? (visible ? shown : 0).toFixed(places) : String(value)}
    </span>
  );
}
