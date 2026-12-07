import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Minus, Move, Plus, RotateCcw } from 'lucide-react';

/**
 * Shared "linked view" for a set of heatmaps of the SAME image:
 *  - hovering a point on one map draws a crosshair at the same spot on all maps
 *  - zoom and pan are shared, so every method is always looking at the same region
 *
 * Coordinates are fractions (0..1) of the pane box. All panes in one provider must
 * therefore show their image with the same fit inside equally-sized square boxes.
 */

const MAX_ZOOM = 8;
const LinkedViewContext = createContext(null);

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function clampView(v) {
  const zoom = clamp(v.zoom, 1, MAX_ZOOM);
  return {
    zoom,
    x: clamp(v.x, 1 - zoom, 0),
    y: clamp(v.y, 1 - zoom, 0),
  };
}

export function LinkedViewProvider({ children }) {
  const [view, setViewState] = useState({ zoom: 1, x: 0, y: 0 });
  const [hover, setHover] = useState(null);
  const [linked, setLinked] = useState(true);

  const zoomAt = useCallback((factor, cx = 0.5, cy = 0.5) => {
    setViewState((v) => {
      const zoom = clamp(v.zoom * factor, 1, MAX_ZOOM);
      const px = (cx - v.x) / v.zoom;
      const py = (cy - v.y) / v.zoom;
      return clampView({ zoom, x: cx - px * zoom, y: cy - py * zoom });
    });
  }, []);

  const panBy = useCallback((dx, dy) => {
    setViewState((v) => clampView({ ...v, x: v.x + dx, y: v.y + dy }));
  }, []);

  const reset = useCallback(() => setViewState({ zoom: 1, x: 0, y: 0 }), []);

  const value = useMemo(
    () => ({ view, hover, setHover, linked, setLinked, zoomAt, panBy, reset }),
    [view, hover, linked, zoomAt, panBy, reset]
  );
  return <LinkedViewContext.Provider value={value}>{children}</LinkedViewContext.Provider>;
}

export function useLinkedView() {
  const ctx = useContext(LinkedViewContext);
  if (!ctx) throw new Error('useLinkedView must be used inside LinkedViewProvider');
  return ctx;
}

/** A square pane whose content follows the shared zoom/pan and shows the shared crosshair. */
export function LinkedPane({ children, className = '', onActivate, label }) {
  const { view, hover, setHover, linked, zoomAt, panBy } = useLinkedView();
  const ref = useRef(null);
  const drag = useRef(null);
  const [dragging, setDragging] = useState(false);

  // Ctrl/Cmd + wheel zooms around the cursor. Needs a non-passive native listener so we
  // can stop the browser from zooming the whole page.
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const onWheel = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const rect = node.getBoundingClientRect();
      const cx = (e.clientX - rect.left) / rect.width;
      const cy = (e.clientY - rect.top) / rect.height;
      zoomAt(e.deltaY < 0 ? 1.25 : 0.8, cx, cy);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const toFraction = (e) => {
    const rect = ref.current.getBoundingClientRect();
    return {
      x: clamp((e.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((e.clientY - rect.top) / rect.height, 0, 1),
      w: rect.width,
      h: rect.height,
    };
  };

  const onPointerMove = (e) => {
    const p = toFraction(e);
    setHover({ x: p.x, y: p.y });
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.lastX;
      const dy = e.clientY - d.lastY;
      d.lastX = e.clientX;
      d.lastY = e.clientY;
      d.moved += Math.abs(dx) + Math.abs(dy);
      panBy(dx / p.w, dy / p.h);
    }
  };

  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    drag.current = { lastX: e.clientX, lastY: e.clientY, moved: 0 };
    if (view.zoom > 1) {
      setDragging(true);
      try {
        ref.current.setPointerCapture(e.pointerId);
      } catch {
        // capture is best-effort
      }
    }
  };

  const endDrag = (e, cancelled = false) => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (d && !cancelled && d.moved < 5 && onActivate) onActivate(e);
  };

  return (
    <div
      ref={ref}
      role="img"
      aria-label={label}
      onPointerMove={onPointerMove}
      onPointerDown={onPointerDown}
      onPointerUp={endDrag}
      onPointerCancel={(e) => endDrag(e, true)}
      onPointerLeave={() => {
        setHover(null);
      }}
      className={`relative select-none overflow-hidden ${
        view.zoom > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : onActivate ? 'cursor-zoom-in' : 'cursor-crosshair'
      } ${className}`}
      style={{ touchAction: view.zoom > 1 ? 'none' : 'pan-y' }}
    >
      <div
        className="absolute inset-0 will-change-transform"
        style={{
          transformOrigin: '0 0',
          transform: `translate(${view.x * 100}%, ${view.y * 100}%) scale(${view.zoom})`,
        }}
      >
        {children}
      </div>

      {linked && hover && (
        <div className="pointer-events-none absolute inset-0" data-testid="linked-crosshair">
          <div
            className="absolute inset-y-0 w-px bg-[#38bdf8]/80"
            style={{ left: `${hover.x * 100}%` }}
          />
          <div
            className="absolute inset-x-0 h-px bg-[#38bdf8]/80"
            style={{ top: `${hover.y * 100}%` }}
          />
          <div
            className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#38bdf8] bg-[#38bdf8]/20 shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
            style={{ left: `${hover.x * 100}%`, top: `${hover.y * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}

/** Controls + live coordinate read-out for a LinkedViewProvider. */
export function LinkedToolbar({ className = '' }) {
  const { view, hover, linked, setLinked, zoomAt, reset } = useLinkedView();
  const imgX = hover ? clamp((hover.x - view.x) / view.zoom, 0, 1) : null;
  const imgY = hover ? clamp((hover.y - view.y) / view.zoom, 0, 1) : null;
  const btn =
    'inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--hover)] disabled:opacity-40';

  return (
    <div
      className={`flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-2.5 ${className}`}
      data-testid="linked-toolbar"
    >
      <button
        type="button"
        aria-pressed={linked}
        onClick={() => setLinked(!linked)}
        className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium ${
          linked
            ? 'border-[var(--accent)] bg-[var(--selected)] text-[var(--accent)]'
            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--secondary)]'
        }`}
      >
        <Crosshair size={14} />
        Linked crosshair {linked ? 'on' : 'off'}
      </button>

      <div className="flex items-center gap-1.5" role="group" aria-label="Zoom all heatmaps">
        <button type="button" aria-label="Zoom out" className={btn} disabled={view.zoom <= 1} onClick={() => zoomAt(0.8)}>
          <Minus size={15} />
        </button>
        <span className="min-w-12 text-center font-mono text-xs text-[var(--text)]" data-testid="linked-zoom">
          {Math.round(view.zoom * 100)}%
        </span>
        <button type="button" aria-label="Zoom in" className={btn} disabled={view.zoom >= MAX_ZOOM} onClick={() => zoomAt(1.25)}>
          <Plus size={15} />
        </button>
        <button type="button" aria-label="Reset zoom" className={btn} disabled={view.zoom === 1} onClick={reset}>
          <RotateCcw size={14} />
        </button>
      </div>

      <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--secondary)]" data-testid="linked-readout">
        {hover ? `x ${(imgX * 100).toFixed(1)}%  ·  y ${(imgY * 100).toFixed(1)}%` : 'x –  ·  y –'}
      </span>

      <span className="ml-auto hidden items-center gap-1.5 text-[11px] text-[var(--muted)] md:inline-flex">
        <Move size={12} />
        Ctrl/⌘ + scroll to zoom · drag to pan · all maps move together
      </span>
    </div>
  );
}
