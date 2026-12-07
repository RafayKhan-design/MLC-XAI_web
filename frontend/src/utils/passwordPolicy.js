// Password policy. Keep in sync with app/auth/password_policy.py (the server is the source of truth).
export const MIN_LENGTH = 8;
export const MAX_LENGTH = 64;

export const RULES = [
  { id: 'length', label: `At least ${MIN_LENGTH} characters`, test: (p) => p.length >= MIN_LENGTH },
  { id: 'max', label: `No more than ${MAX_LENGTH} characters`, test: (p) => p.length <= MAX_LENGTH },
  { id: 'upper', label: 'One uppercase letter (A–Z)', test: (p) => /[A-Z]/.test(p) },
  { id: 'lower', label: 'One lowercase letter (a–z)', test: (p) => /[a-z]/.test(p) },
  { id: 'number', label: 'One number (0–9)', test: (p) => /\d/.test(p) },
  { id: 'special', label: 'One special character (e.g. ! @ # $ %)', test: (p) => /[^A-Za-z0-9\s]/.test(p) },
  { id: 'space', label: 'No spaces', test: (p) => !/\s/.test(p) },
];

const SHORT = {
  length: `at least ${MIN_LENGTH} characters`,
  max: `no more than ${MAX_LENGTH} characters`,
  upper: 'an uppercase letter',
  lower: 'a lowercase letter',
  number: 'a number',
  special: 'a special character (e.g. ! @ # $ %)',
  space: 'no spaces',
};

// Message shown under the password field for each broken rule.
const ERROR = {
  length: `Password must be at least ${MIN_LENGTH} characters.`,
  max: `Password must be no more than ${MAX_LENGTH} characters.`,
  upper: 'Password must contain an uppercase letter.',
  lower: 'Password must contain a lowercase letter.',
  number: 'Password must contain a number.',
  special: 'Password must contain a special character (e.g. ! @ # $ %).',
  space: 'Password must not contain spaces.',
};

export function evaluate(password) {
  return RULES.map((r) => ({ ...r, ok: r.test(password || ''), error: ERROR[r.id] }));
}

/** Returns a user-facing message, or '' when the password satisfies every rule. */
export function validatePassword(password) {
  const unmet = evaluate(password).filter((r) => !r.ok);
  if (!unmet.length) return '';
  return `Password requirements not met: ${unmet.map((r) => SHORT[r.id]).join(', ')}.`;
}

export function strength(password) {
  const results = evaluate(password);
  const met = results.filter((r) => r.ok).length;
  const allOk = met === results.length;
  const score = allOk ? (password.length >= 12 ? 4 : 3) : Math.min(2, Math.floor((met / results.length) * 3));
  return { score, met, total: results.length, allOk };
}
