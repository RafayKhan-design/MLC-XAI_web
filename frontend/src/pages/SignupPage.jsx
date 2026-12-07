import { RemoteImage } from '../components/common/RemoteImage';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Eye, EyeOff, Satellite } from 'lucide-react';
import { EARTH_SATELLITE_BG } from '../data/platformData';
import { Brand } from '../components/common/Brand';
import { ThemeToggle } from '../components/common/ThemeToggle';
import { useAuth } from '../context/AuthContext';
import { evaluate, strength as policyStrength, validatePassword } from '../utils/passwordPolicy';

export function SignupPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState('');
  const [terms, setTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const { signup } = useAuth();
  const navigate = useNavigate();

  const passwordStrength = useMemo(() => {
    const { score, allOk } = policyStrength(password);
    const labels = ['Weak', 'Fair', 'Good', 'Strong', 'Very strong'];
    const colors = ['bg-red-500', 'bg-orange-500', 'bg-amber-400', 'bg-lime-500', 'bg-emerald-500'];
    const widths = ['w-1/5', 'w-2/5', 'w-3/5', 'w-4/5', 'w-full'];
    // Only a password that meets every rule can be "Strong" or better.
    const i = allOk ? score : Math.min(score, 2);
    return { label: labels[i], color: colors[i], width: password ? widths[i] : 'w-0' };
  }, [password]);

  // Only the rules the password currently breaks, shown under the field once the user has typed or submitted.
  const unmetRules = password || submitted ? evaluate(password).filter((r) => !r.ok) : [];

  const passwordsMatch = Boolean(confirmPassword) && password === confirmPassword;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitted(true);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!role) {
      setError('Please select a user role.');
      return;
    }
    if (validatePassword(password)) {
      document.getElementById('signup-password')?.focus();
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!terms) {
      setError('Please accept the Terms of Service and Privacy Policy.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await signup({ email, password, confirmPassword, role });
      navigate('/login', {
        replace: true,
        state: { signupMessage: res.message },
      });
    } catch (err) {
      setError(err.message || 'Could not create account. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-[var(--bg)] text-[var(--text)] lg:grid-cols-2">
      {/* Left Showcase Panel with Original Earth Satellite Background */}
      <div className="relative hidden overflow-hidden bg-[#080d16] p-12 text-white lg:flex lg:flex-col">
        <RemoteImage
          src={EARTH_SATELLITE_BG}
          alt="Earth satellite view"
          className="absolute inset-0 h-full w-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#080d16]/90 via-[#080d16]/45 to-[#080d16]/95" />

        <div className="relative">
          <Link to="/" aria-label="Return to homepage">
            <Brand lightText />
          </Link>
        </div>

        <div className="relative mt-auto pb-12">
          <span className="text-[12px] font-semibold uppercase tracking-[0.16em] text-sky-300">
            Begin your exploration
          </span>
          <h2 className="mt-5 max-w-lg font-heading text-5xl font-semibold leading-tight">
            Classify imagery.
            <br />
            Inspect model reasoning.
          </h2>
          <p className="mt-6 max-w-lg leading-7 text-slate-300">
            Choose a General User account for rapid land-cover predictions, or a
            Researcher account for full Explainable AI heatmaps and visual attribution.
          </p>
        </div>

        <p className="relative text-xs tracking-[0.16em] text-slate-400">
          XAI / LAND INTELLIGENCE &middot; RESEARCH PLATFORM
        </p>
      </div>

      {/* Right Form Panel */}
      <div className="flex flex-col bg-[var(--bg)] p-6 sm:p-12">
        <div className="mb-6 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center text-sm text-[var(--secondary)] hover:text-[var(--text)]"
          >
            &larr; Back to website
          </Link>
          <ThemeToggle />
        </div>

        <form onSubmit={handleSubmit} noValidate className="m-auto w-full max-w-[430px] py-4">
          <div className="mb-6 text-[var(--accent)]">
            <Satellite size={34} />
          </div>
          <h1 className="font-heading text-3xl font-semibold text-[var(--text)]">
            Create an account
          </h1>
          <p className="mb-7 mt-2 text-sm leading-6 text-[var(--secondary)]">
            Register to access the MLRSNet classification workspace.
          </p>

          <label className="mb-5 block text-sm font-medium text-[var(--text)]">
            Email address
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="form-input"
              placeholder="you@university.edu"
            />
          </label>

          <div className="mb-5">
            <label className="block text-sm font-medium text-[var(--text)]">
              Password
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  id="signup-password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="form-input pr-12"
                  placeholder="Create a strong password"
                  aria-describedby="password-rules"
                  aria-invalid={unmetRules.length > 0}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-0 top-0 flex h-12 w-12 items-center justify-center text-[var(--muted)] hover:text-[var(--text)]"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </label>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
              <div
                className={`h-full transition-all duration-300 ${passwordStrength.color} ${passwordStrength.width}`}
              />
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Strength: <span data-testid="strength-label">{passwordStrength.label}</span>
            </p>
            {unmetRules.length > 0 && (
              <ul id="password-rules" data-testid="password-errors" role="alert" className="mt-2 space-y-1">
                {unmetRules.map((r) => (
                  <li key={r.id} data-rule={r.id} className="text-xs leading-5 text-[var(--error)]">
                    {r.error}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <label className="mb-5 block text-sm font-medium text-[var(--text)]">
            Confirm password
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="form-input pr-12"
                placeholder="Re-enter your password"
              />
              {passwordsMatch && (
                <span className="absolute right-3 top-3 text-emerald-400">
                  <Check size={18} />
                </span>
              )}
            </div>
            {confirmPassword && !passwordsMatch && (
              <span className="mt-1 block text-xs text-[var(--error)]">
                Passwords do not match
              </span>
            )}
          </label>

          <label className="mb-5 block text-sm font-medium text-[var(--text)]">
            User Role
            <select
              required
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="form-input"
            >
              <option value="" disabled>
                Select a role...
              </option>
              <option value="general">General User — Classification Only</option>
              <option value="researcher">
                Researcher — Classification + Explainability (XAI)
              </option>
            </select>
          </label>

          <label className="mb-5 flex min-h-11 cursor-pointer items-center gap-3 text-sm text-[var(--secondary)]">
            <input
              type="checkbox"
              required
              checked={terms}
              onChange={(e) => setTerms(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--border)]"
            />
            I accept the Terms of Service and Privacy Policy.
          </label>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-red-400/40 bg-red-500/10 p-3.5 text-sm leading-6 text-[var(--error)]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Creating Account...' : 'Create Account'}
            <ArrowRight size={17} />
          </button>

          <p className="mt-6 text-center text-sm text-[var(--secondary)]">
            Already have an account?{' '}
            <Link
              to="/login"
              className="inline-flex min-h-10 items-center font-medium text-[var(--accent)] hover:underline"
            >
              Sign in
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
