import { apiFetch, parseFlashMessage } from './api';

const EMAIL_STORAGE_KEY = 'xai-user-email';

export function getStoredEmail() {
  try {
    return localStorage.getItem(EMAIL_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredEmail(email) {
  try {
    if (email) {
      localStorage.setItem(EMAIL_STORAGE_KEY, email);
    } else {
      localStorage.removeItem(EMAIL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Check if there is an active Flask session using GET /api/dashboard.
 * If Flask redirects to /auth/login (HTML), the session is not authenticated.
 */
export async function checkSession() {
  try {
    const res = await apiFetch('/api/dashboard');
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return { authenticated: false, user: null };
    }
    const data = await res.json();
    if (!data || data.success !== true) {
      return { authenticated: false, user: null };
    }
    const isResearcher = Boolean(data.is_researcher);
    // The backend reports the signed-in email on /api/dashboard; the locally
    // stored copy is only a fallback for older backends.
    const email = data.email || getStoredEmail();
    if (data.email) setStoredEmail(data.email);
    return {
      authenticated: true,
      user: {
        email: email || 'Signed-in user',
        isResearcher,
        role: isResearcher ? 'researcher' : 'general',
        roleLabel: isResearcher ? 'Researcher' : 'General User',
      },
      dashboard: data,
    };
  } catch {
    return { authenticated: false, user: null };
  }
}

/**
 * Log in against Flask POST /auth/login (form-encoded).
 */
export async function login({ email, password, remember = false }) {
  const body = new URLSearchParams();
  body.set('email', email.trim());
  body.set('password', password);
  if (remember) {
    body.set('remember', 'on');
  }

  const res = await apiFetch('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (res.url && res.url.includes('/auth/login')) {
    const html = await res.text();
    const flash = parseFlashMessage(html);
    throw new Error(flash?.message || 'Invalid email or password.');
  }

  setStoredEmail(email.trim().toLowerCase());
  const session = await checkSession();
  if (!session.authenticated) {
    setStoredEmail('');
    throw new Error('Could not establish an authenticated session.');
  }
  return session.user;
}

/**
 * Register a new account against Flask POST /auth/signup (form-encoded).
 */
export async function signup({ email, password, confirmPassword, role }) {
  const body = new URLSearchParams();
  body.set('email', email.trim());
  body.set('password', password);
  body.set('confirm_password', confirmPassword);
  body.set('role', role);

  let res;
  try {
    res = await apiFetch('/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
  } catch {
    throw new Error('Cannot reach the registration server. Start the Flask backend with `python run.py` and try again.');
  }

  const html = await res.text();
  const flash = parseFlashMessage(html);

  if (res.url && res.url.includes('/auth/signup')) {
    if (flash?.message) {
      throw new Error(flash.message);
    }
    if (!res.ok) {
      throw new Error(
        `Registration server error (${res.status}). Make sure Flask is running on port 5000 (python run.py) and check its console.`
      );
    }
    throw new Error('Registration failed. Check your details and try again.');
  }

  return {
    message: flash?.message || 'Account created successfully! Please log in.',
  };
}

/**
 * Log out via Flask GET /auth/logout.
 */
export async function logout() {
  try {
    await apiFetch('/auth/logout', { method: 'GET' });
  } finally {
    setStoredEmail('');
  }
}
