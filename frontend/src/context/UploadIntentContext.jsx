import { createContext, useCallback, useContext, useMemo, useState } from 'react';

/**
 * Carries image files from "anywhere" (drag-and-drop on the page, clipboard paste, the
 * command palette) to the page that classifies them. The Classification / Batch pages
 * pick the pending files up on mount (or immediately if they are already open).
 */
const UploadIntentContext = createContext({
  pending: null,
  pushFiles: () => {},
  clearPending: () => {},
});

export function UploadIntentProvider({ children }) {
  const [pending, setPending] = useState(null);
  const pushFiles = useCallback((files) => {
    setPending({ id: `${Date.now()}-${Math.random()}`, files: Array.from(files || []) });
  }, []);
  const clearPending = useCallback(() => setPending(null), []);
  const value = useMemo(() => ({ pending, pushFiles, clearPending }), [pending, pushFiles, clearPending]);
  return <UploadIntentContext.Provider value={value}>{children}</UploadIntentContext.Provider>;
}

export function useUploadIntent() {
  return useContext(UploadIntentContext);
}
