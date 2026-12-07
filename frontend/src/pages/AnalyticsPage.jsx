import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Download,
  Layers,
  MousePointerClick,
  Scan,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Filler,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import * as historyService from '../services/historyService';
import { formatClassName } from '../data/platformData';
import { useTheme } from '../context/ThemeContext';
import { CountUp } from '../components/common/CountUp';
import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';

Chart.register(
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  DoughnutController,
  Filler,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip
);

/* ---- palette: fixed categorical order (blue, orange, aqua, yellow, magenta, green, violet) ---- */
const SERIES = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef'],
};
const OTHER = { light: '#9aa5b4', dark: '#6b7686' };
const MAX_CLASSES = 7;

const RANGES = [
  { id: 'all', label: 'All saved', ms: Infinity },
  { id: '7d', label: 'Last 7 days', ms: 7 * 86400000 },
  { id: '24h', label: 'Last 24 h', ms: 86400000 },
];

function alpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

const localDay = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayLabel = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString([], { month: 'short', day: 'numeric' });
};
const avg = (arr) => (arr.length ? arr.reduce((s, x) => s + x.conf, 0) / arr.length : 0);

function topClassesText(rows, n = 3) {
  const counts = {};
  rows.forEach((r) => {
    counts[r.cls] = (counts[r.cls] || 0) + 1;
  });
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([c, k]) => `${formatClassName(c)} ×${k}`)
    .join(', ');
}

function downloadCanvas(canvas, filename, background) {
  if (!canvas) return;
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext('2d');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, 0, 0);
  const a = document.createElement('a');
  a.href = out.toDataURL('image/png');
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function Segmented({ label, value, options, onChange }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1"
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition-colors ${
            value === o.id
              ? 'bg-[var(--selected)] text-[var(--accent)]'
              : 'text-[var(--secondary)] hover:bg-[var(--hover)]'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function ChartCard({ title, hint, actions, children, onDownload, testId }) {
  return (
    <section
      data-testid={testId}
      className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-base font-semibold text-[var(--text)]">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-[var(--muted)]">{hint}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          {onDownload && (
            <button
              type="button"
              aria-label={`Download ${title} as PNG`}
              title="Download PNG"
              onClick={onDownload}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--secondary)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
            >
              <Download size={15} />
            </button>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}

export function AnalyticsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { isDark } = useTheme();
  const mode = isDark ? 'dark' : 'light';

  // filters (global: range + minConf; cross-filters: cls / bin / day)
  const [range, setRange] = useState('all');
  const [minConf, setMinConf] = useState(0);
  const [cls, setCls] = useState(null);
  const [bin, setBin] = useState(null);
  const [day, setDay] = useState(null);
  // view options
  const [classView, setClassView] = useState('bars'); // bars | donut | table
  const [metric, setMetric] = useState('count'); // count | avg

  const classCanvasRef = useRef(null);
  const confCanvasRef = useRef(null);
  const dayCanvasRef = useRef(null);
  const chartsRef = useRef({});

  useEffect(() => {
    let active = true;
    historyService
      .getDashboardData()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load analytics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  /* ------------------------------ derived data ------------------------------ */
  const items = useMemo(
    () =>
      (data?.items || []).map((i) => {
        const t = new Date(i.created_at);
        const conf = Number(i.confidence) || 0;
        return {
          cls: i.class_name,
          conf,
          t,
          day: localDay(t),
          bin: Math.min(9, Math.floor(conf / 10)),
        };
      }),
    [data]
  );

  // Class colours follow the class (rank among ALL saved predictions), never the current filter.
  const classColorIndex = useMemo(() => {
    const counts = {};
    items.forEach((r) => {
      counts[r.cls] = (counts[r.cls] || 0) + 1;
    });
    const order = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
    return Object.fromEntries(order.map((c, i) => [c, i]));
  }, [items]);

  const derived = useMemo(() => {
    const now = Date.now();
    const rangeMs = RANGES.find((r) => r.id === range)?.ms ?? Infinity;
    const base = items.filter((r) => now - r.t.getTime() <= rangeMs && r.conf >= minConf);
    const pick = (arr, f) =>
      arr.filter(
        (r) =>
          (f.cls == null || r.cls === f.cls) &&
          (f.bin == null || r.bin === f.bin) &&
          (f.day == null || r.day === f.day)
      );

    // class rows (ignores the class filter itself so you can switch selection)
    const forClass = pick(base, { bin, day });
    const grouped = {};
    forClass.forEach((r) => {
      (grouped[r.cls] ||= []).push(r);
    });
    let classRows = Object.entries(grouped)
      .map(([c, rows]) => ({ cls: c, count: rows.length, avg: avg(rows) }))
      .sort((a, b) => b.count - a.count || a.cls.localeCompare(b.cls));
    if (classRows.length > MAX_CLASSES) {
      let head = classRows.slice(0, MAX_CLASSES);
      let tail = classRows.slice(MAX_CLASSES);
      const keep = cls && tail.find((r) => r.cls === cls);
      if (keep) {
        head = [...head.slice(0, MAX_CLASSES - 1), keep];
        tail = tail.filter((r) => r !== keep).concat(classRows.slice(MAX_CLASSES - 1, MAX_CLASSES));
      }
      const tailRows = tail.flatMap((r) => grouped[r.cls]);
      classRows = [
        ...head,
        { cls: null, other: tail.length, count: tailRows.length, avg: avg(tailRows) },
      ];
    }
    const classTotal = forClass.length;

    // confidence bins (ignores the bin filter)
    const forBin = pick(base, { cls, day });
    const binRows = Array.from({ length: 10 }, (_, b) => {
      const rows = forBin.filter((r) => r.bin === b);
      return { bin: b, count: rows.length, top: topClassesText(rows) };
    });

    // days (ignores the day filter); fill empty days when the span is short
    const forDay = pick(base, { cls, bin });
    const byDay = {};
    forDay.forEach((r) => {
      (byDay[r.day] ||= []).push(r);
    });
    let dayKeys = Object.keys(byDay).sort();
    if (dayKeys.length > 1) {
      const [y1, m1, d1] = dayKeys[0].split('-').map(Number);
      const [y2, m2, d2] = dayKeys[dayKeys.length - 1].split('-').map(Number);
      const span = Math.round((new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1)) / 86400000);
      if (span <= 45) {
        dayKeys = Array.from({ length: span + 1 }, (_, i) => localDay(new Date(y1, m1 - 1, d1 + i)));
      }
    }
    const dayRows = dayKeys.map((k) => {
      const rows = byDay[k] || [];
      return { day: k, count: rows.length, avg: rows.length ? avg(rows) : null, top: topClassesText(rows, 2) };
    });

    const final = pick(base, { cls, bin, day });
    const finalCounts = {};
    final.forEach((r) => {
      finalCounts[r.cls] = (finalCounts[r.cls] || 0) + 1;
    });
    const top = Object.entries(finalCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];

    return {
      classRows,
      classTotal,
      binRows,
      dayRows,
      kpi: {
        total: final.length,
        unique: Object.keys(finalCounts).length,
        avg: final.length ? avg(final) : null,
        high: final.filter((r) => r.conf >= 80).length,
        top: top ? { cls: top[0], count: top[1] } : null,
      },
    };
  }, [items, range, minConf, cls, bin, day]);

  const derivedRef = useRef(derived);
  derivedRef.current = derived;
  const selRef = useRef({});
  selRef.current = { cls, bin, day };

  const activeFilters = [
    range !== 'all' && { key: 'range', label: RANGES.find((r) => r.id === range).label, clear: () => setRange('all') },
    minConf > 0 && { key: 'min', label: `Confidence ≥ ${minConf}%`, clear: () => setMinConf(0) },
    cls && { key: 'cls', label: formatClassName(cls), clear: () => setCls(null) },
    bin != null && { key: 'bin', label: `Confidence ${bin * 10}–${bin * 10 + 10}%`, clear: () => setBin(null) },
    day && { key: 'day', label: dayLabel(day), clear: () => setDay(null) },
  ].filter(Boolean);
  const clearAll = () => {
    setRange('all');
    setMinConf(0);
    setCls(null);
    setBin(null);
    setDay(null);
  };

  /* --------------------------------- charts --------------------------------- */
  const hasData = Boolean(data && data.total);

  // Create charts (rebuilt only when the chart *kind* or theme changes).
  useEffect(() => {
    if (!hasData) return undefined;
    const textColor = isDark ? '#9c9c9c' : '#666666';
    const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(23,36,58,0.08)';
    const surface = isDark ? '#0f172a' : '#ffffff';
    const strong = isDark ? '#efefef' : '#191919';
    const blue = SERIES[mode][0];
    const tooltip = {
      backgroundColor: surface,
      titleColor: strong,
      bodyColor: textColor,
      borderColor: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(23,36,58,0.18)',
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
      boxPadding: 4,
      usePointStyle: true,
      titleFont: { weight: '600' },
    };
    const pointer = (evt, els) => {
      if (evt.native?.target) evt.native.target.style.cursor = els.length ? 'pointer' : 'default';
    };
    const common = { responsive: true, maintainAspectRatio: false, animation: { duration: 450 } };
    const charts = {};

    if (classCanvasRef.current && classView !== 'table') {
      const isDonut = classView === 'donut';
      charts.cls = new Chart(classCanvasRef.current, {
        type: isDonut ? 'doughnut' : 'bar',
        data: { labels: [], datasets: [{ data: [] }] },
        options: {
          ...common,
          ...(isDonut ? { cutout: '62%' } : { indexAxis: 'y', interaction: { mode: 'index', axis: 'y', intersect: false } }),
          plugins: {
            legend: { display: false },
            tooltip: {
              ...tooltip,
              callbacks: {
                title: (t) => t[0].label,
                label: (t) => {
                  const row = derivedRef.current.classRows[t.dataIndex];
                  const total = derivedRef.current.classTotal || 1;
                  return ` ${row.count} prediction${row.count === 1 ? '' : 's'} · ${((row.count / total) * 100).toFixed(0)}%`;
                },
                afterLabel: (t) => {
                  const row = derivedRef.current.classRows[t.dataIndex];
                  return ` Avg confidence ${row.avg.toFixed(1)}%`;
                },
                footer: (t) => (derivedRef.current.classRows[t[0].dataIndex].cls ? 'Click to filter everything' : ''),
              },
            },
          },
          onHover: (evt, els) => {
            const row = els.length ? derivedRef.current.classRows[els[0].index] : null;
            if (evt.native?.target) evt.native.target.style.cursor = row?.cls ? 'pointer' : 'default';
          },
          onClick: (_e, els) => {
            if (!els.length) return;
            const row = derivedRef.current.classRows[els[0].index];
            if (row?.cls) setCls((prev) => (prev === row.cls ? null : row.cls));
          },
          ...(isDonut
            ? {}
            : {
                scales: {
                  x: { beginAtZero: true, ticks: { precision: 0, color: textColor }, grid: { color: gridColor } },
                  y: { ticks: { autoSkip: false, color: textColor }, grid: { display: false } },
                },
              }),
        },
      });
    }

    if (confCanvasRef.current) {
      charts.bin = new Chart(confCanvasRef.current, {
        type: 'bar',
        data: { labels: [], datasets: [{ data: [] }] },
        options: {
          ...common,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              ...tooltip,
              callbacks: {
                title: (t) => `Confidence ${t[0].label}%`,
                label: (t) => ` ${t.parsed.y} prediction${t.parsed.y === 1 ? '' : 's'}`,
                afterLabel: (t) => {
                  const top = derivedRef.current.binRows[t.dataIndex].top;
                  return top ? ` ${top}` : '';
                },
                footer: () => 'Click to filter everything',
              },
            },
          },
          onHover: pointer,
          onClick: (_e, els) => {
            if (els.length) setBin((prev) => (prev === els[0].index ? null : els[0].index));
          },
          scales: {
            y: { beginAtZero: true, ticks: { precision: 0, color: textColor }, grid: { color: gridColor } },
            x: { ticks: { color: textColor }, grid: { display: false } },
          },
        },
      });
    }

    if (dayCanvasRef.current) {
      const crosshair = {
        id: 'crosshair',
        afterDatasetsDraw(chart) {
          const active = chart.tooltip?._active;
          if (!active?.length) return;
          const x = active[0].element.x;
          const { top, bottom } = chart.chartArea;
          const ctx = chart.ctx;
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(x, top);
          ctx.lineTo(x, bottom);
          ctx.lineWidth = 1;
          ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.35)' : 'rgba(23,36,58,0.35)';
          ctx.stroke();
          ctx.restore();
        },
      };
      charts.day = new Chart(dayCanvasRef.current, {
        type: 'line',
        data: { labels: [], datasets: [{ data: [] }] },
        plugins: [crosshair],
        options: {
          ...common,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              ...tooltip,
              callbacks: {
                title: (t) => dayLabel(derivedRef.current.dayRows[t[0].dataIndex].day),
                label: (t) => {
                  const row = derivedRef.current.dayRows[t.dataIndex];
                  return metric === 'count'
                    ? ` ${row.count} prediction${row.count === 1 ? '' : 's'}`
                    : row.avg == null
                    ? ' No predictions'
                    : ` Avg confidence ${row.avg.toFixed(1)}%`;
                },
                afterLabel: (t) => {
                  const row = derivedRef.current.dayRows[t.dataIndex];
                  return row.top ? ` ${row.top}` : '';
                },
                footer: () => 'Click to filter everything',
              },
            },
          },
          onHover: pointer,
          onClick: (_e, els) => {
            if (!els.length) return;
            const d = derivedRef.current.dayRows[els[0].index];
            if (d.count) setDay((prev) => (prev === d.day ? null : d.day));
          },
          scales: {
            y: {
              beginAtZero: true,
              ...(metric === 'avg' ? { max: 100 } : {}),
              ticks: { precision: 0, color: textColor },
              grid: { color: gridColor },
            },
            x: { ticks: { color: textColor, maxRotation: 0, autoSkip: true }, grid: { display: false } },
          },
        },
      });
    }

    chartsRef.current = charts;
    // push the current data in right away (animates from empty)
    syncCharts(charts, derivedRef.current, selRef.current, { mode, isDark, metric, classColorIndex, blue });
    return () => {
      Object.values(charts).forEach((c) => c.destroy());
      chartsRef.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasData, isDark, classView, metric]);

  // Update in place when filters / data change (keeps the chart, animates the change).
  useEffect(() => {
    syncCharts(chartsRef.current, derived, { cls, bin, day }, {
      mode,
      isDark,
      metric,
      classColorIndex,
      blue: SERIES[mode][0],
    });
  }, [derived, cls, bin, day, mode, isDark, metric, classColorIndex]);

  const surface = isDark ? '#0f172a' : '#ffffff';
  const emptySelection = hasData && derived.kpi.total === 0;

  return (
    <PageTransition>
      <PageIntro
        eyebrow="Workspace / Analytics"
        title="Analytics"
        description="Explore your latest 30 saved predictions. Click any bar, slice, column or point to filter every chart and number on the page."
        action={
          <Link
            to="/classify"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)] transition hover:brightness-110"
          >
            <Scan size={16} />
            New Classification
          </Link>
        }
      />

      {error && (
        <div role="alert" className="mb-6 rounded-xl border border-red-400/40 bg-red-500/10 p-4 text-sm text-[var(--error)]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl border border-[var(--border)] xai-skeleton" />
          ))}
        </div>
      ) : !hasData ? (
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
          <BarChart3 size={34} className="mx-auto text-[var(--muted)]" />
          <h2 className="mt-4 font-heading text-xl font-semibold text-[var(--text)]">No predictions yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--secondary)]">
            Classify a satellite image and your class distribution, confidence bins and activity charts will appear here.
          </p>
          <Link
            to="/classify"
            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--on-accent)]"
          >
            Go to Classification
            <ArrowRight size={16} />
          </Link>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Filter row */}
          <div className="flex flex-wrap items-center gap-3" data-testid="analytics-filters">
            <Segmented label="Time range" value={range} options={RANGES} onChange={setRange} />
            <label className="inline-flex min-h-11 items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs text-[var(--secondary)]">
              Min confidence
              <input
                type="range"
                min={0}
                max={95}
                step={5}
                value={minConf}
                onChange={(e) => setMinConf(Number(e.target.value))}
                aria-label="Minimum confidence"
                className="w-28 accent-[var(--accent)]"
              />
              <span className="w-9 font-mono text-[var(--text)]">{minConf}%</span>
            </label>
            <span className="ml-auto hidden items-center gap-1.5 text-[11px] text-[var(--muted)] md:inline-flex">
              <MousePointerClick size={13} />
              Click a bar, slice, column or point to cross-filter
            </span>
          </div>

          {activeFilters.length > 0 && (
            <div className="flex flex-wrap items-center gap-2" data-testid="active-filters">
              {activeFilters.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={f.clear}
                  aria-label={`Remove filter ${f.label}`}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-[var(--accent)]/50 bg-[var(--selected)] px-3 text-xs font-medium capitalize text-[var(--accent)] hover:brightness-110"
                >
                  {f.label}
                  <X size={13} />
                </button>
              ))}
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex min-h-8 items-center rounded-full px-3 text-xs text-[var(--muted)] hover:text-[var(--text)]"
              >
                Clear all
              </button>
            </div>
          )}

          {/* KPI Cards (always reflect the current selection) */}
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-5" data-testid="analytics-kpis">
            {[
              { label: 'Predictions', value: derived.kpi.total, Icon: Scan, sub: `of ${items.length} saved` },
              { label: 'Unique classes', value: derived.kpi.unique, Icon: Layers, sub: 'Distinct MLRSNet labels' },
              {
                label: 'Average confidence',
                value: derived.kpi.avg == null ? null : derived.kpi.avg.toFixed(1),
                suffix: '%',
                Icon: Sparkles,
                sub: 'Mean top-1 probability',
              },
              {
                label: 'High confidence (≥80%)',
                value: derived.kpi.high,
                Icon: CheckCircle2,
                sub: derived.kpi.total ? `${Math.round((derived.kpi.high / derived.kpi.total) * 100)}% of selection` : '—',
              },
            ].map(({ label, value, suffix, Icon, sub }) => (
              <div key={label} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="text-sm text-[var(--secondary)]">{label}</span>
                  <Icon size={17} className="text-[var(--muted)]" />
                </div>
                <div className="font-heading text-3xl font-semibold text-[var(--text)]">
                  {value == null ? '--' : <CountUp value={value} duration={700} />}
                  {value != null && suffix}
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--muted)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                  {sub}
                </div>
              </div>
            ))}
          </div>

          {derived.kpi.top && (
            <p className="text-sm text-[var(--secondary)]" data-testid="analytics-insight">
              Most frequent in this selection:{' '}
              <strong className="capitalize text-[var(--text)]">{formatClassName(derived.kpi.top.cls)}</strong> (
              {derived.kpi.top.count} of {derived.kpi.total})
            </p>
          )}
          {emptySelection && (
            <div role="status" className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--secondary)]">
              No predictions match these filters.{' '}
              <button type="button" onClick={clearAll} className="font-medium text-[var(--accent)] hover:underline">
                Clear filters
              </button>
            </div>
          )}

          {/* Charts */}
          <div className="grid gap-5 lg:grid-cols-2">
            <ChartCard
              testId="chart-classes"
              title="Predicted classes"
              hint="Click to filter by class"
              onDownload={
                classView === 'table' ? undefined : () => downloadCanvas(classCanvasRef.current, 'predicted-classes.png', surface)
              }
              actions={
                <Segmented
                  label="Class chart type"
                  value={classView}
                  onChange={setClassView}
                  options={[
                    { id: 'bars', label: 'Bars' },
                    { id: 'donut', label: 'Donut' },
                    { id: 'table', label: 'Table' },
                  ]}
                />
              }
            >
              {classView === 'table' ? (
                <div className="max-h-72 overflow-auto">
                  <table className="w-full text-sm" data-testid="class-table">
                    <thead>
                      <tr className="border-b border-[var(--border)] text-left text-[var(--muted)]">
                        <th className="py-2 pr-3 font-medium">Class</th>
                        <th className="py-2 pr-3 font-medium">Count</th>
                        <th className="py-2 pr-3 font-medium">Share</th>
                        <th className="py-2 font-medium">Avg confidence</th>
                      </tr>
                    </thead>
                    <tbody>
                      {derived.classRows.map((r) => (
                        <tr
                          key={r.cls || 'other'}
                          onClick={() => r.cls && setCls((p) => (p === r.cls ? null : r.cls))}
                          className={`border-b border-[var(--border)]/60 last:border-0 ${
                            r.cls ? 'cursor-pointer hover:bg-[var(--hover)]' : ''
                          } ${cls && r.cls === cls ? 'bg-[var(--selected)]' : ''}`}
                        >
                          <td className="py-2.5 pr-3 font-medium capitalize text-[var(--text)]">
                            {r.cls ? formatClassName(r.cls) : `Other (${r.other} classes)`}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[var(--text)]">{r.count}</td>
                          <td className="py-2.5 pr-3 font-mono text-[var(--secondary)]">
                            {((r.count / (derived.classTotal || 1)) * 100).toFixed(0)}%
                          </td>
                          <td className="py-2.5 font-mono text-[var(--secondary)]">{r.avg.toFixed(1)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <>
                  <div className={`relative ${classView === 'donut' ? 'h-52' : 'h-64 sm:h-72'}`}>
                    <canvas ref={classCanvasRef} aria-label="Predicted classes chart" role="img" />
                  </div>
                  {classView === 'donut' && (
                    <ul className="mt-4 grid gap-1.5 sm:grid-cols-2" data-testid="class-legend">
                      {derived.classRows.map((r) => {
                        const idx = r.cls ? classColorIndex[r.cls] : null;
                        const color = r.cls && idx < MAX_CLASSES ? SERIES[mode][idx] : OTHER[mode];
                        const selected = cls && r.cls === cls;
                        return (
                          <li key={r.cls || 'other'}>
                            <button
                              type="button"
                              disabled={!r.cls}
                              aria-pressed={Boolean(selected)}
                              onClick={() => setCls((p) => (p === r.cls ? null : r.cls))}
                              className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs ${
                                selected ? 'bg-[var(--selected)]' : 'hover:bg-[var(--hover)]'
                              } disabled:cursor-default`}
                            >
                              <span className="h-0.5 w-4 shrink-0 rounded" style={{ background: color, height: 4 }} />
                              <span className="flex-1 truncate capitalize text-[var(--text)]">
                                {r.cls ? formatClassName(r.cls) : `Other (${r.other})`}
                              </span>
                              <span className="font-mono text-[var(--secondary)]">{r.count}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
              )}
            </ChartCard>

            <ChartCard
              testId="chart-confidence"
              title="Confidence distribution"
              hint="Click a column to filter by confidence range"
              onDownload={() => downloadCanvas(confCanvasRef.current, 'confidence-distribution.png', surface)}
            >
              <div className="relative h-64 sm:h-72">
                <canvas ref={confCanvasRef} aria-label="Confidence distribution chart" role="img" />
              </div>
            </ChartCard>
          </div>

          <ChartCard
            testId="chart-timeline"
            title="Activity over time"
            hint="Hover for details · click a point to filter by day"
            onDownload={() => downloadCanvas(dayCanvasRef.current, 'activity-over-time.png', surface)}
            actions={
              <Segmented
                label="Timeline metric"
                value={metric}
                onChange={setMetric}
                options={[
                  { id: 'count', label: 'Predictions' },
                  { id: 'avg', label: 'Avg confidence' },
                ]}
              />
            }
          >
            <div className="relative h-56 sm:h-64">
              <canvas ref={dayCanvasRef} aria-label="Activity over time chart" role="img" />
            </div>
          </ChartCard>
        </div>
      )}
    </PageTransition>
  );
}

/* Push derived data + selection styling into the live Chart.js instances. */
function syncCharts(charts, d, sel, { mode, isDark, metric, classColorIndex, blue }) {
  if (!charts) return;
  const surface = isDark ? '#0f172a' : '#ffffff';
  const dim = 0.28;

  if (charts.cls) {
    const isDonut = charts.cls.config.type === 'doughnut';
    const rows = d.classRows;
    const colors = rows.map((r) => {
      const idx = r.cls ? classColorIndex[r.cls] : null;
      const c = isDonut ? (r.cls && idx < MAX_CLASSES ? SERIES[mode][idx] : OTHER[mode]) : blue;
      return sel.cls && r.cls !== sel.cls ? alpha(c, dim) : c;
    });
    charts.cls.data.labels = rows.map((r) => (r.cls ? formatClassName(r.cls) : `Other (${r.other})`));
    const ds = charts.cls.data.datasets[0];
    ds.data = rows.map((r) => r.count);
    ds.backgroundColor = colors;
    if (isDonut) {
      ds.borderColor = surface;
      ds.borderWidth = 2;
      ds.hoverOffset = 8;
    } else {
      ds.borderRadius = 4;
      ds.maxBarThickness = 22;
    }
    charts.cls.update();
  }

  if (charts.bin) {
    const ds = charts.bin.data.datasets[0];
    charts.bin.data.labels = d.binRows.map((r) => `${r.bin * 10}–${r.bin * 10 + 10}`);
    ds.data = d.binRows.map((r) => r.count);
    ds.backgroundColor = d.binRows.map((r) => (sel.bin != null && r.bin !== sel.bin ? alpha(blue, dim) : blue));
    ds.hoverBackgroundColor = blue;
    ds.borderRadius = 4;
    charts.bin.update();
  }

  if (charts.day) {
    const ds = charts.day.data.datasets[0];
    charts.day.data.labels = d.dayRows.map((r) => dayLabel(r.day));
    ds.data = d.dayRows.map((r) => (metric === 'count' ? r.count : r.avg));
    ds.spanGaps = true;
    ds.borderColor = blue;
    ds.backgroundColor = alpha(blue, 0.14);
    ds.fill = true;
    ds.cubicInterpolationMode = 'monotone';
    ds.borderWidth = 2;
    ds.pointRadius = d.dayRows.map((r) => (sel.day === r.day ? 7 : r.count ? 4 : 0));
    ds.pointHoverRadius = 8;
    ds.pointBackgroundColor = d.dayRows.map((r) => (sel.day === r.day ? '#ffffff' : blue));
    ds.pointBorderColor = d.dayRows.map(() => blue);
    ds.pointBorderWidth = d.dayRows.map((r) => (sel.day === r.day ? 3 : 2));
    charts.day.update();
  }
}
