import { useEffect } from 'react';
import { Download, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

export function LightboxModal({ isOpen, src, title, subtitle, onClose, onDownload }) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={title || 'Enlarged visualization'}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-4 border-b border-[var(--border)] px-5 py-3.5">
              <div className="min-w-0">
                {title && (
                  <h3 className="truncate text-sm font-semibold text-[var(--text)]">
                    {title}
                  </h3>
                )}
                {subtitle && (
                  <p className="truncate text-xs text-[var(--muted)]">{subtitle}</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onDownload && (
                  <button
                    type="button"
                    onClick={onDownload}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 text-xs font-medium text-[var(--text)] hover:bg-[var(--hover)]"
                  >
                    <Download size={14} />
                    Download PNG
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={onClose}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] text-[var(--secondary)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-auto bg-black/40 p-4">
              <img
                src={src}
                alt={title || 'Enlarged view'}
                className="max-h-[76vh] max-w-full rounded-lg object-contain"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
