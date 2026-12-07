import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Layers,
  Scan,
  Sparkles,
} from 'lucide-react';
import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Filler,
  Tooltip,
} from 'chart.js';
import * as historyService from '../services/historyService';
import { formatClassName } from '../data/platformData';
import { useTheme } from '../context/ThemeContext';
import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Filler,
  Tooltip
);

export function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { isDark } = useTheme();

  const classCanvasRef = useRef(null);
  const confCanvasRef = useRef(null);
  const dayCanvasRef = useRef(null);

  useEffect(() => {
    let active = true;
    historyService
      .getDashboardData()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Could not load dashboard statistics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!data || !data.total) return;

    const textColor = isDark ? '#94a3b8' : '#58677c';
    const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(23,36,58,0.08)';
    const accentColor = isDark ? '#38bdf8' : '#172b4d';

    const baseOpts = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
    };

    const charts = [];

    if (classCanvasRef.current) {
      const topClasses = (data.by_class || [])
        .slice()
        .sort((a, b) => b.count - a.count)
        .slice(0, 8);
      charts.push(
        new Chart(classCanvasRef.current, {
          type: 'bar',
          data: {
            labels: topClasses.map((x) => formatClassName(x.class_name)),
            datasets: [
              {
                data: topClasses.map((x) => x.count),
                backgroundColor: accentColor,
                borderRadius: 4,
              },
            ],
          },
          options: {
            ...baseOpts,
            indexAxis: 'y',
            scales: {
              x: {
                beginAtZero: true,
                ticks: { precision: 0, color: textColor },
                grid: { color: gridColor },
              },
              y: {
                ticks: { autoSkip: false, color: textColor },
                grid: { display: false },
              },
            },
          },
        })
      );
    }

    if (confCanvasRef.current) {
      charts.push(
        new Chart(confCanvasRef.current, {
          type: 'bar',
          data: {
            labels: (data.confidence_bins || []).map((b) => b.range),
            datasets: [
              {
                data: (data.confidence_bins || []).map((b) => b.count),
                backgroundColor: '#3b82f6',
                borderRadius: 4,
              },
            ],
          },
          options: {
            ...baseOpts,
            scales: {
              y: {
                beginAtZero: true,
                ticks: { precision: 0, color: textColor },
                grid: { color: gridColor },
              },
              x: {
                ticks: { maxRotation: 60, autoSkip: true, color: textColor },
                grid: { display: false },
              },
            },
          },
        })
      );
    }

    if (dayCanvasRef.current) {
      charts.push(
        new Chart(dayCanvasRef.current, {
          type: 'line',
          data: {
            labels: (data.per_day || []).map((x) => x.date),
            datasets: [
              {
                data: (data.per_day || []).map((x) => x.count),
                borderColor: '#34d399',
                backgroundColor: 'rgba(52,211,153,0.15)',
                fill: true,
                tension: 0.3,
                pointRadius: 3,
              },
            ],
          },
          options: {
            ...baseOpts,
            scales: {
              y: {
                beginAtZero: true,
                ticks: { precision: 0, color: textColor },
                grid: { color: gridColor },
              },
              x: {
                ticks: { color: textColor },
                grid: { color: gridColor },
              },
            },
          },
        })
      );
    }

    return () => {
      charts.forEach((c) => c.destroy());
    };
  }, [data, isDark]);

  return (
    <PageTransition>
      <PageIntro
        eyebrow="Workspace / Analytics"
        title="Dashboard"
        description="Live statistics computed from your latest 30 saved predictions."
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
        <div
          role="alert"
          className="mb-6 rounded-xl border border-red-400/40 bg-red-500/10 p-4 text-sm text-[var(--error)]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-[var(--border)] xai-skeleton"
            />
          ))}
        </div>
      ) : !data || data.total === 0 ? (
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
          <BarChart3 size={34} className="mx-auto text-[var(--muted)]" />
          <h2 className="mt-4 font-heading text-xl font-semibold text-[var(--text)]">
            No predictions yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--secondary)]">
            Classify a satellite image and your class distributions, confidence bins, and
            activity charts will appear here.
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
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-5">
            {[
              {
                label: 'Total predictions',
                value: data.total,
                Icon: Scan,
                sub: 'Latest saved runs',
              },
              {
                label: 'Unique classes',
                value: data.unique_classes,
                Icon: Layers,
                sub: 'Distinct MLRSNet labels',
              },
              {
                label: 'Average confidence',
                value:
                  data.avg_confidence !== null
                    ? `${Number(data.avg_confidence).toFixed(1)}%`
                    : '--',
                Icon: Sparkles,
                sub: 'Mean top-1 probability',
              },
              {
                label: 'High confidence (≥80%)',
                value: data.high_confidence,
                Icon: CheckCircle2,
                sub: 'Strong certainty predictions',
              },
            ].map(({ label, value, Icon, sub }) => (
              <div
                key={label}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-5"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="text-sm text-[var(--secondary)]">{label}</span>
                  <Icon size={17} className="text-[var(--muted)]" />
                </div>
                <div className="font-heading text-3xl font-semibold text-[var(--text)]">
                  {value}
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--muted)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                  {sub}
                </div>
              </div>
            ))}
          </div>

          {/* Charts */}
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
              <h2 className="mb-4 font-heading text-base font-semibold text-[var(--text)]">
                Top predicted classes
              </h2>
              <div className="relative h-64 sm:h-72">
                <canvas ref={classCanvasRef} />
              </div>
            </section>

            <section className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
              <h2 className="mb-4 font-heading text-base font-semibold text-[var(--text)]">
                Confidence distribution
              </h2>
              <div className="relative h-64 sm:h-72">
                <canvas ref={confCanvasRef} />
              </div>
            </section>
          </div>

          <section className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
            <h2 className="mb-4 font-heading text-base font-semibold text-[var(--text)]">
              Predictions per day
            </h2>
            <div className="relative h-56 sm:h-64">
              <canvas ref={dayCanvasRef} />
            </div>
          </section>
        </div>
      )}
    </PageTransition>
  );
}
