import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Loader2 } from 'lucide-react';
import { Brand } from '@/components/Navbar';
import { api, ApiError } from '@/lib/webApi';
import { useSeoMeta } from '@/lib/seo';
import { ErrorNote } from './AppShell';

// Only same-site paths are allowed as a post-login destination (no open redirects).
const safeNext = (n: string | null) => (n && /^\/(?![/\\])/.test(n) ? n : '/app/dashboard');

export function WebAuth({ mode }: { mode: 'login' | 'signup' }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  useSeoMeta({ title: mode === 'login' ? 'Log in | Fincile' : 'Start free audit | Fincile', description: 'Log in or create a Fincile account.', path: `/${mode}`, noindex: true });

  const [error, setError] = useState(params.get('error') === 'google' ? 'Google sign-in did not finish. Try again, or use email.' : '');
  const [busy, setBusy] = useState(false);
  // Email we sent a confirm link to. Set after sign-up, or after logging in to an unconfirmed account.
  const [sentTo, setSentTo] = useState('');
  const [google, setGoogle] = useState(false);

  useEffect(() => {
    api<{ google: boolean }>('/api/auth/providers').then((p) => setGoogle(p.google), () => {});
  }, []);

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
      const res = await api<{ confirm?: boolean; email?: string }>(`/api/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify({ email: form.get('email'), password: form.get('password'), name: form.get('name') || '', next }),
      });
      if (res.confirm) return setSentTo(res.email || String(form.get('email')));
      // Full load for token pages so analytics (loaded on other pages) never sees the token in a page view.
      if (next.startsWith('/join')) window.location.assign(next); else navigate(next);
    } catch (err) {
      if (err instanceof ApiError && err.data.confirm) return setSentTo(String(err.data.email || form.get('email')));
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const other = mode === 'login' ? '/signup' : '/login';
  const q = next !== '/app/dashboard' ? `?next=${encodeURIComponent(next)}` : '';

  if (sentTo) {
    return (
      <div className="grid min-h-screen place-items-center px-5 py-12">
        <div className="w-full max-w-[420px]">
          <Brand />
          <h1 className="display mt-10 text-[2.5rem] font-semibold leading-tight tracking-[-0.035em]">Check your inbox</h1>
          <p role="status" className="mt-4 text-muted-foreground">
            We sent a link to <strong className="text-foreground">{sentTo}</strong>. Click it to finish and sign in. It works once, within 24 hours.
          </p>
          <p className="mt-4 text-sm text-muted-foreground">
            No email after a few minutes? Check spam, or <button type="button" className="link" onClick={() => setSentTo('')}>try again</button>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-screen place-items-center px-5 py-12">
      <div className="w-full max-w-[420px]">
        <Brand />
        <h1 className="display mt-10 text-[2.5rem] font-semibold leading-tight tracking-[-0.035em]">
          {mode === 'login' ? 'Log in to Fincile' : 'Start your free audit'}
        </h1>
        <p className="mt-2 text-muted-foreground">
          {mode === 'login' ? 'Welcome back.' : 'Free for up to 100 orders. No card needed.'}
        </p>
        {params.get('reset') && <p role="status" className="mt-6 text-sm text-primary">Password changed. Log in with your new password.</p>}
        {google && (
          <>
            <a href={`/api/auth/google/start?next=${encodeURIComponent(next)}`} className="btn btn-ghost mt-8 w-full">
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
              Continue with Google
            </a>
            <p className="mt-6 text-center text-sm text-muted-foreground">or use email</p>
          </>
        )}
        <form onSubmit={submit} className={`${google ? 'mt-4' : 'mt-8'} grid gap-5`}>
          {mode === 'signup' && (
            <div className="grid gap-2">
              <label htmlFor="name" className="text-sm font-medium">Name <span className="font-normal text-muted-foreground">(optional)</span></label>
              <input id="name" name="name" className="field-input" autoComplete="name" maxLength={120} />
            </div>
          )}
          <div className="grid gap-2">
            <label htmlFor="email" className="text-sm font-medium">Email</label>
            <input id="email" name="email" type="email" className="field-input" autoComplete="email" defaultValue={params.get('email') ?? ''} required />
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
