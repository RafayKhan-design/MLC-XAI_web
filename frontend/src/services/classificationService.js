import { apiFetch } from './api';

export const ALLOWED_EXTENSIONS = ['png', 'jpg', 'jpeg'];
export const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/jpg'];
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB per backend validate_file()

/** The backend answers 401 when the login session is missing or expired. */
function throwIfSignedOut(response) {
  if (response.status !== 401) return;
  const err = new Error('Your session may have expired. Please sign in again.');
  err.code = 'UNAUTHENTICATED';
  throw err;
}

export function validateImageFile(file) {
  if (!file) return 'No file selected.';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return `Invalid file type (${file.name}). Allowed: PNG, JPG, JPEG.`;
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `File too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Maximum is 10 MB.`;
  }
  return null;
}

/**
 * Stream single image classification + 9 XAI methods via POST /api/classify/stream.
 */
export async function streamSingleClassification(
  file,
  { onResult, onXai, onXaiExplanations, onDone, signal, xaiMethods }
) {
  const formData = new FormData();
  formData.append('file', file);
  if (Array.isArray(xaiMethods) && xaiMethods.length) {
    formData.append('xai_methods', xaiMethods.join(','));
  }

  const response = await apiFetch('/api/classify/stream', {
    method: 'POST',
    body: formData,
    signal,
  });
  throwIfSignedOut(response);

  if (!response.ok) {
    let errorMessage = `Classification failed (${response.status})`;
    try {
      const errorData = await response.json();
      if (errorData.error) errorMessage = errorData.error;
    } catch {
      // Ignore JSON parse errors
    }
    throw new Error(errorMessage);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream')) {
    const err = new Error('Your session may have expired. Please sign in again.');
    err.code = 'UNAUTHENTICATED';
    throw err;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (signal?.aborted) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      let payload;
      try {
        payload = JSON.parse(line.slice(6));
      } catch {
        continue;
      }

      if (payload.type === 'result') {
        onResult?.(payload);
      } else if (payload.type === 'xai') {
        onXai?.(payload);
      } else if (payload.type === 'xai_explanations') {
        onXaiExplanations?.(payload);
      } else if (payload.type === 'done') {
        onDone?.();
      }
    }
  }

  onDone?.();
}

/**
 * Non-streaming fallback endpoint POST /api/classify.
 */
export async function classifySingleSync(file) {
  const formData = new FormData();
  formData.append('file', file);

  const response = await apiFetch('/api/classify', {
    method: 'POST',
    body: formData,
  });
  throwIfSignedOut(response);

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const err = new Error('Your session may have expired. Please sign in again.');
    err.code = 'UNAUTHENTICATED';
    throw err;
  }

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Classification failed (${response.status})`);
  }
  return data;
}

/**
 * Stream batch classification (up to 5 images) + XAI via POST /api/batch/stream.
 */
export async function streamBatchClassification(
  files,
  { onImageResult, onXai, onXaiExplanations, onImageError, onXaiError, onDone, signal, xaiMethods }
) {
  const formData = new FormData();
  files.forEach((f) => formData.append('files', f));
  if (Array.isArray(xaiMethods) && xaiMethods.length) {
    formData.append('xai_methods', xaiMethods.join(','));
  }

  const response = await apiFetch('/api/batch/stream', {
    method: 'POST',
    body: formData,
    signal,
  });
  throwIfSignedOut(response);

  if (!response.ok) {
    let msg = `Server error (${response.status})`;
    try {
      const data = await response.json();
      if (data.error) msg = data.error;
    } catch {
      // Ignore parse error
    }
    throw new Error(msg);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/event-stream')) {
    const err = new Error('Your session may have expired. Please sign in again.');
    err.code = 'UNAUTHENTICATED';
    throw err;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (signal?.aborted) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      let payload;
      try {
        payload = JSON.parse(line.slice(6));
      } catch {
        continue;
      }

      switch (payload.type) {
        case 'image_result':
          onImageResult?.(payload);
          break;
        case 'xai':
          onXai?.(payload);
          break;
        case 'xai_explanations':
          onXaiExplanations?.(payload);
          break;
        case 'image_error':
          onImageError?.(payload);
          break;
        case 'xai_error':
          onXaiError?.(payload);
          break;
        case 'done':
          onDone?.();
          break;
        default:
          break;
      }
    }
  }

  onDone?.();
}
