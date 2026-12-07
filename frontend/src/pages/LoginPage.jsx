import { RemoteImage } from '../components/common/RemoteImage';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Satellite } from 'lucide-react';
import { EARTH_SATELLITE_BG } from '../data/platformData';
import { Brand } from '../components/common/Brand';
import { ThemeToggle } from '../components/common/ThemeToggle';
import { useAuth } from '../context/AuthContext';
import { evaluate } from '../utils/passwordPolicy';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordErrors, setPasswordErrors] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const flashSuccess = location.state?.signupMessage || '';
  const redirectTarget = location.state?.from?.pathname || '/home';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setEmailError('');
    setPasswordErrors([]);

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const emailMsg = emailRegex.test(email.trim()) ? '' : 'Please enter a valid email address.';
    const passwordMsgs = password
      ? evaluate(password).filter((r) => !r.ok).map((r) => ({ id: r.id, text: r.error }))
      : [{ id: 'empty', text: 'Please enter your password.' }];
    if (emailMsg || passwordMsgs.length) {
      setEmailError(emailMsg);
      setPasswordErrors(passwordMsgs);
      return;
    }

    setSubmitting(true);
    try {
      await login({ email, password, remember });
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setError(err.message || 'Sign in failed. Please check your credentials.');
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
            A new perspective on our planet
          </span>
          <h2 className="mt-5 max-w-lg font-heading text-5xl font-semibold leading-tight">
            Understand the land.
            <br />
            Explain every prediction.
          </h2>
          <p className="mt-6 max-w-lg leading-7 text-slate-300">
            Sign in to classify satellite imagery across 46 MLRSNet land-cover classes
            with live streaming Explainable AI insights.
          </p>
        </div>

        <p className="relative text-xs tracking-[0.16em] text-slate-400">
          XAI / LAND INTELLIGENCE &middot; RESEARCH PLATFORM
        </p>
      </div>

      {/* Right Form Panel */}
      <div className="flex flex-col bg-[var(--bg)] p-6 sm:p-12">
        <div className="mb-8 flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center text-sm text-[var(--secondary)] hover:text-[var(--text)]"
          >
            &larr; Back to website
          </Link>
          <ThemeToggle />
        </div>

        <form onSubmit={handleSubmit} noValidate className="m-auto w-full max-w-[420px] py-6">
          <div className="mb-7 text-[var(--accent)]">
            <Satellite size={34} />
          </div>
          <h1 className="font-heading text-3xl font-semibold text-[var(--text)]">
            Welcome back
          </h1>
          <p className="mb-8 mt-2.5 text-sm leading-6 text-[var(--secondary)]">
            Sign in to your MLC-XAI workspace.
          </p>

          {flashSuccess && (
            <div
              role="status"
              className="mb-5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-sm text-emerald-400"
            >
              {flashSuccess}
            </div>
          )}

          <label className="mb-5 block text-sm font-medium text-[var(--text)]">
            Email address
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError('');
              }}
              aria-invalid={Boolean(emailError)}
              className="form-input"
              placeholder="you@university.edu"
            />
            {emailError && (
              <span data-testid="email-error" className="mt-1.5 block text-xs font-normal text-[var(--error)]">
                {emailError}
              </span>
            )}
          </label>

          <label className="mb-5 block text-sm font-medium text-[var(--text)]">
            Password
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setPasswordErrors([]);
                }}
                aria-invalid={passwordErrors.length > 0}
                className="form-input pr-12"
                placeholder="Enter your password"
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
            {passwordErrors.length > 0 && (
              <ul data-testid="password-error" role="alert" className="mt-1.5 space-y-1">
                {passwordErrors.map((r) => (
                  <li key={r.id} data-rule={r.id} className="text-xs font-normal leading-5 text-[var(--error)]">
                    {r.text}
                  </li>
                ))}
              </ul>
            )}
          </label>

          <div className="mb-6 flex items-center justify-between text-sm">
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[var(--secondary)]">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--border)]"
              />
              Remember me
            </label>
          </div>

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
            {submitting ? 'Signing In...' : 'Sign In'}
            <ArrowRight size={17} />
          </button>

          <p className="mt-6 text-center text-sm text-[var(--secondary)]">
            New to the platform?{' '}
            <Link
              to="/signup"
              className="inline-flex min-h-10 items-center font-medium text-[var(--accent)] hover:underline"
            >
              Create an account
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
