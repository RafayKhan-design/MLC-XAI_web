import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, History, Search, Trash2, X } from 'lucide-react';
import * as historyService from '../../services/historyService';
import { formatClassName } from '../../data/platformData';
import { LightboxModal } from '../common/LightboxModal';

export function PredictionHistorySection({
  refreshTrigger = 0,
  limit = 30,
  searchable = false,
}) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [lightboxItem, setLightboxItem] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await historyService.getHistory(limit);
      setItems(data);
    } catch (err) {
      setError(err.message || 'Could not load your prediction history.');
    } finally {
      setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    load();
  }, [load, refreshTrigger]);

  const handleDeleteOne = async (id) => {
    try {
      await historyService.deleteHistoryItem(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(err.message || 'Failed to delete record.');
    }
  };

  const handleClearAll = async () => {
    try {
      await historyService.clearHistory();
      setItems([]);
      setConfirmClear(false);
    } catch (err) {
      setError(err.message || 'Failed to clear history.');
    }
  };

  const filtered = query.trim()
    ? items.filter((item) =>
        formatClassName(item.class_name)
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      )
    : items;

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold text-[var(--text)]">
            Prediction History
          </h2>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Your latest predictions (up to 30), newest first. Only visible to your account.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {searchable && items.length > 0 && (
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by class..."
                aria-label="Filter predictions by class"
                className="min-h-10 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] pl-9 pr-3 text-xs text-[var(--text)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          )}

          {items.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 text-xs font-semibold text-[var(--error)] hover:bg-red-500/20"
            >
              <Trash2 size={14} />
              Clear all
            </button>
          )}

          {confirmClear && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5">
              <span className="text-xs text-[var(--error)]">Delete all records?</span>
              <button
                type="button"
                onClick={handleClearAll}
                className="rounded bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded border border-[var(--border)] px-2 py-1 text-xs text-[var(--secondary)] hover:bg-[var(--hover)]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-400/40 bg-red-500/10 p-3 text-xs text-[var(--error)]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-44 rounded-lg border border-[var(--border)] xai-skeleton"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex min-h-[200px] flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface-2)] p-6 text-center">
          <History size={28} className="text-[var(--muted)]" />
          <p className="mt-3 text-sm font-medium text-[var(--text)]">
            {items.length === 0 ? 'No predictions saved yet' : 'No matching predictions'}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {items.length === 0
              ? 'Classify a satellite image and it will appear here automatically.'
              : 'Try a different class filter.'}
          </p>
          {items.length === 0 && (
            <Link
              to="/classify"
              className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--on-accent)]"
            >
              Classify an image
              <ArrowRight size={14} />
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filtered.map((item) => {
            const imgSrc = item.image_base64
              ? `data:image/jpeg;base64,${item.image_base64}`
              : '';
            const label = formatClassName(item.class_name);
            return (
              <article
                key={item.id}
                className="group relative flex flex-col overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface-2)] transition-colors hover:border-[var(--accent)]/50"
              >
                <button
                  type="button"
                  onClick={() =>
                    imgSrc &&
                    setLightboxItem({
                      src: imgSrc,
                      title: label,
                      subtitle: `Confidence: ${Number(item.confidence).toFixed(2)}% · ${new Date(
                        item.created_at
                      ).toLocaleString()}`,
                    })
                  }
                  className="relative aspect-square w-full overflow-hidden bg-black/20"
                >
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={label}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-[var(--muted)]">
                      No preview
                    </div>
                  )}
                </button>

                <button
                  type="button"
                  aria-label={`Delete ${label} prediction`}
                  onClick={() => handleDeleteOne(item.id)}
                  className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-slate-200 transition hover:bg-red-600 hover:text-white"
                >
                  <X size={14} />
                </button>

                <div className="p-3">
                  <h3
                    className="truncate text-sm font-semibold capitalize text-[var(--text)]"
                    title={label}
                  >
                    {label}
                  </h3>
                  <p className="mt-0.5 text-xs font-medium text-[var(--accent)]">
                    {Number(item.confidence).toFixed(1)}% confidence
                  </p>
                  <p className="mt-1 truncate text-[11px] text-[var(--muted)]">
                    {new Date(item.created_at).toLocaleString([], {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <LightboxModal
        isOpen={Boolean(lightboxItem)}
        src={lightboxItem?.src || ''}
        title={lightboxItem?.title}
        subtitle={lightboxItem?.subtitle}
        onClose={() => setLightboxItem(null)}
      />
    </section>
  );
}
