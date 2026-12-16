import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Check, Loader2, Upload } from 'lucide-react';
import { api, ApiError } from '@/lib/webApi';
import { useSeoMeta } from '@/lib/seo';
import { Brand } from '@/components/Navbar';
import { ErrorNote } from './AppShell';

// Pages reached from emails: client upload (no account), password reset, team invite. All noindex.

function Frame({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="grid min-h-screen place-items-start justify-center px-5 py-12">
      <main id="main" className={`w-full ${wide ? 'max-w-[680px]' : 'max-w-[420px]'}`}>
        <Brand />
        {children}
      </main>
    </div>
  );
}

// ---------- /upload/:token ----------
type UploadView = {
  orgName: string; clientName: string; period: string; dueAt: string;
  requests: { id: string; name: string; files: number; canUpload: boolean; status: string; note: string }[];
};
const CLIENT_STATUS: Record<string, string> = {
  requested: 'Needed', missing: 'Needed', overdue: 'Overdue', rejected: 'Needs a new file', received: 'Received, waiting for review',
  under_review: 'Being reviewed', accepted: 'Accepted',
};
const ACCEPT = '.pdf,.png,.jpg,.jpeg,.xlsx,.docx,.csv';

export function UploadPage() {
  const { token = '' } = useParams();
  useSeoMeta({ title: 'Upload documents', description: 'Secure document upload.', path: '/upload', noindex: true });
  const [view, setView] = useState<UploadView | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [stopped, setStopped] = useState(false);

  const load = useCallback(async () => {
    try {
      setView(await api<UploadView>(`/api/upload/${token}`));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'We could not load this page. Check your connection and try again.');
    }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const send = async (e: FormEvent<HTMLFormElement>, requestId: string, name: string) => {
    e.preventDefault();
    const form = e.currentTarget;
    const body = new FormData(form);
    body.set('requestId', requestId);
    setBusy(requestId);
    setError('');
    setNotice('');
    try {
      // Not the JSON helper: the browser must set the multipart boundary itself.
      const res = await fetch(`/api/upload/${token}`, { method: 'POST', body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Upload failed. Try again.');
      const dup = data.duplicates?.length ? ` ${data.duplicates.length} file(s) were already uploaded and were skipped.` : '';
      setNotice(data.stored?.length ? `Uploaded ${data.stored.length} file(s) for ${name}.${dup}` : `Nothing new uploaded.${dup}`);
      form.reset();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Try again.');
    } finally {
      setBusy('');
    }
  };

  const unsubscribe = () => {
    api(`/api/upload/${token}/unsubscribe`, { method: 'POST' }).then(() => setStopped(true)).catch(() => setError('Could not stop emails. Try again.'));
  };

  return (
    <Frame wide>
      {!view && !error && <p className="mt-10 flex items-center gap-2 text-muted-foreground"><Loader2 size={18} className="animate-spin" aria-hidden="true" /> Loading</p>}
      {error && <div className="mt-10"><ErrorNote>{error}</ErrorNote></div>}
      {view && (
        <>
          <h1 className="display mt-10 text-[2.1rem] font-semibold leading-tight tracking-[-0.03em]">Documents for {view.clientName}, <span className="num">{view.period}</span></h1>
          <p className="mt-2 text-muted-foreground">{view.orgName} asked for these documents. Due <time dateTime={view.dueAt}>{new Date(view.dueAt).toLocaleDateString()}</time>. You do not need an account.</p>
          {notice && <p role="status" className="mt-6 rounded-lg bg-primary/10 px-3.5 py-3 text-sm text-primary">{notice}</p>}
          <ul className="mt-8 grid gap-4">
            {view.requests.map((r) => (
              <li key={r.id} className="panel grid gap-3 p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-semibold">{r.name}</h2>
                  <span className={`text-sm ${r.status === 'accepted' ? 'text-primary' : r.status === 'overdue' || r.status === 'rejected' ? 'text-destructive' : 'text-muted-foreground'}`}>
                    {r.status === 'accepted' && <Check size={14} className="mr-1 inline" aria-hidden="true" />}{CLIENT_STATUS[r.status] ?? r.status}
                  </span>
                </div>
                {r.note && <p className="text-sm">Note from your accountant: {r.note}</p>}
                {r.files > 0 && <p className="text-sm text-muted-foreground">{r.files} file(s) received so far.</p>}
                {r.canUpload && (
                  <form onSubmit={(e) => send(e, r.id, r.name)} className="flex flex-wrap items-center gap-3">
                    <label className="sr-only" htmlFor={`f-${r.id}`}>Files for {r.name}</label>
                    <input id={`f-${r.id}`} name="files" type="file" multiple required accept={ACCEPT} className="min-w-0 flex-1 text-sm" />
                    <button type="submit" className="btn btn-primary" disabled={!!busy} aria-busy={busy === r.id}>
                      {busy === r.id ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />} Upload
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-muted-foreground">PDF, PNG, JPG, Excel (.xlsx), Word (.docx) or CSV. Up to 25 MB per file and 10 files at a time. Files go only to {view.orgName}.</p>
          <p className="mt-4 text-sm text-muted-foreground">
            {stopped ? 'Reminder emails are stopped. You can still upload here.' : <>Don't want reminder emails? <button type="button" className="link" onClick={unsubscribe}>Stop reminders</button></>}
          </p>
        </>
      )}
    </Frame>
  );
}

// ---------- /reset ----------
export function ResetPage() {
  useSeoMeta({ title: 'Reset password | Fincile', description: 'Reset your Fincile password.', path: '/reset', noindex: true });
  const [params] = useSearchParams();
  const token = params.get('token');
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      if (token) {
        await api('/api/auth/reset', { method: 'POST', body: JSON.stringify({ token, password: f.get('password') }) });
        navigate('/login?reset=1');
      } else {
        await api('/api/auth/reset-request', { method: 'POST', body: JSON.stringify({ email: f.get('email') }) });
        setSent(true);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Frame>
      <h1 className="display mt-10 text-[2.5rem] font-semibold leading-tight tracking-[-0.035em]">{token ? 'Choose a new password' : 'Reset your password'}</h1>
      {sent ? (
        <p role="status" className="mt-6 text-muted-foreground">If an account uses that email, we sent a reset link. It works once and expires in 1 hour.</p>
      ) : (
        <form onSubmit={submit} className="mt-8 grid gap-5">
          {token ? (
            <div className="grid gap-2">
              <label htmlFor="password" className="text-sm font-medium">New password</label>
              <input id="password" name="password" type="password" className="field-input" required minLength={10} autoComplete="new-password" aria-describedby="pw-help" />
              <p id="pw-help" className="text-sm text-muted-foreground">At least 10 characters. This signs you out everywhere else.</p>
            </div>
          ) : (
            <div className="grid gap-2">
              <label htmlFor="email" className="text-sm font-medium">Email</label>
              <input id="email" name="email" type="email" className="field-input" required autoComplete="email" />
            </div>
          )}
          {error && <ErrorNote>{error}</ErrorNote>}
          <button type="submit" className="btn btn-primary w-full" disabled={busy} aria-busy={busy}>{token ? 'Save password' : 'Email me a reset link'}</button>
        </form>
      )}
      <p className="mt-6 text-sm"><Link to="/login" className="link">Back to log in</Link></p>
    </Frame>
  );
}

// ---------- /join ----------
export function JoinPage() {
  useSeoMeta({ title: 'Join a team | Fincile', description: 'Accept a team invite.', path: '/join', noindex: true });
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const next = `/join?token=${encodeURIComponent(token)}`;

  const accept = async () => {
    setBusy(true);
    setError('');
    try {
      await api('/api/team/accept', { method: 'POST', body: JSON.stringify({ token }) });
      navigate('/app/closechase');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) navigate(`/login?next=${encodeURIComponent(next)}`);
      else setError(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Frame>
      <h1 className="display mt-10 text-[2.5rem] font-semibold leading-tight tracking-[-0.035em]">Join your team on Fincile</h1>
      <p className="mt-2 text-muted-foreground">Log in or sign up with the email the invite was sent to, then accept.</p>
      {error && <div className="mt-6"><ErrorNote>{error}</ErrorNote></div>}
      <div className="mt-8 grid gap-3">
        <button type="button" className="btn btn-primary w-full" onClick={accept} disabled={busy || !token} aria-busy={busy}>Accept invite</button>
        <Link to={`/signup?next=${encodeURIComponent(next)}`} className="btn btn-ghost w-full">Create an account first</Link>
      </div>
    </Frame>
  );
}

// ---------- /verify ----------
export function VerifyPage() {
  useSeoMeta({ title: 'Confirm email | Fincile', description: 'Confirm your email for Fincile.', path: '/verify', noindex: true });
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ next: string }>('/api/auth/verify', { method: 'POST', body: JSON.stringify({ token }) })
      // Full load so the token page is gone from history and the new session is picked up everywhere.
      .then((r) => window.location.replace(r.next || '/app/dashboard'))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Something went wrong. Try the link again.'));
  }, [token]);

  return (
    <Frame>
      <h1 className="display mt-10 text-[2.5rem] font-semibold leading-tight tracking-[-0.035em]">Confirming your email</h1>
      {error ? (
        <>
          <div className="mt-6"><ErrorNote>{error}</ErrorNote></div>
          <p className="mt-6 text-sm text-muted-foreground"><Link to="/signup" className="link">Sign up</Link> or <Link to="/login" className="link">Log in</Link></p>
        </>
      ) : (
        <p role="status" className="mt-6 flex items-center gap-2 text-muted-foreground"><Loader2 size={18} className="animate-spin" aria-hidden="true" /> One moment…</p>
      )}
    </Frame>
  );
}
