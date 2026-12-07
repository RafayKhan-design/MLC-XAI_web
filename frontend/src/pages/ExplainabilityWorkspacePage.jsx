import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Download, FileText, LayoutGrid, Scan, SlidersHorizontal, SquareSplitHorizontal } from 'lucide-react';
import { XAI_METHODS, formatClassName } from '../data/platformData';
import { useAuth } from '../context/AuthContext';
import { downloadBase64Png } from '../utils/download';
import { downloadPdfReport } from '../utils/pdfReport';
import { LinkedPane, LinkedToolbar, LinkedViewProvider } from '../components/xai/LinkedView';
import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';

export function ExplainabilityWorkspacePage() {
  const { lastClassification, user } = useAuth();
  const [selectedKey, setSelectedKey] = useState(XAI_METHODS[6].key); // score_cam default
  const [overlayOpacity, setOverlayOpacity] = useState(100);
  const [mode, setMode] = useState('compare'); // 'compare' | 'all'
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState('');

  if (!lastClassification || !lastClassification.result) {
    return (
      <PageTransition>
        <PageIntro
          eyebrow="Explainable AI"
          title="Look beyond the label."
          description="Inspect and compare all nine attribution maps generated from a real classification run."
        />
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
          <Scan size={36} className="mx-auto text-[var(--muted)]" />
          <h2 className="mt-4 font-heading text-xl font-semibold text-[var(--text)]">
            No active classification in this session
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--secondary)]">
            Classify a satellite image first to inspect its live heatmaps, adjust visual
            overlays, and compare methods side by side.
          </p>
          <Link
            to="/classify"
            className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--on-accent)]"
          >
            Open Classification
            <ArrowRight size={16} />
          </Link>
        </section>
      </PageTransition>
    );
  }

  const { previewDataUrl, result, xaiMaps, xaiSummary, filename } = lastClassification;
  const activeMethod = XAI_METHODS.find((m) => m.key === selectedKey) || XAI_METHODS[0];
  const entry = xaiMaps[activeMethod.key];
  const interpretation =
    entry?.finalText || entry?.explanation?.interpretation || activeMethod.description;

  const handlePdf = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    setPdfError('');
    try {
      await downloadPdfReport({
        filename: filename || 'image',
        result,
        previewSrc: previewDataUrl,
        xaiMaps,
        xaiSummary,
        roleLabel: user?.roleLabel || '',
      });
    } catch (err) {
      setPdfError(err?.message || 'Could not create the PDF report.');
    } finally {
      setPdfBusy(false);
    }
  };

  const modeBtn = (id, label, Icon) => (
    <button
      type="button"
      aria-pressed={mode === id}
      onClick={() => setMode(id)}
      className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
        mode === id
          ? 'bg-[var(--selected)] text-[var(--accent)]'
          : 'text-[var(--secondary)] hover:bg-[var(--hover)]'
      }`}
    >
      <Icon size={14} />
      {label}
    </button>
  );

  return (
    <PageTransition>
      <PageIntro
        eyebrow="Explainable AI Studio"
        title={`${formatClassName(result.class_name)} (${Number(result.confidence).toFixed(
          1
        )}%)`}
        description="Compare the original satellite scene against each of the nine attribution outputs. Hover to place a crosshair on every map at once."
        action={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handlePdf}
              disabled={pdfBusy}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--accent)]/50 bg-[var(--selected)] px-4 text-sm font-semibold text-[var(--accent)] transition hover:brightness-110 disabled:opacity-50"
            >
              <FileText size={16} />
              {pdfBusy ? 'Building PDF...' : 'PDF report'}
            </button>
            {entry && (
              <button
                type="button"
                onClick={() =>
                  downloadBase64Png(entry.image, `${result.class_name}-${activeMethod.key}.png`)
                }
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)] transition hover:brightness-110"
              >
                <Download size={16} />
                Download {activeMethod.label}
              </button>
            )}
          </div>
        }
      />

      {pdfError && (
        <div role="alert" className="mb-4 rounded-lg border border-red-400/40 bg-red-500/10 p-3 text-sm text-[var(--error)]">
          {pdfError}
        </div>
      )}

      {xaiSummary?.summary && (
        <div className="mb-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm leading-relaxed text-[var(--text)]">
          {xaiSummary.summary}
        </div>
      )}

      <LinkedViewProvider>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {/* Method Selector Pills */}
          <div className="flex flex-wrap gap-2">
            {XAI_METHODS.map((m) => {
              const active = m.key === activeMethod.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setSelectedKey(m.key)}
                  className={`min-h-10 rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--selected)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--secondary)] hover:bg-[var(--hover)]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
          <div
            role="group"
            aria-label="View mode"
            className="flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1"
          >
            {modeBtn('compare', 'Compare', SquareSplitHorizontal)}
            {modeBtn('all', 'All nine', LayoutGrid)}
          </div>
        </div>

        <LinkedToolbar className="mb-5" />

        {mode === 'compare' ? (
          /* Side-by-Side + Interactive Blend */
          <div
            className="mx-auto grid gap-4 lg:grid-cols-2"
            style={{ maxWidth: 'min(100%, calc(2 * min(52vh, 400px) + 1rem))' }}
            data-testid="compare-grid"
          >
            <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <div className="border-b border-[var(--border)] px-5 py-3.5 text-sm font-medium text-[var(--text)]">
                Original Satellite Image
              </div>
              <LinkedPane label="Original satellite image" className="aspect-square w-full bg-black/30">
                <img
                  src={previewDataUrl}
                  alt="Original uploaded satellite scene"
                  draggable={false}
                  className="absolute inset-0 h-full w-full object-contain"
                />
              </LinkedPane>
            </section>

            <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3.5">
                <span className="text-sm font-medium text-[var(--accent)]">
                  {activeMethod.label} Attribution
                </span>
                <label className="flex items-center gap-2 text-xs text-[var(--secondary)]">
                  <SlidersHorizontal size={13} />
                  Blend: {overlayOpacity}%
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={overlayOpacity}
                    onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                    className="w-24 accent-[var(--accent)]"
                  />
                </label>
              </div>
              <LinkedPane label={`${activeMethod.label} heatmap over the scene`} className="aspect-square w-full bg-black/30">
                {previewDataUrl && (
                  <img
                    src={previewDataUrl}
                    alt="Base scene"
                    draggable={false}
                    className="absolute inset-0 h-full w-full object-contain"
                  />
                )}
                {entry ? (
                  <img
                    src={`data:image/png;base64,${entry.image}`}
                    alt={activeMethod.label}
                    draggable={false}
                    style={{ opacity: overlayOpacity / 100 }}
                    className="absolute inset-0 h-full w-full object-contain transition-opacity"
                  />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center text-sm text-[var(--muted)]">
                    Output unavailable for this method.
                  </span>
                )}
              </LinkedPane>
            </section>
          </div>
        ) : (
          /* Contact sheet: all nine methods, one shared crosshair + zoom */
          <div
            className="mx-auto grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
            style={{ maxWidth: 'min(100%, calc(3 * min(38vh, 280px) + 2rem))' }}
            data-testid="all-nine-grid"
          >
            {XAI_METHODS.map((m) => {
              const e = xaiMaps[m.key];
              const active = m.key === activeMethod.key;
              return (
                <section
                  key={m.key}
                  className={`overflow-hidden rounded-xl border bg-[var(--surface)] ${
                    active ? 'border-[var(--accent)]' : 'border-[var(--border)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-2.5">
                    <span className={`text-sm font-medium ${active ? 'text-[var(--accent)]' : 'text-[var(--text)]'}`}>
                      {m.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedKey(m.key);
                        setMode('compare');
                      }}
                      className="text-xs text-[var(--muted)] hover:text-[var(--accent)]"
                    >
                      Open
                    </button>
                  </div>
                  <LinkedPane label={`${m.label} heatmap`} className="aspect-square w-full bg-black/30">
                    {e ? (
                      <img
                        src={`data:image/png;base64,${e.image}`}
                        alt={m.label}
                        draggable={false}
                        className="absolute inset-0 h-full w-full object-contain"
                      />
                    ) : (
                      <span className="absolute inset-0 flex items-center justify-center text-xs text-[var(--muted)]">
                        Output unavailable
                      </span>
                    )}
                  </LinkedPane>
                </section>
              );
            })}
          </div>
        )}
      </LinkedViewProvider>

      {/* Interpretation Details */}
      <section className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-base font-semibold text-[var(--text)]">
            {activeMethod.label} &mdash; Measured Interpretation
          </h2>
          <span className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-0.5 text-xs text-[var(--accent)]">
            {activeMethod.category}
          </span>
        </div>
        <p className="mt-3 text-sm leading-7 text-[var(--text)]">{interpretation}</p>
        <p className="mt-2 text-xs leading-6 text-[var(--muted)]">
          Method note: {activeMethod.what} {activeMethod.howToRead}
        </p>
      </section>
    </PageTransition>
  );
}
