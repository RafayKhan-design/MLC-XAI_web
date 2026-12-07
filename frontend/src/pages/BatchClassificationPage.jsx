import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Layers,
  Maximize2,
  Upload,
  X,
} from 'lucide-react';
import { XAI_LABELS, XAI_METHODS, formatClassName, formatFileSize } from '../data/platformData';
import {
  streamBatchClassification,
  validateImageFile,
} from '../services/classificationService';
import { useAuth } from '../context/AuthContext';
import { downloadBase64Png } from '../utils/download';
import { useUploadIntent } from '../context/UploadIntentContext';
import { LightboxModal } from '../components/common/LightboxModal';
import { ProbabilityDistribution } from '../components/common/ProbabilityDistribution';
import { PageIntro, PageTransition } from '../components/common/MotionPrimitives';

export function BatchClassificationPage() {
  const { isResearcher, refreshSession } = useAuth();
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);

  const [selectedFiles, setSelectedFiles] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [computingXai, setComputingXai] = useState(false);

  const [cards, setCards] = useState({});
  const [expandedCards, setExpandedCards] = useState({});
  const [lightbox, setLightbox] = useState(null);
  const [selectedXaiMethod, setSelectedXaiMethod] = useState('all');

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const addFiles = (incomingList) => {
    setError('');
    const incoming = Array.from(incomingList || []);
    if (!incoming.length) return;

    const valid = [];
    for (const file of incoming) {
      const err = validateImageFile(file);
      if (err) {
        setError(err);
        continue;
      }
      valid.push(file);
    }

    setSelectedFiles((prev) => {
      const remaining = 5 - prev.length;
      if (valid.length > remaining) {
        setError(`Maximum 5 images per batch. Added ${Math.max(0, remaining)} image(s).`);
      }
      return [...prev, ...valid.slice(0, Math.max(0, remaining))];
    });
  };

  // Images dropped anywhere / pasted / sent from the command palette.
  const { pending, clearPending } = useUploadIntent();
  useEffect(() => {
    if (!pending?.files?.length) return;
    addFiles(pending.files);
    clearPending();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  const removeFile = (idx) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (selectedFiles.length < 2) {
      setError('Batch classification requires at least 2 PNG or JPG images. Add another image.');
      return;
    }
    if (selectedFiles.length > 5) {
      setError('Maximum 5 images are allowed per batch.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError('');
    setIsSubmitting(true);
    setComputingXai(false);
    setCards({});
    setExpandedCards({});

    try {
      await streamBatchClassification(selectedFiles, {
        signal: controller.signal,
        xaiMethods: selectedXaiMethod === 'all' ? null : [selectedXaiMethod],
        onImageResult: (event) => {
          if (event.xai_available !== false) {
            setComputingXai(true);
          }
          setCards((prev) => ({
            ...prev,
            [event.index]: {
              ...event,
              xaiList: [],
              xaiMap: {},
              summary: '',
              sourceNote: '',
            },
          }));
        },
        onImageError: (event) => {
          setCards((prev) => ({
            ...prev,
            [event.index]: {
              index: event.index,
              filename: event.filename,
              error: event.error,
            },
          }));
        },
        onXai: (event) => {
          setCards((prev) => {
            const target = prev[event.index];
            if (!target) return prev;
            const nextMap = {
              ...target.xaiMap,
              [event.key]: {
                key: event.key,
                image: event.image,
                elapsed: event.elapsed,
                explanation: event.explanation,
              },
            };
            return {
              ...prev,
              [event.index]: {
                ...target,
                xaiMap: nextMap,
                xaiList: Object.values(nextMap),
              },
            };
          });
          setExpandedCards((prev) => ({ ...prev, [event.index]: true }));
        },
        onXaiExplanations: (event) => {
          const sourceNote =
            event.source === 'ai-vision'
              ? `Explanations written at run time by ${event.model}, which inspected each heatmap's highlighted area.`
              : event.source === 'ai'
              ? `Explanations written at run time by ${event.model} from measurements of each heatmap.`
              : 'Explanations generated from measurements of each heatmap.';

          setCards((prev) => {
            const target = prev[event.index];
            if (!target) return prev;
            const nextMap = { ...target.xaiMap };
            Object.entries(event.methods || {}).forEach(([k, text]) => {
              if (nextMap[k] && text) {
                nextMap[k] = { ...nextMap[k], finalText: text };
              }
            });
            return {
              ...prev,
              [event.index]: {
                ...target,
                xaiMap: nextMap,
                xaiList: Object.values(nextMap),
                summary: event.summary || '',
                sourceNote,
              },
            };
          });
        },
        onDone: () => {
          setIsSubmitting(false);
          setComputingXai(false);
        },
      });
    } catch (err) {
      if (err.code === 'UNAUTHENTICATED') {
        await refreshSession();
      }
      setError(err.message || 'Batch classification failed.');
      setIsSubmitting(false);
      setComputingXai(false);
    }
  };

  const orderedCards = Object.values(cards).sort((a, b) => a.index - b.index);

  return (
    <PageTransition>
      <PageIntro
        eyebrow="Workspace / Batch"
        title="Batch Image Classification"
        description={
          isResearcher
            ? 'Upload up to 5 satellite images — predictions and nine XAI heatmaps stream in as each image is analysed.'
            : 'Upload up to 5 satellite images and receive predictions and confidence scores for each scene.'
        }
      />

      {/* Upload Form Card */}
      <section className="mb-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="font-heading text-base font-semibold text-[var(--text)]">
            Upload Satellite Images
          </h2>
          <span className="text-xs text-[var(--muted)]">
            PNG, JPG, JPEG &middot; Max 10 MB each &middot; Minimum 2, maximum 5 images
          </span>
        </div>

        <form onSubmit={handleSubmit}>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,image/png,image/jpeg,image/jpg"
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <div
            role="button"
            tabIndex={0}
            aria-label="Choose up to 5 satellite images"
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
              addFiles(e.dataTransfer.files);
            }}
            className={`flex min-h-[210px] flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center transition-colors ${
              dragActive
                ? 'border-[var(--accent)] bg-[var(--selected)]/60'
                : 'border-[var(--muted)]/60 bg-[var(--surface-2)] hover:border-[var(--accent)]'
            }`}
          >
            <div className="mb-4 rounded-xl bg-[var(--selected)] p-3.5 text-[var(--accent)]">
              <Upload size={26} />
            </div>
            <p className="text-sm font-semibold text-[var(--text)]">
              Drag &amp; drop 2 to 5 satellite images
            </p>
            <p className="mt-1.5 text-xs text-[var(--muted)]">
              or click to select multiple files from your computer
            </p>
          </div>

          {isResearcher && (
            <div className="mt-5">
              <label
                htmlFor="batch-xai-method"
                className="mb-2 block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]"
              >
                Explainability Method
              </label>
              <select
                id="batch-xai-method"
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

          {selectedFiles.length > 0 && (
            <div className="mt-5 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                Selected Files ({selectedFiles.length} / 5)
              </div>
              {selectedFiles.map((file, idx) => (
                <div
                  key={`${file.name}-${idx}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate font-medium text-[var(--text)]">
                    {file.name}
                  </span>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="text-xs text-[var(--muted)]">
                      {formatFileSize(file.size)}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      onClick={() => removeFile(idx)}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--error)]"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-400/40 bg-red-500/10 p-3.5 text-sm text-[var(--error)]"
            >
              {error}
            </div>
          )}

          <div className="mt-5 flex items-center justify-between gap-4">
            <span className="text-xs text-[var(--muted)]">
              {selectedFiles.length} image{selectedFiles.length === 1 ? '' : 's'} queued
            </span>
            <button
              type="submit"
              disabled={selectedFiles.length < 2 || selectedFiles.length > 5 || isSubmitting}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--on-accent)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Layers size={17} />
              {isSubmitting ? 'Classifying Batch...' : 'Classify Batch'}
            </button>
          </div>
        </form>
      </section>

      {/* Streamed Batch Results */}
      {orderedCards.length > 0 && (
        <section className="mb-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-xl font-semibold text-[var(--text)]">
              Batch Results ({orderedCards.length})
            </h2>
            {computingXai && (
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/40 bg-[var(--selected)] px-3 py-1 text-xs font-medium text-[var(--accent)]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent)]" />
                Streaming XAI heatmaps...
              </span>
            )}
          </div>

          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {orderedCards.map((card) => {
              if (card.error) {
                return (
                  <article
                    key={card.index}
                    className="rounded-xl border border-red-400/40 bg-[var(--surface)] p-6 text-center"
                  >
                    <p className="text-base font-semibold text-[var(--error)]">
                      Processing Error
                    </p>
                    <p className="mt-1 truncate text-xs text-[var(--muted)]">
                      {card.filename}
                    </p>
                    <p className="mt-3 text-sm text-[var(--secondary)]">{card.error}</p>
                  </article>
                );
              }

              const isExpanded = Boolean(expandedCards[card.index]);
              const label = formatClassName(card.class_name);

              return (
                <article
                  key={card.index}
                  className="flex flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
                >
                  <div className="p-3.5">
                    <img
                      src={`data:image/jpeg;base64,${card.image_base64}`}
                      alt={card.filename}
                      className="h-48 w-full rounded-lg object-cover"
                    />
                  </div>

                  <div className="px-5 pb-5">
                    <p className="truncate text-xs text-[var(--muted)]">{card.filename}</p>
                    <h3 className="mt-1 font-heading text-xl font-bold capitalize text-[var(--accent)]">
                      {label}
                    </h3>

                    <div className="mt-3 mb-1 flex justify-between text-xs">
                      <span className="text-[var(--secondary)]">Confidence</span>
                      <span className="font-mono font-semibold text-[var(--text)]">
                        {card.confidence}%
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-2)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)] transition-all duration-700"
                        style={{ width: `${Math.min(100, Number(card.confidence) || 0)}%` }}
                      />
                    </div>

                    <ProbabilityDistribution items={card.top5} className="mt-5" />

                    {card.xai_available !== false && isResearcher && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCards((prev) => ({
                            ...prev,
                            [card.index]: !prev[card.index],
                          }))
                        }
                        className="mt-4 flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-semibold text-[var(--text)] hover:bg-[var(--hover)]"
                      >
                        {isExpanded ? 'Hide XAI Explanations' : 'View XAI Explanations'}
                        {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                    )}
                  </div>

                  {card.xai_available !== false && isResearcher && isExpanded && (
                    <div className="border-t border-[var(--border)] bg-[var(--surface-2)]/60 p-4">
                      {card.summary && (
                        <p className="mb-3 text-xs leading-relaxed text-[var(--secondary)]">
                          {card.summary}
                        </p>
                      )}

                      {card.xaiList.length === 0 ? (
                        <p className="text-xs text-[var(--muted)]">
                          Computing XAI methods...
                        </p>
                      ) : (
                        <div className="grid grid-cols-2 gap-3">
                          {card.xaiList.map((x) => {
                            const xLabel = XAI_LABELS[x.key] || x.key;
                            const text =
                              x.finalText || x.explanation?.interpretation || '';
                            return (
                              <div
                                key={x.key}
                                className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]"
                              >
                                <div className="relative aspect-square bg-black/40">
                                  <img
                                    src={`data:image/png;base64,${x.image}`}
                                    alt={xLabel}
                                    onClick={() =>
                                      setLightbox({
                                        src: `data:image/png;base64,${x.image}`,
                                        title: `${label} — ${xLabel}`,
                                        subtitle: text,
                                        b64: x.image,
                                        filename: `${card.class_name}-${x.key}.png`,
                                      })
                                    }
                                    className="h-full w-full cursor-pointer object-cover"
                                  />
                                  <div className="absolute right-1.5 top-1.5 flex gap-1">
                                    <button
                                      type="button"
                                      aria-label={`Zoom ${xLabel}`}
                                      onClick={() =>
                                        setLightbox({
                                          src: `data:image/png;base64,${x.image}`,
                                          title: `${label} — ${xLabel}`,
                                          subtitle: text,
                                          b64: x.image,
                                          filename: `${card.class_name}-${x.key}.png`,
                                        })
                                      }
                                      className="flex h-7 w-7 items-center justify-center rounded bg-black/70 text-white"
                                    >
                                      <Maximize2 size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Download ${xLabel}`}
                                      onClick={() =>
                                        downloadBase64Png(
                                          x.image,
                                          `${card.class_name}-${x.key}.png`
                                        )
                                      }
                                      className="flex h-7 w-7 items-center justify-center rounded bg-black/70 text-white"
                                    >
                                      <Download size={12} />
                                    </button>
                                  </div>
                                </div>
                                <div className="p-2.5">
                                  <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-[var(--accent)]">
                                    <span className="truncate">{xLabel}</span>
                                    <span className="font-mono text-[var(--muted)]">
                                      {x.elapsed}s
                                    </span>
                                  </div>
                                  {text && (
                                    <p className="mt-1 text-[11px] leading-snug text-[var(--secondary)]">
                                      {text}
                                    </p>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {card.sourceNote && (
                        <p className="mt-3 text-[11px] text-[var(--muted)]">
                          {card.sourceNote}
                        </p>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      <LightboxModal
        isOpen={Boolean(lightbox)}
        src={lightbox?.src || ''}
        title={lightbox?.title}
        subtitle={lightbox?.subtitle}
        onClose={() => setLightbox(null)}
        onDownload={
          lightbox?.b64
            ? () => downloadBase64Png(lightbox.b64, lightbox.filename || 'xai.png')
            : undefined
        }
      />
    </PageTransition>
  );
}
