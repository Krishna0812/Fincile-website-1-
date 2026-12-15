import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/webApi';
import { useMe } from '@/lib/useMe';
import { useSeoMeta } from '@/lib/seo';
import { AppShell, ErrorNote } from './AppShell';

// Account page: team members (Tieout seats). All state comes from the API.

// ---------- /app/team ----------
type Team = {
  members: { id: string; email: string; name: string; role: string }[];
  invites: { id: string; email: string; role: string; expires_at: string }[];
  seats: number; role: string; me: string;
};

export function TeamPage() {
  useSeoMeta({ title: 'Team | Fincile', description: 'Team members.', path: '/app/team', noindex: true });
  const { me, error: meError } = useMe();
  const [data, setData] = useState<Team | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api<Team>('/api/team'));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'We could not load your team. Try again.');
    }
  }, []);
  useEffect(() => { if (me?.features.closechase) load(); }, [me, load]);

  const run = async (key: string, fn: () => Promise<unknown>, message: string) => {
    setBusy(key);
    setError('');
    setNotice('');
    try {
      await fn();
      setNotice(message);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy('');
    }
  };

  const invite = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    run('invite', async () => {
      const r = await api<{ emailed: boolean; url?: string }>('/api/team', { method: 'POST', body: JSON.stringify({ email: f.get('email'), role: f.get('role') }) });
      form.reset();
      if (!r.emailed && r.url) setTimeout(() => setNotice(`Email could not be sent. Share this invite link: ${r.url}`));
    }, 'Invite sent. It expires in 7 days.');
  };

  const manager = data && (data.role === 'owner' || data.role === 'admin');
  return (
    <AppShell user={me?.user ?? null} closechase={me?.features.closechase}>
      <h1 className="display text-[2.5rem] font-semibold tracking-[-0.035em]">Account</h1>
      <div className="mt-6" />
      {me && !me.features.closechase && <p className="text-muted-foreground">Teams are not available yet.</p>}
      {(meError || error) && <div className="mb-6"><ErrorNote>{meError || error}</ErrorNote></div>}
      {notice && <p role="status" className="mb-6 break-all text-sm text-primary">{notice}</p>}

      {data && (
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <section className="panel p-6" aria-labelledby="mem-h">
            <h2 id="mem-h" className="text-lg font-semibold">Members</h2>
            <p className="mt-1 text-sm text-muted-foreground">{data.seats > 1 ? `${data.members.length + data.invites.length} of ${data.seats} seats used, including pending invites.` : 'Team members are not available on this account.'}</p>
            <ul className="mt-4 grid gap-3 text-sm">
              {data.members.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{m.name || m.email} <span className="text-muted-foreground">{m.name ? m.email : ''} ({m.role})</span></span>
                  {manager && m.role !== 'owner' && m.id !== data.me && (
                    <button type="button" className="btn btn-ghost h-8 px-3 text-destructive" disabled={!!busy}
                      onClick={() => window.confirm(`Remove ${m.email}? They lose access to this team's clients and files right away.`) && run(`rm-${m.id}`, () => api(`/api/team/${m.id}`, { method: 'DELETE' }), 'Member removed.')}>Remove</button>
                  )}
                </li>
              ))}
              {data.invites.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
                  <span>{i.email} (invited, {i.role})</span>
                  <button type="button" className="btn btn-ghost h-8 px-3" disabled={!!busy} onClick={() => run(`ri-${i.id}`, () => api(`/api/team/invites/${i.id}`, { method: 'DELETE' }), 'Invite cancelled.')}>Cancel invite</button>
                </li>
              ))}
            </ul>
          </section>
          {manager && data.seats > 1 && (
            <form onSubmit={invite} className="panel grid content-start gap-4 p-6" aria-labelledby="inv-h">
              <h2 id="inv-h" className="text-lg font-semibold">Invite a teammate</h2>
              <div className="grid gap-2"><label htmlFor="i-email" className="text-sm font-medium">Email</label><input id="i-email" name="email" type="email" className="field-input" required maxLength={254} /></div>
              <div className="grid gap-2">
                <label htmlFor="i-role" className="text-sm font-medium">Role</label>
                <select id="i-role" name="role" className="field-input" defaultValue="member"><option value="member">Member: works on clients</option><option value="admin">Admin: also manages billing and team</option></select>
              </div>
              <button type="submit" className="btn btn-primary justify-self-start" disabled={!!busy} aria-busy={busy === 'invite'}>Send invite</button>
            </form>
          )}
        </div>
      )}
    </AppShell>
  );
}
