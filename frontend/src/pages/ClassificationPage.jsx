import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Columns2,
  Download,
  FileJson,
  FileText,
  Globe,
  Maximize2,
  Scan,
  Shield,
  Upload,
  X,
} from 'lucide-react';
import { motion } from 'framer-motion';
import {
  XAI_LABELS,
  XAI_METHODS,
  formatClassName,
  formatFileSize,
} from '../data/platformData';
import {
  streamSingleClassification,
  validateImageFile,
} from '../services/classificationService';
import { useAuth } from '../context/AuthContext';
import { downloadBase64Png, downloadJsonReport, fileToDataUrl } from '../utils/download';
import { downloadPdfReport } from '../utils/pdfReport';
import { LightboxModal } from '../components/common/LightboxModal';
import { ScanStage } from '../components/common/ScanStage';
import { ProbabilityDistribution } from '../components/common/ProbabilityDistribution';
import { CountUp, useCountUp } from '../components/common/CountUp';
import { LinkedPane, LinkedToolbar, LinkedViewProvider } from '../components/xai/LinkedView';
import { useUploadIntent } from '../context/UploadIntentContext';
import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';

export function ClassificationPage() {
  const { user, isResearcher, setLastClassification, refreshSession } = useAuth();
  const { pending, clearPending, pushFiles } = useUploadIntent();
  const navigate = useNavigate();

  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const resultsRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  // Durable (non-revocable) copy of the preview, handed to the Explainability
  // Workspace. A blob: URL would be revoked when this page unmounts.
  const dataUrlRef = useRef('');
  const [dragActive, setDragActive] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [stageText, setStageText] = useState('');
  const [error, setError] = useState('');

  const [result, setResult] = useState(null);
  const [xaiMaps, setXaiMaps] = useState({});
  const [xaiSummary, setXaiSummary] = useState(null);
  const [xaiTotal, setXaiTotal] = useState(9);
  const [xaiFinished, setXaiFinished] = useState(false);

  const [compareKey, setCompareKey] = useState('score_cam');
  const [showCompare, setShowCompare] = useState(false);
  const [lightbox, setLightbox] = useState(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [selectedXaiMethod, setSelectedXaiMethod] = useState('all');

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const routeMultipleFiles = (files) => {
    const list = Array.from(files || []);
    if (list.length <= 1) return false;
    if (!isResearcher) {
      setError('Batch classification is available from the Batch page.');
      return true;
    }
    pushFiles(list);
    navigate('/batch');
    return true;
  };

  const handleFileSelected = (file) => {
    setError('');
    if (!file) return;
    const validationError = validateImageFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const nextUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(nextUrl);
    dataUrlRef.current = '';
    fileToDataUrl(file)
      .then((url) => {
        dataUrlRef.current = url;
      })
      .catch(() => {
        dataUrlRef.current = '';
      });
  };

  // Image dropped anywhere on the page, pasted, or sent from the command palette.
  useEffect(() => {
    if (!pending?.files?.length) return;
    if (pending.files.length > 1) {
      if (isResearcher) {
        navigate('/batch');
      } else {
        setError('Batch classification is available from the Batch page.');
      }
    } else {
      handleFileSelected(pending.files[0]);
    }
    clearPending();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  const clearSelection = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl('');
    dataUrlRef.current = '';
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please select a PNG or JPG satellite image first.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 300000);

    setError('');
    setIsSubmitting(true);
    setStageText('Uploading & classifying...');
    setResult(null);
    setXaiMaps({});
    setXaiSummary(null);
    setXaiTotal(9);
    setXaiFinished(false);

    let latestResult = null;
    const accumulatedMaps = {};
    let latestSummary = null;

    try {
      await streamSingleClassification(selectedFile, {
        signal: controller.signal,
        xaiMethods: selectedXaiMethod === 'all' ? null : [selectedXaiMethod],
        onResult: (data) => {
          latestResult = data;
          setResult(data);
          setXaiTotal(data.xai_total || 9);
          setStageText(
            data.xai_available !== false
              ? 'Generating Explainable AI heatmaps...'
              : 'Classification complete'
          );
          if (window.innerWidth < 1024) {
            resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        },
        onXai: (data) => {
          accumulatedMaps[data.key] = {
            image: data.image,
            elapsed: data.elapsed,
            explanation: data.explanation,
          };
          setXaiMaps({ ...accumulatedMaps });
        },
        onXaiExplanations: (data) => {
          latestSummary = data;
          setXaiSummary(data);
          setXaiMaps((prev) => {
            const next = { ...prev };
            Object.entries(data.methods || {}).forEach(([key, text]) => {
              if (next[key] && text) {
                next[key] = {
                  ...next[key],
                  finalText: text,
                };
              }
            });
            return next;
          });
        },
        onDone: () => {
          setXaiFinished(true);
          setIsSubmitting(false);
          setStageText('');
          if (latestResult) {
            setLastClassification({
              filename: selectedFile.name,
              previewDataUrl: dataUrlRef.current || previewUrl,
              result: latestResult,
              xaiMaps: { ...accumulatedMaps },
              xaiSummary: latestSummary,
            });
          }
        },
      });
    } catch (err) {
      if (err.name === 'AbortError') {
        setError('The classification request timed out. Please try again.');
      } else {
        if (err.code === 'UNAUTHENTICATED') {
          await refreshSession();
        }
        setError(err.message || 'Classification failed.');
      }
      setIsSubmitting(false);
      setStageText('');
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const xaiDoneCount = Object.keys(xaiMaps).length;
  const visibleXaiMethods =
    selectedXaiMethod === 'all'
      ? XAI_METHODS
      : XAI_METHODS.filter((method) => method.key === selectedXaiMethod);
  const confidenceRaw = result ? Math.max(0, Math.min(100, Number(result.confidence) || 0)) : 0;
  const animatedConfidence = useCountUp(confidenceRaw, { duration: 1200, enabled: Boolean(result) });
  const confidencePct = Math.round(animatedConfidence);
  const ringCircumference = 2 * Math.PI * 55;
  const ringDash = `${(animatedConfidence / 100) * ringCircumference} ${ringCircumference}`;

  const handleDownloadReport = () => {
    if (!result) return;
    downloadJsonReport(
      {
        filename: selectedFile?.name || 'image',
        class_name: result.class_name,
        class_index: result.class_index,
        confidence: result.confidence,
        top5: result.top5,
        xai_summary: xaiSummary,
        xai_interpretations: Object.fromEntries(
          Object.entries(xaiMaps).map(([k, v]) => [
            k,
            v.finalText || v.explanation?.interpretation || '',
          ])
        ),
        exported_at: new Date().toISOString(),
      },
      `mlrsnet-${result.class_name}-report.json`
    );
  };

  const handleDownloadPdf = async () => {
    if (!result || pdfBusy) return;
    setPdfBusy(true);
    try {
      await downloadPdfReport({
        filename: selectedFile?.name || 'image',
        result,
        previewSrc: dataUrlRef.current || previewUrl,
        xaiMaps,
        xaiSummary,
        roleLabel: user?.roleLabel || '',
      });
    } catch (err) {
      setError(err?.message || 'Could not create the PDF report.');
    } finally {
      setPdfBusy(false);
    }
  };

  const sourceNote =
    xaiSummary &&
    (xaiSummary.source === 'ai-vision'
      ? `Written at run time by ${xaiSummary.model}, which inspected each heatmap's highlighted area.`
      : xaiSummary.source === 'ai'
      ? `Written at run time by ${xaiSummary.model} from measurements of each heatmap.`
      : 'Generated from quantitative measurements of each heatmap.');

  return (
    <PageTransition>
      <PageIntro
        eyebrow="Workspace / Classification"
        title="Satellite Image Classification"
        description={
          isResearcher
            ? 'Upload a satellite scene to stream predicted class probabilities and nine Explainable AI heatmaps.'
            : 'Upload a satellite scene to get its predicted MLRSNet land-cover class and confidence scores.'
        }
      />

      <div
        className={`grid gap-6 ${
          result ? 'lg:grid-cols-[1.05fr_1.15fr]' : 'lg:grid-cols-[1.7fr_1fr]'
        }`}
      >
        {/* Upload Column */}
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7">
          <div className="mb-5 flex items-center justify-between gap-3">
            <h2 className="font-heading text-base font-semibold text-[var(--text)]">
              Upload Satellite Image
            </h2>
            <span className="text-xs text-[var(--muted)]">PNG, JPG, JPEG &middot; Max 10 MB</span>
          </div>

          <form onSubmit={handleSubmit}>
            <input
              ref={fileInputRef}
              type="file"
              multiple={isResearcher}
              accept=".png,.jpg,.jpeg,image/png,image/jpeg,image/jpg"
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                if (!routeMultipleFiles(files) && files[0]) {
                  handleFileSelected(files[0]);
                }
                e.target.value = '';
              }}
            />

            {isSubmitting && previewUrl && (
              <ScanStage src={previewUrl} name={selectedFile?.name} stage={stageText} />
            )}

            <div
              role="button"
              tabIndex={0}
              aria-label="Choose a satellite image to upload"
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const files = Array.from(e.dataTransfer.files || []);
                if (!routeMultipleFiles(files) && files[0]) {
                  handleFileSelected(files[0]);
                }
              }}
              hidden={isSubmitting && Boolean(previewUrl)}
              className={`relative flex min-h-[250px] flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center transition-colors ${
                dragActive
                  ? 'border-[var(--accent)] bg-[var(--selected)]/60'
                  : 'border-[var(--muted)]/60 bg-[var(--surface-2)] hover:border-[var(--accent)]'
              }`}
            >
              <div className="mb-4 rounded-xl bg-[var(--selected)] p-3.5 text-[var(--accent)]">
                <Upload size={26} />
              </div>
              <p className="text-sm font-semibold text-[var(--text)]">
                Drag &amp; drop 1 satellite image here
              </p>
              <p className="mt-1.5 text-xs text-[var(--muted)]">
                {isResearcher
                  ? 'or click to browse 1 image for classification'
                  : 'or click to browse from your device'}
              </p>
              <span className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-medium text-[var(--text)]">
                {isResearcher ? 'Browse images' : 'Browse image'}
              </span>

            </div>

            {selectedFile && previewUrl && !isSubmitting && (
              <div className="mt-5 flex items-center gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3.5">
                <img
                  src={previewUrl}
                  alt={selectedFile.name}
                  className="h-20 w-24 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-[var(--text)]">
                    {selectedFile.name}
                  </div>
                  <div className="mt-1 text-xs text-[var(--muted)]">
                    {formatFileSize(selectedFile.size)} &middot; Ready for MLRSNet inference
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${selectedFile.name}`}
                  onClick={clearSelection}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
                >
                  <X size={18} />
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-400/40 bg-red-500/10 p-3.5 text-sm leading-6 text-[var(--error)]"
              >
                {error}
              </div>
            )}

            {isResearcher && (
              <div className="mt-5">
                <label
                  htmlFor="xai-method"
                  className="mb-2 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]"
                >
                  Explainability Method
                </label>
                <select
                  id="xai-method"
                  value={selectedXaiMethod}
                  onChange={(e) => setSelectedXaiMethod(e.target.value)}
                  disabled={isSubmitting}
                  className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 text-sm text-[var(--text)]"
                >
                  <option value="all">All 9 explainability methods</option>
                  {XAI_METHODS.map((method) => (
                    <option key={method.key} value={method.key}>
                      {method.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[var(--muted)]">
                {selectedFile ? '1 image selected' : 'No image selected'}
              </span>
              <button
                type="submit"
                disabled={!selectedFile || isSubmitting}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--on-accent)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Scan size={17} />
                {isSubmitting ? 'Analyzing...' : 'Classify Image'}
              </button>
            </div>
          </form>
        </section>

        {/* Right Column: Guidance before result OR Live Classification Result */}
        {!result ? (
          <aside className="space-y-5">
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
              <div className="mb-4 text-[var(--accent)]">
                <Globe size={25} />
              </div>
              <h2 className="font-heading text-base font-semibold text-[var(--text)]">
                From image to insight
              </h2>
              <div className="mt-4 space-y-4">
                {[
                  'Select a PNG or JPG aerial/satellite scene (up to 10 MB).',
                  'MLRSNet EfficientNet-B3 runs a 224×224 forward pass across 46 classes.',
                  isResearcher
                    ? 'Nine XAI heatmaps stream in real time as each method finishes.'
                    : 'View the predicted scene class, confidence, and top-5 probabilities.',
                ].map((step, i) => (
                  <div key={step} className="flex gap-3 text-sm leading-6">
                    <span className="font-mono font-semibold text-[var(--accent)]">
                      0{i + 1}
                    </span>
                    <span className="text-[var(--secondary)]">{step}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
              <h3 className="text-sm font-semibold text-[var(--text)]">
                {isResearcher ? 'Researcher XAI enabled' : 'General User workflow'}
              </h3>
              <p className="mt-2.5 text-sm leading-6 text-[var(--secondary)]">
                {isResearcher
                  ? 'Your Researcher account automatically streams Saliency, Gradient × Input, DeepLIFT, Integrated Gradients, SmoothGrad, SHAP, Score-CAM, Occlusion, and LIME.'
                  : 'Your General User account receives instant land-cover classification, top-5 probabilities, and saved history.'}
              </p>
            </section>
          </aside>
        ) : (
          <motion.section
            ref={resultsRef}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7"
          >
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-heading text-lg font-semibold text-[var(--text)]">
                Classification Result
              </h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={isSubmitting || pdfBusy}
                  title={isSubmitting ? 'Available when all explanations have finished' : 'One-page PDF report'}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--accent)]/50 bg-[var(--selected)] px-3 text-xs font-semibold text-[var(--accent)] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <FileText size={14} />
                  {pdfBusy ? 'Building PDF...' : 'PDF report'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadReport}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-medium text-[var(--text)] hover:bg-[var(--hover)]"
                >
                  <FileJson size={14} />
                  Export JSON
                </button>
              </div>
            </div>

            {/* Confidence Ring + Top Prediction */}
            <div className="grid items-center gap-6 sm:grid-cols-[auto_1fr]">
              <div className="relative mx-auto h-40 w-40 shrink-0 rounded-full bg-[var(--surface-2)] p-2">
                <svg className="h-full w-full -rotate-90" viewBox="0 0 120 120">
                  <circle
                    cx="60"
                    cy="60"
                    r="55"
                    fill="none"
                    stroke="var(--border)"
                    strokeWidth="8"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="55"
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={ringDash}
                    style={{ filter: 'drop-shadow(0 0 4px var(--accent))' }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-heading text-3xl font-bold text-[var(--accent)]">
                    {confidencePct}%
                  </span>
                  <span className="text-xs text-[var(--muted)]">Confidence</span>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--selected)]/40 p-5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
                  Top Prediction
                </div>
                <div className="mt-1.5 font-heading text-2xl font-bold capitalize text-[var(--text)] sm:text-3xl">
                  {formatClassName(result.class_name)}
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
                    <motion.div
                      className="h-full rounded-full bg-[var(--accent)]"
                      initial={{ width: 0 }}
                      animate={{ width: `${confidenceRaw}%` }}
                      transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </div>
                  <span className="font-mono text-sm font-semibold text-[var(--accent)]">
                    <CountUp value={confidenceRaw.toFixed(2)} duration={1200} />%
                  </span>
                </div>
              </div>
            </div>

            {/* Top 5 Probabilities */}
            <ProbabilityDistribution items={result.top5} />

            {!isResearcher && (
              <div className="mt-6 flex items-start gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-4 text-xs leading-5 text-[var(--secondary)]">
                <Shield size={16} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                <span>
                  Your account is a <strong>General User</strong> account: you receive the
                  classification result and top-5 probabilities. Explainability heatmaps and
                  attributions are available to <strong>Researcher</strong> accounts.
                </span>
              </div>
            )}
          </motion.section>
        )}
      </div>

      {/* Researcher XAI Insights Grid */}
      {result && result.xai_available !== false && isResearcher && (
        <LinkedViewProvider>
        <section className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-xl font-semibold text-[var(--text)]">
                Explainable AI Insights
              </h2>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {xaiFinished && xaiDoneCount >= xaiTotal
                  ? xaiTotal === 1
                    ? '1 explanation ready'
                    : `All ${xaiTotal} explanations ready`
                  : xaiFinished
                  ? `${xaiDoneCount} / ${xaiTotal} explanations completed`
                  : `Streaming explanations... ${xaiDoneCount} / ${xaiTotal}`}
              </p>
            </div>

            {xaiDoneCount > 0 && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowCompare((prev) => !prev)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--hover)]"
                >
                  <Columns2 size={15} />
                  {showCompare ? 'Hide Side-by-Side' : 'Compare with Original'}
                </button>
                <Link
                  to="/explain"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--selected)] px-3.5 text-xs font-medium text-[var(--accent)] hover:brightness-110"
                >
                  Open Explainability Studio
                  <ArrowRight size={14} />
                </Link>
              </div>
            )}
          </div>

          {/* Progress Bar */}
          <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
            <div
              className="h-full bg-[var(--accent)] transition-all duration-500"
              style={{ width: `${Math.min(100, (xaiDoneCount / xaiTotal) * 100)}%` }}
            />
          </div>

          {/* Runtime AI/Measured Summary */}
          {xaiSummary?.summary && (
            <div className="mb-6 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <p className="text-sm leading-relaxed text-[var(--text)]">
                {xaiSummary.summary}
              </p>
              {sourceNote && (
                <p className="mt-1.5 text-xs text-[var(--muted)]">{sourceNote}</p>
              )}
            </div>
          )}

          {/* Optional Side-by-Side Comparison Strip */}
          {showCompare && previewUrl && xaiDoneCount > 0 && (
            <div className="mb-6 rounded-xl border border-[var(--accent)]/40 bg-[var(--surface-2)] p-4 sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  Original vs. Attribution Comparison
                </h3>
                <select
                  aria-label="Select XAI method to compare"
                  value={compareKey}
                  onChange={(e) => setCompareKey(e.target.value)}
                  className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--text)]"
                >
                  {XAI_METHODS.filter((m) => xaiMaps[m.key]).map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-black/30">
                  <div className="border-b border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--secondary)]">
                    Original Satellite Image
                  </div>
                  <img
                    src={previewUrl}
                    alt="Original satellite input"
                    className="aspect-square max-h-80 w-full object-contain"
                  />
                </div>
                <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-black/30">
                  <div className="border-b border-[var(--border)] px-3 py-2 text-xs font-medium text-[var(--accent)]">
                    {XAI_LABELS[compareKey] || compareKey}
                  </div>
                  {xaiMaps[compareKey] ? (
                    <img
                      src={`data:image/png;base64,${xaiMaps[compareKey].image}`}
                      alt={XAI_LABELS[compareKey]}
                      className="aspect-square max-h-80 w-full object-contain"
                    />
                  ) : (
                    <div className="flex aspect-square max-h-80 items-center justify-center text-xs text-[var(--muted)]">
                      Waiting for method output...
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {xaiDoneCount > 0 && <LinkedToolbar className="mb-4" />}

          {/* Selected XAI cards */}
          <div
            className="mx-auto grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
            style={{ maxWidth: 'min(100%, calc(3 * min(38vh, 300px) + 2rem))' }}
            data-testid="xai-card-grid"
          >
            {visibleXaiMethods.map((m) => {
              const entry = xaiMaps[m.key];
              const interpretation =
                entry?.finalText || entry?.explanation?.interpretation || '';
              const whatItDoes = entry?.explanation?.what_it_does || m.what;

              return (
                <article
                  key={m.key}
                  className="flex flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-2)] transition-colors hover:border-[var(--accent)]/50"
                >
                  <div className="relative aspect-square overflow-hidden bg-black/40">
                    {entry ? (
                      <>
                        <LinkedPane
                          label={`${m.label} heatmap`}
                          className="h-full w-full"
                          onActivate={() =>
                            setLightbox({
                              src: `data:image/png;base64,${entry.image}`,
                              title: m.label,
                              subtitle: interpretation,
                              b64: entry.image,
                              key: m.key,
                            })
                          }
                        >
                          {previewUrl && (
                            <img
                              src={previewUrl}
                              alt=""
                              aria-hidden="true"
                              draggable={false}
                              className="absolute inset-0 h-full w-full object-cover"
                            />
                          )}
                          <motion.img
                            src={`data:image/png;base64,${entry.image}`}
                            alt={m.label}
                            draggable={false}
                            initial={{ opacity: 0, scale: 1.05 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
                            className="absolute inset-0 h-full w-full object-cover"
                          />
                          <motion.div
                            aria-hidden="true"
                            initial={{ left: '0%', opacity: 1 }}
                            animate={{ left: '100%', opacity: 0 }}
                            transition={{ duration: 0.9, ease: 'easeInOut' }}
                            className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#7dd3fc] shadow-[0_0_14px_3px_rgba(56,189,248,0.7)]"
                          />
                        </LinkedPane>
                        <div className="absolute right-2.5 top-2.5 flex gap-1.5">
                          <button
                            type="button"
                            aria-label={`Enlarge ${m.label}`}
                            onClick={() =>
                              setLightbox({
                                src: `data:image/png;base64,${entry.image}`,
                                title: m.label,
                                subtitle: interpretation,
                                b64: entry.image,
                                key: m.key,
                              })
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/70 text-white hover:bg-black/90"
                          >
                            <Maximize2 size={14} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Download ${m.label} PNG`}
                            onClick={() =>
                              downloadBase64Png(
                                entry.image,
                                `${result.class_name}-${m.key}.png`
                              )
                            }
                            className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/70 text-white hover:bg-black/90"
                          >
                            <Download size={14} />
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#050a12]">
                        {previewUrl && (
                          <img
                            src={previewUrl}
                            alt=""
                            aria-hidden="true"
                            className="absolute inset-0 h-full w-full object-cover opacity-30 blur-[2px]"
                          />
                        )}
                        {!xaiFinished && <div className="xai-scanline" />}
                        <span className="relative rounded-md bg-[#050a12]/80 px-2.5 py-1 font-mono text-[11px] text-sky-200">
                          Computing {m.label}...
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[var(--text)]">
                        {m.label}
                      </h3>
                      {entry?.elapsed !== undefined && (
                        <span className="font-mono text-[11px] text-[var(--muted)]">
                          {entry.elapsed}s
                        </span>
                      )}
                    </div>
                    <p
                      title={whatItDoes}
                      className="mt-1.5 text-xs leading-relaxed text-[var(--secondary)]"
                    >
                      {interpretation || m.description}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
        </LinkedViewProvider>
      )}

      <LightboxModal
        isOpen={Boolean(lightbox)}
        src={lightbox?.src || ''}
        title={lightbox?.title}
        subtitle={lightbox?.subtitle}
        onClose={() => setLightbox(null)}
        onDownload={
          lightbox?.b64
            ? () =>
                downloadBase64Png(
                  lightbox.b64,
                  `${result?.class_name || 'mlrsnet'}-${lightbox.key}.png`
                )
            : undefined
        }
      />
    </PageTransition>
  );
}
