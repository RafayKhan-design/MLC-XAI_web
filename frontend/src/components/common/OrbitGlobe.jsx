import { useEffect, useRef } from 'react';

/**
 * Landing-page hero globe: a slowly rotating point-cloud Earth with a satellite on an
 * inclined orbit, a scan footprint under the satellite and land-cover labels locking on.
 *
 * Purely decorative (aria-hidden): the globe has no map data and the labels are NOT model
 * predictions - they are class names from the 46-class label set, cycled for effect.
 * Drag to spin it. Static single frame when the visitor prefers reduced motion; the loop
 * pauses while the canvas is off screen or the tab is hidden.
 */

const LABELS = ['forest', 'farmland', 'harbor port', 'lake', 'airport', 'desert', 'beach', 'railway'];
const SKY = '56,189,248';
const POINTS = (() => {
  // Fibonacci sphere
  const n = 1100;
  const out = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i += 1) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    out.push([Math.cos(th) * r, y, Math.sin(th) * r]);
  }
  return out;
})();

// Orbit basis: circle in the XZ plane, tilted about X then turned about Y.
const TILT = 0.95;
const TURN = -0.45;
function orbitPoint(theta, radius) {
  let x = Math.cos(theta) * radius;
  let y = 0;
  let z = Math.sin(theta) * radius;
  // tilt about X
  const y1 = y * Math.cos(TILT) - z * Math.sin(TILT);
  const z1 = y * Math.sin(TILT) + z * Math.cos(TILT);
  y = y1;
  z = z1;
  // turn about Y
  const x2 = x * Math.cos(TURN) + z * Math.sin(TURN);
  const z2 = -x * Math.sin(TURN) + z * Math.cos(TURN);
  return [x2, y, z2];
}

function rotY(p, a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
}

export function OrbitGlobe({ className = '' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    let w = 0;
    let h = 0;
    let raf = 0;
    let running = false;
    let visible = true;
    let lambda = 0.6;
    let velocity = 0.16; // rad/s base spin
    let dragging = false;
    let lastX = 0;
    let last = performance.now();
    let clock = reduced ? 2.2 : 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (reduced || !running) draw();
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const R = Math.min(w, h) * 0.235;
      const cx = w / 2;
      const cy = h * 0.385;
      const orbitR = R * 1.55;
      const proj = (p, scale) => [cx + p[0] * scale, cy - p[1] * scale];

      // atmosphere glow
      const glow = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.55);
      glow.addColorStop(0, `rgba(${SKY},0.30)`);
      glow.addColorStop(1, `rgba(${SKY},0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.55, 0, Math.PI * 2);
      ctx.fill();

      // orbit ring, back half (hidden behind the globe)
      const ringSteps = 120;
      const drawRing = (front) => {
        ctx.beginPath();
        let pen = false;
        for (let i = 0; i <= ringSteps; i += 1) {
          const p = orbitPoint((i / ringSteps) * Math.PI * 2, orbitR / R);
          const isFront = p[2] >= 0;
          if (isFront !== front) {
            pen = false;
            continue;
          }
          const [x, y] = proj(p, R);
          if (!pen) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          pen = true;
        }
        ctx.strokeStyle = `rgba(${SKY},${front ? 0.5 : 0.22})`;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      };
      drawRing(false);

      // sphere body
      const body = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
      body.addColorStop(0, '#1d4a7a');
      body.addColorStop(0.6, '#0b1d33');
      body.addColorStop(1, '#050a12');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(${SKY},0.55)`;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // graticule
      ctx.lineWidth = 0.7;
      const line = (pts) => {
        ctx.beginPath();
        let pen = false;
        pts.forEach((p) => {
          const q = rotY(p, lambda);
          if (q[2] <= 0) {
            pen = false;
            return;
          }
          const [x, y] = proj(q, R);
          if (!pen) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          pen = true;
        });
        ctx.stroke();
      };
      ctx.strokeStyle = `rgba(${SKY},0.16)`;
      for (let lat = -60; lat <= 60; lat += 30) {
        const la = (lat * Math.PI) / 180;
        const pts = [];
        for (let lon = 0; lon <= 360; lon += 6) {
          const lo = (lon * Math.PI) / 180;
          pts.push([Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)]);
        }
        line(pts);
      }
      for (let lon = 0; lon < 360; lon += 30) {
        const lo = (lon * Math.PI) / 180;
        const pts = [];
        for (let lat = -90; lat <= 90; lat += 6) {
          const la = (lat * Math.PI) / 180;
          pts.push([Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)]);
        }
        line(pts);
      }

      // point cloud
      for (let i = 0; i < POINTS.length; i += 1) {
        const q = rotY(POINTS[i], lambda);
        if (q[2] <= 0.02) continue;
        const [x, y] = proj(q, R);
        ctx.fillStyle = `rgba(${SKY},${0.12 + q[2] * 0.55})`;
        ctx.fillRect(x - 0.7, y - 0.7, 1.4 + q[2] * 0.6, 1.4 + q[2] * 0.6);
      }

      // satellite
      const theta = clock * 0.75;
      const sp = orbitPoint(theta, orbitR / R);
      const [sx, sy] = proj(sp, R);
      const front = sp[2] >= 0;

      // trail
      ctx.lineCap = 'round';
      for (let k = 1; k <= 26; k += 1) {
        const a = orbitPoint(theta - (k - 1) * 0.028, orbitR / R);
        const b = orbitPoint(theta - k * 0.028, orbitR / R);
        const hidden = (p) => p[2] < 0 && p[0] * p[0] + p[1] * p[1] < 1;
        if (hidden(a) || hidden(b)) continue;
        const [ax, ay] = proj(a, R);
        const [bx, by] = proj(b, R);
        ctx.strokeStyle = `rgba(125,211,252,${0.55 * (1 - k / 27)})`;
        ctx.lineWidth = 2.2 * (1 - k / 30);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }

      // scan footprint on the surface under the satellite (only while it is in front)
      if (front) {
        const len = Math.hypot(sp[0], sp[1], sp[2]);
        const foot = [sp[0] / len, sp[1] / len, sp[2] / len];
        const [fx, fy] = proj(foot, R);
        const beam = ctx.createLinearGradient(sx, sy, fx, fy);
        beam.addColorStop(0, `rgba(${SKY},0.55)`);
        beam.addColorStop(1, `rgba(${SKY},0.05)`);
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(fx - 9, fy + 3);
        ctx.lineTo(fx + 9, fy - 3);
        ctx.closePath();
        ctx.fill();

        const pulse = 0.5 + 0.5 * Math.sin(clock * 6);
        ctx.strokeStyle = `rgba(186,230,253,${0.5 + pulse * 0.4})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.ellipse(fx, fy, 8 + pulse * 3, 5 + pulse * 2, 0, 0, Math.PI * 2);
        ctx.stroke();

        // label locks on to the footprint
        const label = LABELS[Math.floor(clock / 1.9) % LABELS.length];
        const phase = (clock % 1.9) / 1.9;
        const alpha = Math.min(1, phase * 6) * Math.min(1, (1 - phase) * 6);
        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        const tw = ctx.measureText(label).width + 14;
        const lx = Math.min(w - tw - 6, Math.max(6, fx + 14));
        const ly = fy - 24;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = 'rgba(5,10,18,0.88)';
        ctx.strokeStyle = `rgba(${SKY},0.8)`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(lx, ly, tw, 18, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#bae6fd';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, lx + 7, ly + 9.5);
        ctx.strokeStyle = `rgba(${SKY},0.6)`;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(lx + 4, ly + 18);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // orbit ring, front half
      drawRing(true);

      // satellite sprite (faces along its orbit)
      const ahead = orbitPoint(theta + 0.05, orbitR / R);
      const [ax, ay] = proj(ahead, R);
      const ang = Math.atan2(ay - sy, ax - sx);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ang);
      const dim = front ? 1 : 0.55;
      ctx.globalAlpha = dim;
      ctx.fillStyle = `rgba(${SKY},0.18)`;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0b2a44';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1;
      ctx.fillRect(-4, -9, 8, 5);
      ctx.strokeRect(-4, -9, 8, 5);
      ctx.fillRect(-4, 4, 8, 5);
      ctx.strokeRect(-4, 4, 8, 5);
      ctx.fillStyle = '#e2f3ff';
      ctx.fillRect(-4, -3, 8, 6);
      ctx.strokeRect(-4, -3, 8, 6);
      ctx.restore();
      ctx.globalAlpha = 1;
    };

    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      clock += dt;
      if (!dragging) {
        lambda += velocity * dt;
        velocity += (0.16 - velocity) * Math.min(1, dt * 2); // ease back to base spin
      }
      draw();
      raf = requestAnimationFrame(loop);
    };

    const start = () => {
      if (reduced || running || !visible || document.hidden) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    const onPointerDown = (e) => {
      dragging = true;
      lastX = e.clientX;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // best effort
      }
    };
    const onPointerMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      lambda -= dx * 0.008;
      velocity = Math.max(-1.6, Math.min(1.6, -dx * 0.06));
      if (!running) draw();
    };
    const onPointerUp = () => {
      dragging = false;
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(
      (entries) => {
        visible = entries.some((en) => en.isIntersecting);
        if (visible) start();
        else stop();
      },
      { threshold: 0.05 }
    );
    io.observe(canvas);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', onVis);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    resize();
    start();

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      data-testid="orbit-globe"
      aria-hidden="true"
      className={`block h-full w-full cursor-grab touch-pan-y active:cursor-grabbing ${className}`}
    />
  );
}
