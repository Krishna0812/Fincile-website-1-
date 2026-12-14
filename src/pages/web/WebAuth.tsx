import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Loader2 } from 'lucide-react';
import { Brand } from '@/components/Navbar';
import { api, ApiError } from '@/lib/webApi';
import { useSeoMeta } from '@/lib/seo';
import { ErrorNote } from './AppShell';

// Only same-site paths are allowed as a post-login destination (no open redirects).
const safeNext = (n: string | null) => (n && /^\/(?![/\\])/.test(n) ? n : '/app');

export function WebAuth({ mode }: { mode: 'login' | 'signup' }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  useSeoMeta({ title: mode === 'login' ? 'Log in | Fincile' : 'Start free audit | Fincile', description: 'Log in or create a Fincile account.', path: `/${mode}`, noindex: true });

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Already signed in: skip the form and go where they were headed.
  useEffect(() => {
    api('/api/auth/me').then(
      () => (next.startsWith('/join') ? window.location.assign(next) : navigate(next, { replace: true })),
      () => {},
    );
  }, [navigate, next]);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api(`/api/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify({ email: form.get('email'), password: form.get('password'), name: form.get('name') || '' }),
      });
      // Full load for token pages so analytics (loaded on other pages) never sees the token in a page view.
      if (next.startsWith('/join')) window.location.assign(next); else navigate(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const other = mode === 'login' ? '/signup' : '/login';
  const q = next !== '/app' ? `?next=${encodeURIComponent(next)}` : '';

  return (
    <div className="grid min-h-screen place-items-center px-5 py-12">
      <div className="w-full max-w-[420px]">
        <Brand />
        <h1 className="mt-10 text-[2rem] font-semibold leading-tight tracking-[-0.035em]">
          {mode === 'login' ? 'Log in to Fincile' : 'Start your free audit'}
        </h1>
        <p className="mt-2 text-muted-foreground">
          {mode === 'login' ? 'Welcome back.' : 'Free for up to 100 orders. No card needed.'}
        </p>
        {params.get('reset') && <p role="status" className="mt-6 text-sm text-primary">Password changed. Log in with your new password.</p>}
        <form onSubmit={submit} className="mt-8 grid gap-5">
          {mode === 'signup' && (
            <div className="grid gap-2">
              <label htmlFor="name" className="text-sm font-medium">Name <span className="font-normal text-muted-foreground">(optional)</span></label>
              <input id="name" name="name" className="field-input" autoComplete="name" maxLength={120} />
            </div>
          )}
          <div className="grid gap-2">
            <label htmlFor="email" className="text-sm font-medium">Email</label>
            <input id="email" name="email" type="email" className="field-input" autoComplete="email" required />
          </div>
          <div className="grid gap-2">
            <label htmlFor="password" className="text-sm font-medium">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              className="field-input"
              required
              minLength={10}
              aria-describedby="pw-help"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            />
            <p id="pw-help" className="text-sm text-muted-foreground">
              At least 10 characters.{mode === 'login' && <> <Link to="/reset" className="link">Forgot password?</Link></>}
            </p>
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          <button type="submit" className="btn btn-primary w-full" disabled={busy} aria-busy={busy}>
            {busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : null}
            {mode === 'login' ? 'Log in' : 'Create account'}
            {!busy && <ArrowRight size={18} className="arrow" aria-hidden="true" />}
          </button>
        </form>
        {mode === 'signup' && (
          <p className="mt-4 text-sm text-muted-foreground">
            By creating an account you agree to the <Link to="/terms" className="link">Terms of service</Link> and{' '}
            <Link to="/privacy" className="link">Privacy policy</Link>.
          </p>
        )}
        <p className="mt-6 text-sm text-muted-foreground">
          {mode === 'login' ? 'No account? ' : 'Already have an account? '}
          <Link to={`${other}${q}`} className="link">{mode === 'login' ? 'Start free audit' : 'Log in'}</Link>
        </p>
      </div>
    </div>
  );
}
