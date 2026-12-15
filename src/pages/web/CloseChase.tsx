import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Copy, Download, Loader2, Printer, ShieldAlert } from 'lucide-react';
import { api, ApiError, type Me } from '@/lib/webApi';
import { useSeoMeta } from '@/lib/seo';
import { CC_PLANS, money } from '@/lib/site';
import { AppShell, ErrorNote } from './AppShell';
import { useMe } from '@/lib/useMe';

// CloseChase screens. Every number shown comes from the API; nothing is computed or trusted client-side.

type DocType = { id: string; name: string; custom: boolean };
type ClientRow = { id: string; name: string; contact_name: string; contact_email: string; schedule: string; open_cycles: number };
type Progress = { total: number; accepted: number; percent: number; complete: boolean };
type Activity = { action: string; detail: string; created_at: string; client_name?: string | null; cycle_id?: string | null };

const STATUS_LABEL: Record<string, string> = {
  not_requested: 'Not requested', requested: 'Requested', received: 'Received', under_review: 'Under review',
  accepted: 'Accepted', rejected: 'Rejected', missing: 'Missing', overdue: 'Overdue',
};
const SETTABLE = ['not_requested', 'requested', 'received', 'under_review', 'accepted', 'rejected', 'missing'];
const STATUS_TONE: Record<string, string> = {
  accepted: 'text-primary', overdue: 'text-destructive', rejected: 'text-destructive', missing: 'text-destructive',
};
const ACTION_LABEL: Record<string, string> = {
  'client.created': 'Client added', 'client.updated': 'Client updated', 'client.archived': 'Client archived', 'client.restored': 'Client restored',
  'cycle.created': 'Collection started', 'email.request': 'Request emailed', 'email.unsubscribed': 'Client stopped emails',
  'file.uploaded': 'Client uploaded', 'file.downloaded': 'File downloaded', 'link.revoked': 'Upload link revoked', 'link.viewed': 'Upload link opened by staff',
  'client.deleted': 'Client deleted',
};
const actionLabel = (a: string) => ACTION_LABEL[a] ?? (a.startsWith('request.') ? `Marked ${STATUS_LABEL[a.slice(8)]?.toLowerCase() ?? a.slice(8)}` : a);
const when = (iso: string) => new Date(iso).toLocaleString();
const thisMonth = () => new Date().toISOString().slice(0, 7);
const EXPORT_PLANS = ['pro', 'firm'];
const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

function Shell({ me, children }: { me: Me | null; children: React.ReactNode }) {
  return (
    <AppShell user={me?.user ?? null} closechase product="closechase" plan={me?.entitlements.closechase}>
      {me && !me.features.closechase ? <p className="text-muted-foreground">CloseChase is not available yet.</p> : children}
    </AppShell>
  );
}

function Bar({ percent }: { percent: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Accepted documents">
      <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${percent}%` }} />
    </div>
  );
}

function Checklist({ docTypes, selected, onChange }: { docTypes: DocType[]; selected: Set<string>; onChange: (s: Set<string>) => void }) {
  return (
    <fieldset className="grid gap-2 sm:grid-cols-2">
      <legend className="mb-2 text-sm font-medium">Documents to collect every cycle</legend>
      {docTypes.map((d) => (
        <label key={d.id} className="flex items-center gap-2.5 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-[hsl(var(--primary))]"
            checked={selected.has(d.id)}
            onChange={(e) => {
              const next = new Set(selected);
              if (e.target.checked) next.add(d.id); else next.delete(d.id);
              onChange(next);
            }}
          />
          {d.name}
        </label>
      ))}
    </fieldset>
  );
}

function useCheckout() {
  const [paying, setPaying] = useState('');
  const [error, setError] = useState('');
  const checkout = async (plan: string) => {
    setPaying(plan);
    setError('');
    try {
      const { checkoutUrl } = await api<{ checkoutUrl: string }>('/api/billing/checkout', { method: 'POST', body: JSON.stringify({ product: 'closechase', plan }) });
      window.location.assign(checkoutUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout is unavailable right now.');
      setPaying('');
    }
  };
  return { paying, error, checkout };
}

// ---------- Dashboard: /app/closechase ----------
export function CcHome() {
  useSeoMeta({ title: 'CloseChase | Fincile', description: 'Your CloseChase dashboard.', path: '/app/closechase', noindex: true });
  const { me, error: meError } = useMe();
  const [params] = useSearchParams();
  const [from, setFrom] = useState(thisMonth());
  const [to, setTo] = useState(thisMonth());
  const [dash, setDash] = useState<{ stats: Record<string, number>; activity: Activity[] } | null>(null);
  const [clients, setClients] = useState<ClientRow[] | null>(null);
  const [docTypes, setDocTypes] = useState<DocType[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set(['bank_statements', 'credit_card_statements', 'sales_invoices', 'expense_receipts']));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { paying, error: payError, checkout } = useCheckout();

  const load = useCallback(async () => {
    try {
      const [d, c, t] = await Promise.all([
        api<{ stats: Record<string, number>; activity: Activity[] }>(`/api/closechase/dashboard?from=${from}&to=${to}`),
        api<{ clients: ClientRow[] }>('/api/closechase/clients'),
        api<{ docTypes: DocType[] }>('/api/closechase/doc-types'),
      ]);
      setDash(d);
      setClients(c.clients);
      setDocTypes(t.docTypes);
    } catch {
      setError('We could not load CloseChase. Try again.');
    }
  }, [from, to]);

  useEffect(() => {
    if (me?.features.closechase) load();
  }, [me, load]);

  const addClient = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setBusy(true);
    setError('');
    try {
      await api('/api/closechase/clients', {
        method: 'POST',
        body: JSON.stringify({ name: f.get('name'), contactName: f.get('contactName'), contactEmail: f.get('contactEmail'), schedule: f.get('schedule'), requirements: [...selected] }),
      });
      form.reset();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the client.');
    } finally {
      setBusy(false);
    }
  };

  const plan = me?.entitlements.closechase;
  const s = dash?.stats;
  const tiles: [string, number | string | undefined][] = [
    ['Clients', s?.clients], ['Active cycles', s?.activeCycles], ['Documents requested', s?.requested], ['Received', s?.received],
    ['Outstanding', s?.missing], ['Overdue', s?.overdue], ['Completion', s ? `${s.completionRate}%` : undefined],
  ];
  const noClients = clients?.length === 0;

  return (
    <Shell me={me}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-[2.5rem] font-semibold tracking-[-0.035em]">CloseChase</h1>
          <p className="mt-1 text-sm"><Link to="/app/closechase/reports" className="link">Monthly reports</Link></p>
        </div>
        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label className="grid gap-1">From<input type="month" className="field-input" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="grid gap-1">To<input type="month" className="field-input" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
      </div>
      {(meError || error) && <div className="mt-6"><ErrorNote>{meError || error}</ErrorNote></div>}
      {params.get('billing') === 'return' && <p role="status" className="mt-6 rounded-lg bg-accent px-3.5 py-3 text-sm text-accent-foreground">Thanks. Your plan updates here as soon as Dodo Payments confirms it, usually within a minute.</p>}

      <section aria-label="Totals for the selected months" className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {tiles.map(([label, value]) => (
          <div key={label} className="panel p-4">
            <p className="text-sm text-muted-foreground">{label}</p>
            {value === undefined ? <span className="skeleton mt-2 block h-7 w-12" /> : <p className="num mt-1 text-2xl">{value}</p>}
          </div>
        ))}
      </section>

      {noClients && (
        <section className="panel mt-6 p-6" aria-labelledby="start-h">
          <h2 id="start-h" className="text-lg font-semibold">Get started</h2>
          <ol className="mt-3 grid gap-1.5 text-sm text-muted-foreground">
            <li>1. Add your first client and tick the documents you need from them.</li>
            <li>2. Open the client and start a collection for a month.</li>
            <li>3. Send the request email. Your client uploads through a private link, no account needed.</li>
            <li>4. Review each file and accept or reject it. The collection completes when everything is accepted.</li>
          </ol>
        </section>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <form onSubmit={addClient} className="panel grid gap-4 p-6 md:p-8" aria-labelledby="add-h">
          <h2 id="add-h" className="text-lg font-semibold">Add client</h2>
          <div className="grid gap-2"><label htmlFor="cc-name" className="text-sm font-medium">Client name</label><input id="cc-name" name="name" className="field-input" required maxLength={120} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2"><label htmlFor="cc-cn" className="text-sm font-medium">Contact name</label><input id="cc-cn" name="contactName" className="field-input" maxLength={120} /></div>
            <div className="grid gap-2"><label htmlFor="cc-ce" className="text-sm font-medium">Contact email</label><input id="cc-ce" name="contactEmail" type="email" className="field-input" maxLength={254} /></div>
          </div>
          <div className="grid gap-2">
            <label htmlFor="cc-sch" className="text-sm font-medium">Collection schedule</label>
            <select id="cc-sch" name="schedule" className="field-input" defaultValue="monthly"><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="none">No fixed schedule</option></select>
          </div>
          <Checklist docTypes={docTypes} selected={selected} onChange={setSelected} />
          <button type="submit" className="btn btn-primary" disabled={busy || !me} aria-busy={busy}>
            {busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : null}Add client
          </button>
        </form>

        <div className="grid content-start gap-6">
          <section className="panel p-6" aria-labelledby="plan-h">
            <h2 id="plan-h" className="text-lg font-semibold">Plan</h2>
            {!plan ? <span className="skeleton mt-3 block h-5 w-40" /> : (
              <>
                <p className="mt-2 text-muted-foreground">
                  {CC_PLANS.find((p) => p.id === plan)?.name}: up to {CC_PLANS.find((p) => p.id === plan)?.clients} active client{plan === 'free' ? '' : 's'}.
                </p>
                {plan === 'free' ? (
                  <div className="mt-4 grid gap-2">
                    {CC_PLANS.filter((p) => p.monthly > 0).map((p) => (
                      <button key={p.id} type="button" className="btn btn-ghost justify-between" onClick={() => checkout(p.id)} disabled={!!paying} aria-busy={paying === p.id}>
                        <span>Upgrade to {p.name} ({p.clients} clients)</span>
                        <span className="num text-muted-foreground">{paying === p.id ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : `${money(p.monthly)}/mo`}</span>
                      </button>
                    ))}
                  </div>
                ) : <p className="mt-4 text-sm text-muted-foreground">To change or cancel your plan, email <a href="mailto:support@getfincile.com" className="link">support@getfincile.com</a>.</p>}
                {payError && <div className="mt-3"><ErrorNote>{payError}</ErrorNote></div>}
              </>
            )}
          </section>

          <section className="panel p-6" aria-labelledby="act-h">
            <h2 id="act-h" className="text-lg font-semibold">Recent activity</h2>
            {!dash ? <span className="skeleton mt-3 block h-5 w-full" /> : dash.activity.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Nothing yet.</p> : (
              <ul className="mt-3 grid gap-2 text-sm">
                {dash.activity.map((a, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span>{actionLabel(a.action)}: {a.detail}{a.client_name && !a.detail.includes(a.client_name) ? ` (${a.client_name})` : ''}</span>
                    <time className="shrink-0 text-muted-foreground" dateTime={a.created_at}>{new Date(a.created_at).toLocaleDateString()}</time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <section className="mt-10" aria-labelledby="clients-h">
        <h2 id="clients-h" className="mb-4 text-lg font-semibold">Clients</h2>
        {clients === null ? <div className="panel grid gap-3 p-6">{[0, 1].map((i) => <span key={i} className="skeleton h-6 w-full" />)}</div>
          : noClients ? <div className="panel px-6 py-10 text-center text-sm text-muted-foreground">No clients yet. Add one above.</div>
          : (
            <div className="panel overflow-x-auto" tabIndex={0} role="region" aria-label="Clients table, scrolls sideways on small screens">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="font-mono text-[0.74rem] text-muted-foreground"><tr>{['Client', 'Contact', 'Schedule', 'Open cycles'].map((h) => <th key={h} scope="col" className="px-5 py-3 font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {clients.map((c) => (
                    <tr key={c.id} className="border-t border-border hover:bg-secondary">
                      <td className="px-5 py-3.5"><Link to={`/app/closechase/clients/${c.id}`} className="link">{c.name}</Link></td>
                      <td className="px-5 py-3.5">{c.contact_name || c.contact_email || '—'}</td>
                      <td className="px-5 py-3.5 capitalize">{c.schedule === 'none' ? 'None' : c.schedule}</td>
                      <td className="num px-5 py-3.5">{c.open_cycles}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>
    </Shell>
  );
}

// ---------- Client: /app/closechase/clients/:id ----------
type ClientDetail = {
  client: { id: string; name: string; contact_name: string; contact_email: string; notes: string; schedule: string; archived_at: string | null };
  requirements: { id: string; name: string }[];
  cycles: { id: string; period: string; due_at: string; status: string; progress: Progress }[];
  reminders: { days: number[]; paused: boolean; canCustomize: boolean };
};

export function CcClient() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  useSeoMeta({ title: 'Client | CloseChase', description: 'Client document collection.', path: `/app/closechase/clients/${id}`, noindex: true });
  const { me, error: meError } = useMe();
  const [data, setData] = useState<ClientDetail | null>(null);
  const [docTypes, setDocTypes] = useState<DocType[]>([]);
  const [canAddCustom, setCanAddCustom] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const [d, t] = await Promise.all([api<ClientDetail>(`/api/closechase/clients/${id}`), api<{ docTypes: DocType[]; canAddCustom: boolean }>('/api/closechase/doc-types')]);
      setData(d);
      setSelected(new Set(d.requirements.map((r) => r.id)));
      setDocTypes(t.docTypes);
      setCanAddCustom(t.canAddCustom);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 404 ? 'Client not found.' : 'We could not load this client. Try again.');
    }
  }, [id]);
  useEffect(() => {
    if (me?.features.closechase) load();
  }, [me, load]);

  const act = async (key: string, fn: () => Promise<unknown>, message = '') => {
    setBusy(key);
    setError('');
    setSaved('');
    try {
      await fn();
      setSaved(message);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy('');
    }
  };

  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    act('save', () => api(`/api/closechase/clients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: f.get('name'), contactName: f.get('contactName'), contactEmail: f.get('contactEmail'), notes: f.get('notes'), schedule: f.get('schedule'), requirements: [...selected] }),
    }), 'Saved.');
  };

  const addType = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const name = new FormData(form).get('typeName');
    act('type', async () => {
      const t = await api<{ id: string }>('/api/closechase/doc-types', { method: 'POST', body: JSON.stringify({ name }) });
      setSelected((s) => new Set(s).add(t.id));
      form.reset();
    }, 'Document type added. Save the client to keep it on the checklist.');
  };

  const startCycle = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy('cycle');
    setError('');
    api<{ id: string }>('/api/closechase/cycles', { method: 'POST', body: JSON.stringify({ clientId: id, period: f.get('period'), dueAt: f.get('dueAt') }) })
      .then((r) => navigate(`/app/closechase/cycles/${r.id}`))
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not start the collection.'))
      .finally(() => setBusy(''));
  };

  const saveReminders = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const days = String(f.get('days') ?? '').split(',').map((d) => Number(d.trim())).filter((d) => d);
    act('rem', () => api(`/api/closechase/clients/${id}`, { method: 'PATCH', body: JSON.stringify({ reminderDays: days, remindersPaused: f.get('paused') === 'on' }) }), 'Reminder settings saved.');
  };

  const remove = () => {
    if (!window.confirm('Delete this client for good? This removes every collection, uploaded file and history entry for this client. It cannot be undone.')) return;
    setBusy('delete');
    api(`/api/closechase/clients/${id}`, { method: 'DELETE' })
      .then(() => navigate('/app/closechase'))
      .catch((err) => { setError(err instanceof Error ? err.message : 'Could not delete the client.'); setBusy(''); });
  };

  const c = data?.client;
  return (
    <Shell me={me}>
      <p className="text-sm"><Link to="/app/closechase" className="link">CloseChase</Link></p>
      <h1 className="display mt-2 text-[2.5rem] font-semibold tracking-[-0.035em]">{c?.name ?? <span className="skeleton inline-block h-8 w-48" />}</h1>
      {c?.archived_at && <p className="chip mt-3">Archived</p>}
      {(meError || error) && <div className="mt-6"><ErrorNote>{meError || error}</ErrorNote></div>}
      {saved && <p role="status" className="mt-6 text-sm text-primary">{saved}</p>}

      {c && (
        <div className="mt-8 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          <div className="grid content-start gap-6">
            <form key={c.id + (c.archived_at ?? '')} onSubmit={save} className="panel grid gap-4 p-6 md:p-8" aria-labelledby="edit-h">
              <h2 id="edit-h" className="text-lg font-semibold">Details and checklist</h2>
              <div className="grid gap-2"><label htmlFor="e-name" className="text-sm font-medium">Client name</label><input id="e-name" name="name" className="field-input" required maxLength={120} defaultValue={c.name} /></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-2"><label htmlFor="e-cn" className="text-sm font-medium">Contact name</label><input id="e-cn" name="contactName" className="field-input" maxLength={120} defaultValue={c.contact_name} /></div>
                <div className="grid gap-2"><label htmlFor="e-ce" className="text-sm font-medium">Contact email</label><input id="e-ce" name="contactEmail" type="email" className="field-input" maxLength={254} defaultValue={c.contact_email} /></div>
              </div>
              <div className="grid gap-2">
                <label htmlFor="e-sch" className="text-sm font-medium">Collection schedule</label>
                <select id="e-sch" name="schedule" className="field-input" defaultValue={c.schedule}><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="none">No fixed schedule</option></select>
              </div>
              <div className="grid gap-2"><label htmlFor="e-notes" className="text-sm font-medium">Notes</label><textarea id="e-notes" name="notes" className="field-input min-h-20" maxLength={2000} defaultValue={c.notes} /></div>
              <Checklist docTypes={docTypes} selected={selected} onChange={setSelected} />
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="btn btn-primary" disabled={!!busy} aria-busy={busy === 'save'}>Save</button>
                <button type="button" className="btn btn-ghost" disabled={!!busy}
                  onClick={() => act('archive', () => api(`/api/closechase/clients/${id}`, { method: 'PATCH', body: JSON.stringify({ archived: !c.archived_at }) }), c.archived_at ? 'Client restored.' : 'Client archived.')}>
                  {c.archived_at ? 'Restore client' : 'Archive client'}
                </button>
                {c.archived_at && (
                  <button type="button" className="btn btn-ghost text-destructive" disabled={!!busy} aria-busy={busy === 'delete'} onClick={remove}>Delete client and files</button>
                )}
              </div>
            </form>
            {me && me.entitlements.closechase !== 'free' && (
              <form key={data.reminders.days.join()} onSubmit={saveReminders} className="panel grid gap-4 p-6" aria-labelledby="rem-h">
                <h2 id="rem-h" className="text-lg font-semibold">Email reminders</h2>
                <p className="text-sm text-muted-foreground">We email the client on these days after the request goes out, while documents are still missing. One overdue notice is sent after the due date.</p>
                <div className="grid gap-2">
                  <label htmlFor="r-days" className="text-sm font-medium">Days after the request</label>
                  <input id="r-days" name="days" className="field-input" defaultValue={data.reminders.days.join(', ')} disabled={!data.reminders.canCustomize} aria-describedby="r-help" />
                  <p id="r-help" className="text-sm text-muted-foreground">{data.reminders.canCustomize ? 'Up to 5 numbers between 1 and 60, separated by commas.' : 'Custom days are on the Pro and Firm plans.'}</p>
                </div>
                <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" name="paused" className="size-4 accent-[hsl(var(--primary))]" defaultChecked={data.reminders.paused} disabled={!data.reminders.canCustomize} /> Pause reminders for this client</label>
                {data.reminders.canCustomize && <button type="submit" className="btn btn-ghost justify-self-start" disabled={!!busy} aria-busy={busy === 'rem'}>Save reminders</button>}
              </form>
            )}
            {canAddCustom && (
              <form onSubmit={addType} className="panel flex flex-wrap items-end gap-3 p-6">
                <div className="grid flex-1 gap-2"><label htmlFor="t-name" className="text-sm font-medium">New document type</label><input id="t-name" name="typeName" className="field-input" required maxLength={80} /></div>
                <button type="submit" className="btn btn-ghost" disabled={!!busy}>Add type</button>
              </form>
            )}
          </div>

          <div className="grid content-start gap-6">
            {!c.archived_at && (
              <form onSubmit={startCycle} className="panel grid gap-4 p-6" aria-labelledby="cyc-h">
                <h2 id="cyc-h" className="text-lg font-semibold">Start a collection</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid gap-2"><label htmlFor="c-p" className="text-sm font-medium">Accounting period</label><input id="c-p" name="period" type="month" className="field-input" required defaultValue={thisMonth()} /></div>
                  <div className="grid gap-2"><label htmlFor="c-d" className="text-sm font-medium">Documents due</label><input id="c-d" name="dueAt" type="date" className="field-input" required /></div>
                </div>
                <button type="submit" className="btn btn-primary" disabled={!!busy} aria-busy={busy === 'cycle'}>Start collection <ArrowRight size={18} className="arrow" aria-hidden="true" /></button>
              </form>
            )}
            <section className="panel p-6" aria-labelledby="hist-h">
              <h2 id="hist-h" className="text-lg font-semibold">Collection history</h2>
              {data.cycles.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No collections yet.</p> : (
                <ul className="mt-3 grid gap-4">
                  {data.cycles.map((y) => (
                    <li key={y.id} className="grid gap-1.5">
                      <div className="flex justify-between gap-3 text-sm">
                        <Link to={`/app/closechase/cycles/${y.id}`} className="link num">{y.period}</Link>
                        <span className="text-muted-foreground">{y.status === 'complete' ? <><Check size={14} className="inline" aria-hidden="true" /> Complete</> : `${y.progress.accepted} of ${y.progress.total} accepted`}</span>
                      </div>
                      <Bar percent={y.progress.percent} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </Shell>
  );
}

// ---------- Cycle: /app/closechase/cycles/:id ----------
type CycleDetail = {
  cycle: { id: string; period: string; due_at: string; status: string; client_id: string; client_name: string };
  requests: { id: string; doc_name: string; status: string; effective_status: string; note: string; updated_at: string }[];
  progress: Progress;
  events: Activity[];
  files: { id: string; request_id: string; filename: string; size: number; version: number; uploaded_at: string }[];
  links: { id: string; expires_at: string; revoked_at: string | null; created_at: string }[];
  emails: { kind: string; to_email: string; status: string; created_at: string }[];
};

export function CcCycle() {
  const { id = '' } = useParams();
  useSeoMeta({ title: 'Collection | CloseChase', description: 'Document collection for one period.', path: `/app/closechase/cycles/${id}`, noindex: true });
  const { me, error: meError } = useMe();
  const [data, setData] = useState<CycleDetail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api<CycleDetail>(`/api/closechase/cycles/${id}`));
    } catch (e) {
      setError(e instanceof ApiError && e.status === 404 ? 'Collection not found.' : 'We could not load this collection. Try again.');
    }
  }, [id]);
  useEffect(() => {
    if (me?.features.closechase) load();
  }, [me, load]);

  const setStatus = async (requestId: string, status: string) => {
    setBusy(requestId);
    setError('');
    try {
      await api(`/api/closechase/requests/${requestId}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the document.');
    } finally {
      setBusy('');
    }
  };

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
  const getLink = () => run('link', async () => {
    const { url } = await api<{ url: string }>(`/api/closechase/cycles/${id}/links`, { method: 'POST' });
    setLinkUrl(url);
    await navigator.clipboard?.writeText(url).catch(() => undefined);
  }, 'Upload link copied. Anyone with this link can upload files for this collection, so share it only with your client.');

  const y = data?.cycle;
  const activeLinks = data?.links.filter((l) => !l.revoked_at && new Date(l.expires_at) > new Date()) ?? [];
  const canExport = EXPORT_PLANS.includes(me?.entitlements.closechase ?? 'free');
  return (
    <Shell me={me}>
      <p className="text-sm"><Link to="/app/closechase" className="link">CloseChase</Link>{y && <> / <Link to={`/app/closechase/clients/${y.client_id}`} className="link">{y.client_name}</Link></>}</p>
      <h1 className="display mt-2 text-[2.5rem] font-semibold tracking-[-0.035em]">{y ? <>{y.client_name}, <span className="num">{y.period}</span></> : <span className="skeleton inline-block h-8 w-64" />}</h1>
      {(meError || error) && <div className="mt-6"><ErrorNote>{meError || error}</ErrorNote></div>}
      {notice && <p role="status" className="mt-6 text-sm text-primary">{notice}</p>}

      {data && y && (
        <>
          <div className="mt-6 flex flex-wrap gap-2 print:hidden">
            <button type="button" className="btn btn-primary" disabled={!!busy} aria-busy={busy === 'send'}
              onClick={() => run('send', () => api(`/api/closechase/cycles/${id}/send`, { method: 'POST' }), 'Request emailed to your client.')}>
              Email request to client
            </button>
            <button type="button" className="btn btn-ghost" disabled={!!busy} aria-busy={busy === 'link'} onClick={getLink}><Copy size={16} aria-hidden="true" /> Copy upload link</button>
            {canExport && <a className="btn btn-ghost" href={`/api/closechase/cycles/${id}/report`}><Download size={16} aria-hidden="true" /> CSV</a>}
            <button type="button" className="btn btn-ghost" onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> Print or save PDF</button>
          </div>
          {linkUrl && <p className="mt-3 break-all rounded-md bg-secondary px-3 py-2 font-mono text-xs print:hidden">{linkUrl}</p>}

          <section className="panel mt-8 grid gap-3 p-6" aria-labelledby="prog-h">
            <div className="flex flex-wrap justify-between gap-3">
              <h2 id="prog-h" className="text-lg font-semibold">{y.status === 'complete' ? 'Complete' : 'In progress'}</h2>
              <p className="text-sm text-muted-foreground">Due <time dateTime={y.due_at}>{new Date(y.due_at).toLocaleDateString()}</time></p>
            </div>
            <Bar percent={data.progress.percent} />
            <p className="text-sm text-muted-foreground"><span className="num">{data.progress.accepted}</span> of <span className="num">{data.progress.total}</span> required documents accepted. A collection completes only when every document is accepted.</p>
          </section>

          <section className="mt-8" aria-labelledby="docs-h">
            <h2 id="docs-h" className="mb-4 text-lg font-semibold">Documents</h2>
            <div className="panel overflow-x-auto" tabIndex={0} role="region" aria-label="Documents table, scrolls sideways on small screens">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="font-mono text-[0.74rem] text-muted-foreground"><tr>{['Document', 'Status', 'Change status', 'Updated'].map((h) => <th key={h} scope="col" className="px-5 py-3 font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {data.requests.map((r) => (
                    <tr key={r.id} className="border-t border-border">
                      <td className="px-5 py-3.5">{r.doc_name}</td>
                      <td className={`px-5 py-3.5 font-medium ${STATUS_TONE[r.effective_status] ?? ''}`}>{STATUS_LABEL[r.effective_status]}</td>
                      <td className="px-5 py-3.5">
                        <select className="field-input h-9 py-0" aria-label={`Status of ${r.doc_name}`} value={r.status} disabled={busy === r.id} onChange={(e) => setStatus(r.id, e.target.value)}>
                          {SETTABLE.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                        </select>
                      </td>
                      <td className="px-5 py-3.5 text-muted-foreground">{when(r.updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="mt-8" aria-labelledby="files-h">
            <h2 id="files-h" className="mb-4 text-lg font-semibold">Uploaded files</h2>
            <p className="mb-4 flex gap-2 text-sm text-muted-foreground"><ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> Files are not scanned for viruses. Open them only on a device with up-to-date antivirus.</p>
            {data.files.length === 0 ? <p className="panel p-6 text-sm text-muted-foreground">No files yet. Share the upload link or email the request.</p> : (
              <ul className="panel grid gap-2 p-6 text-sm">
                {data.files.map((f) => (
                  <li key={f.id} className="flex flex-wrap justify-between gap-3">
                    <span>{data.requests.find((r) => r.id === f.request_id)?.doc_name}: <a className="link" href={`/api/closechase/files/${f.id}`}>{f.filename}</a> <span className="text-muted-foreground">v{f.version}, {kb(f.size)}</span></span>
                    <time className="text-muted-foreground" dateTime={f.uploaded_at}>{when(f.uploaded_at)}</time>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-8 grid gap-6 md:grid-cols-2 print:hidden">
            <div className="panel p-6" aria-labelledby="links-h">
              <h2 id="links-h" className="text-lg font-semibold">Upload links</h2>
              {activeLinks.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No active link.</p> : (
                <ul className="mt-3 grid gap-2 text-sm">
                  {activeLinks.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>Expires {new Date(l.expires_at).toLocaleDateString()}</span>
                      <button type="button" className="btn btn-ghost h-8 px-3 text-destructive" disabled={!!busy}
                        onClick={() => run('revoke', () => api(`/api/closechase/links/${l.id}`, { method: 'DELETE' }), 'Link revoked. The old link no longer works.')}>Revoke</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="panel p-6" aria-labelledby="mail-h">
              <h2 id="mail-h" className="text-lg font-semibold">Emails sent</h2>
              {data.emails.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">None yet.</p> : (
                <ul className="mt-3 grid gap-2 text-sm">
                  {data.emails.map((m, i) => (
                    <li key={i} className="flex justify-between gap-3"><span className="capitalize">{m.kind} <span className="text-muted-foreground">({m.status})</span></span><time className="text-muted-foreground" dateTime={m.created_at}>{when(m.created_at)}</time></li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="mt-8" aria-labelledby="trail-h">
            <h2 id="trail-h" className="mb-4 text-lg font-semibold">Audit trail</h2>
            <ul className="panel grid gap-2 p-6 text-sm">
              {data.events.map((e, i) => (
                <li key={i} className="flex justify-between gap-3"><span>{actionLabel(e.action)}{e.detail ? `: ${e.detail}` : ''}</span><time className="shrink-0 text-muted-foreground" dateTime={e.created_at}>{when(e.created_at)}</time></li>
              ))}
            </ul>
          </section>
        </>
      )}
    </Shell>
  );
}

// ---------- Reports: /app/closechase/reports ----------
type Report = {
  period: string;
  rows: { cycleId: string; client: string; dueAt: string; accepted: number; required: number; complete: boolean; outstanding: string[] }[];
  totals: { collections: number; complete: number; accepted: number; required: number; percent: number };
  canExport: boolean;
};

export function CcReports() {
  useSeoMeta({ title: 'Reports | CloseChase', description: 'Monthly completion report.', path: '/app/closechase/reports', noindex: true });
  const { me, error: meError } = useMe();
  const [period, setPeriod] = useState(thisMonth());
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!me?.features.closechase) return;
    setError('');
    api<Report>(`/api/closechase/reports?period=${period}`).then(setData).catch((e) => {
      setData(null);
      setError(e instanceof ApiError && e.status === 402 ? 'Monthly reports are on the Solo plan and above.' : e instanceof Error ? e.message : 'Could not load the report.');
    });
  }, [me, period]);

  return (
    <Shell me={me}>
      <p className="text-sm print:hidden"><Link to="/app/closechase" className="link">CloseChase</Link></p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <h1 className="display text-[2.5rem] font-semibold tracking-[-0.035em]">Monthly report</h1>
        <div className="flex flex-wrap items-end gap-2 print:hidden">
          <div className="grid gap-2"><label htmlFor="r-period" className="text-sm font-medium">Period</label><input id="r-period" type="month" className="field-input" value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} /></div>
          {data?.canExport && <a className="btn btn-ghost" href={`/api/closechase/reports?period=${period}&format=csv`}><Download size={16} aria-hidden="true" /> CSV</a>}
          {data && <button type="button" className="btn btn-ghost" onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> Print or save PDF</button>}
        </div>
      </div>
      {(meError || error) && <div className="mt-6"><ErrorNote>{meError || error}</ErrorNote></div>}
      {data && (
        <>
          <p className="mt-6 text-muted-foreground"><span className="num">{data.totals.complete}</span> of <span className="num">{data.totals.collections}</span> collections complete. <span className="num">{data.totals.accepted}</span> of <span className="num">{data.totals.required}</span> documents accepted ({data.totals.percent}%).</p>
          {data.rows.length === 0 ? <p className="panel mt-6 p-6 text-sm text-muted-foreground">No collections for this period.</p> : (
            <div className="panel mt-6 overflow-x-auto" tabIndex={0} role="region" aria-label="Report table, scrolls sideways on small screens">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="font-mono text-[0.74rem] text-muted-foreground"><tr>{['Client', 'Due', 'Accepted', 'Still needed'].map((h) => <th key={h} scope="col" className="px-5 py-3 font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.cycleId} className="border-t border-border">
                      <td className="px-5 py-3"><Link to={`/app/closechase/cycles/${r.cycleId}`} className="link">{r.client}</Link></td>
                      <td className="px-5 py-3">{new Date(r.dueAt).toLocaleDateString()}</td>
                      <td className="num px-5 py-3">{r.accepted} / {r.required}</td>
                      <td className="px-5 py-3">{r.complete ? 'Complete' : r.outstanding.join(', ') || 'Waiting for review'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Shell>
  );
}
