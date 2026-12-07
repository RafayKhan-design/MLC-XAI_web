import { apiFetch } from './api';

export async function getHistory(limit = 30) {
  const res = await apiFetch(`/api/history?limit=${limit}`);
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || !contentType.includes('application/json')) {
    throw new Error('Could not load prediction history.');
  }
  const data = await res.json();
  return data.history || [];
}

export async function deleteHistoryItem(historyId) {
  const res = await apiFetch(`/api/history/${historyId}`, { method: 'DELETE' });
  if (!res.ok) {
    throw new Error('Could not delete prediction record.');
  }
  return res.json();
}

export async function clearHistory() {
  const res = await apiFetch('/api/history', { method: 'DELETE' });
  if (!res.ok) {
    throw new Error('Could not clear prediction history.');
  }
  return res.json();
}

export async function getDashboardData() {
  const res = await apiFetch('/api/dashboard');
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || !contentType.includes('application/json')) {
    throw new Error('Could not load dashboard statistics.');
  }
  return res.json();
}
