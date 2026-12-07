/**
 * Shared HTTP & Flash-HTML parsing helpers for Flask endpoints.
 */

export function parseFlashMessage(htmlText) {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlText, 'text/html');
    const flash = doc.querySelector('.flash-message[data-category]');
    if (flash) {
      const category = flash.getAttribute('data-category') || 'info';
      const p = flash.querySelector('p');
      const message = (p ? p.textContent : flash.textContent || '').trim();
      return { category, message };
    }
  } catch {
    // Ignore HTML parsing failures
  }
  return null;
}

export async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'include',
    cache: 'no-store',
    ...options,
  });
  return res;
}
