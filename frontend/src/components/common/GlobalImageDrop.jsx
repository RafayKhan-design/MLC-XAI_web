import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ImagePlus } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useUploadIntent } from '../../context/UploadIntentContext';
import { useToast } from './Toast';

const IMAGE_EXT = /\.(png|jpe?g)$/i;
const isImage = (f) => /^image\/(png|jpe?g)$/i.test(f.type) || IMAGE_EXT.test(f.name || '');
const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');

function isEditable(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
}

/**
 * Lets people drop an image anywhere in the workspace, or paste one from the clipboard.
 * One image goes to Classify, several go to Batch. A page's own drop zone still handles
 * drops on itself (we skip events that were already handled).
 */
export function GlobalImageDrop() {
  const { pushFiles } = useUploadIntent();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [active, setActive] = useState(false);
  const depth = useRef(0);
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;

  useEffect(() => {
    const route = (fileList, via) => {
      const files = Array.from(fileList || []);
      const images = files.filter(isImage);
      if (!images.length) {
        toast.show('Only PNG or JPG satellite images can be classified.');
        return;
      }
      const target = images.length > 1 ? '/batch' : '/classify';
      pushFiles(target === '/batch' ? images.slice(0, 5) : [images[0]]);
      if (pathRef.current !== target) navigate(target);
      toast.show(
        images.length > 1
          ? `${Math.min(images.length, 5)} images ${via} - opening Batch. Press "Classify Batch" to start.`
          : `Image ${via} - press "Classify Image" to start.`,
        { tone: 'success' }
      );
    };

    const onEnter = (e) => {
      if (!hasFiles(e)) return;
      depth.current += 1;
      setActive(true);
    };
    const onOver = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
    };
    const onLeave = (e) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setActive(false);
    };
    const onDrop = (e) => {
      depth.current = 0;
      setActive(false);
      if (!hasFiles(e)) return;
      // A page drop zone already handled this drop (it calls preventDefault).
      if (e.defaultPrevented) return;
      e.preventDefault();
      route(e.dataTransfer.files, 'dropped');
    };
    const onPaste = (e) => {
      if (isEditable(e.target)) return;
      const files = Array.from(e.clipboardData?.files || []);
      if (!files.some(isImage)) return;
      e.preventDefault();
      route(files, 'pasted');
    };

    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('paste', onPaste);
    };
  }, [navigate, pushFiles, toast]);

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          data-testid="drop-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="pointer-events-none fixed inset-0 z-[75] flex items-center justify-center bg-[#050a12]/70 p-6 backdrop-blur-sm"
        >
          <div className="flex w-full max-w-xl flex-col items-center rounded-2xl border-2 border-dashed border-[#38bdf8] bg-[#0b1d33]/80 px-8 py-14 text-center text-white">
            <div className="mb-4 rounded-2xl bg-[#38bdf8]/15 p-4 text-[#38bdf8]">
              <ImagePlus size={36} />
            </div>
            <p className="font-heading text-xl font-semibold">Drop your satellite image</p>
            <p className="mt-2 text-sm text-slate-300">
              One image opens Classify &middot; several (up to 5) open Batch
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
