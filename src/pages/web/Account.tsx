import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { api, ApiError, formatCents, type BillingSummary } from '@/lib/webApi';
import { fmtDate, planName, STATE_LABEL, statusLine } from '@/lib/billing';
import { useMe } from '@/lib/useMe';
import { useSeoMeta } from '@/lib/seo';
import { CC_PLANS, PLANS, money } from '@/lib/site';
import { AppShell, ErrorNote } from './AppShell';

// Account pages: billing (owner/admin) and team (Scale plan seats). All state comes from the API.
// One plan (product "payments") covers the payout audit and Tieout. A Tieout-only subscription from before
// the single plan still shows, so its owner can manage or cancel it, but it can no longer be bought.

const PRODUCT_PLANS = {
  payments: { name: 'Your plan', plans: PLANS.map((p) => ({ id: p.id, name: p.name, monthly: p.monthly })) },
  closechase: { name: 'Older Tieout plan', plans: CC_PLANS.map((p) => ({ id: p.id, name: p.name, monthly: p.monthly })) },
} as const;
type Product = keyof typeof PRODUCT_PLANS;

function Tabs({ closechase }: { closechase: boolean }) {
  const { pathname } = useLocation();
  const cls = 'rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground aria-[current=page]:bg-secondary aria-[current=page]:text-foreground';
  return (
    <nav className="mb-8 flex gap-1" aria-label="Account sections">
      <Link to="/app/billing" className={cls} aria-current={pathname === '/app/billing' ? 'page' : undefined}>Billing</Link>
      {closechase && <Link to="/app/team" className={cls} aria-current={pathname === '/app/team' ? 'page' : undefined}>Team</Link>}
    </nav>
  );
}

// ---------- /app/billing ----------
type Sub = { product: Product; plan: string; status: string; cancel_at_period_end: number; grace_until: string | null; updated_at: string; has_customer: number };
type Payment = { id: string; product: string; kind: string; status: string; amount_cents: number; currency: string; created_at: string };
export type Billing = {
  summary: BillingSummary;
  entitlements: Record<Product, string>;
  subscriptions: Sub[];
  payments: Payment[];
  features: { closechase: boolean };
};

const amount = (p: Payment) => {
  const cents = p.kind === 'refund' ? -p.amount_cents : p.amount_cents;
  return p.currency === 'USD' ? formatCents(cents) : `${(cents / 100).toFixed(2)} ${p.currency}`;
};
const RANK: Record<string, number> = { free: 0, starter: 1, growth: 2, scale: 3 };
const RETURN_POLLS = 10;

function BillingSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading billing" className="grid gap-6">
      <div className="skeleton h-36 w-full rounded-xl" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-64 rounded-xl" />)}</div>
      <div className="skeleton h-32 w-full rounded-xl" />
    </div>
  );
}

export function BillingPage() {
  useSeoMeta({ title: 'Billing | Fincile', description: 'Plans and payments.', path: '/app/billing', noindex: true });
  const { me, error: meError } = useMe();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<Billing | null>(null);
  const [error, setError] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [confirming, setConfirming] = useState(params.get('billing') === 'return');

  const load = useCallback(async () => {
    setError('');
    try {
      const d = await api<Billing>('/api/billing');
      setData(d);
      return d;
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) setForbidden(true);
      else setError(e instanceof ApiError ? e.message : 'We could not load billing. Check your connection and try again.');
      return null;
    }
  }, []);

  useEffect(() => {
    if (!me) return;
    if (params.get('billing') !== 'return') { load(); return; }
    // Back from checkout: read the new subscription from Dodo now, then poll in case the webhook is still on its way.
    let stop = false;
    (async () => {
      const subId = params.get('subscription_id');
      if (subId) await api(`/api/billing/sync?subscription_id=${encodeURIComponent(subId)}`, { method: 'POST' }).catch(() => undefined);
      for (let i = 0; i < RETURN_POLLS && !stop; i++) {
        const d = await load();
        if (d && d.summary.state !== 'free' && d.summary.state !== 'cancelled') {
          setNotice(`You are on ${planName(d.summary.plan)}. ${statusLine(d.summary)}`);
          break;
        }
        if (i === RETURN_POLLS - 1) setNotice('Your payment is still being confirmed. Refresh this page in a minute. If it does not update, email support@getfincile.com.');
        else await new Promise((r) => setTimeout(r, 2000));
      }
      if (!stop) {
        setConfirming(false);
        setParams({}, { replace: true });
      }
    })();
    return () => { stop = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, load]);

  const act = async (key: string, product: Product, action: string, plan?: string, message = '') => {
    setBusy(key);
    setError('');
    setNotice('');
    try {
      const r = await api<{ url?: string }>('/api/billing/manage', { method: 'POST', body: JSON.stringify({ product, action, plan }) });
      if (r.url) return window.location.assign(r.url);
      setNotice(message);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Billing is unavailable right now.');
    } finally {
      setBusy('');
    }
  };

  const checkout = async (plan: string) => {
    setBusy(`buy-${plan}`);
    setError('');
    try {
      const { checkoutUrl } = await api<{ checkoutUrl: string }>('/api/billing/checkout', { method: 'POST', body: JSON.stringify({ plan }) });
      window.location.assign(checkoutUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout is unavailable right now.');
      setBusy('');
    }
  };

  const sub = data?.subscriptions.find((s) => s.product === 'payments');
  const summary = data?.summary;
  // A subscription Dodo can still change: running, in trial, or past due. A fully cancelled one cannot.
  const live = !!sub && sub.status !== 'cancelled' && !!summary && summary.state !== 'free' && summary.state !== 'cancelled';
  const legacy = data?.subscriptions.find((s) => s.product === 'closechase' && s.status !== 'cancelled');
  const current = summary?.plan ?? 'free';

  const choose = (plan: string) => {
    if (!live) return checkout(plan);
    if (plan === 'free') {
      if (window.confirm('Move to the Free plan? Your paid plan stops renewing, and you keep paid features until the end of this billing period.')) {
        act('cancel', 'payments', 'cancel', undefined, 'Done. Your plan stops at the end of this billing period.');
      }
      return;
    }
    const p = PLANS.find((x) => x.id === plan)!;
    const word = RANK[plan] > RANK[current] ? 'Upgrade' : 'Downgrade';
    const keep = summary?.state === 'cancelling' ? ' Your plan will keep renewing instead of ending.' : '';
    if (window.confirm(`${word} to ${p.name} at ${money(p.monthly)}/month? The price difference is charged or credited now.${keep}`)) {
      act(`change-${plan}`, 'payments', 'change', plan, `Plan change sent. It shows here as soon as Dodo Payments confirms it.`);
    }
  };

  return (
    <AppShell user={me?.user ?? null} closechase={me?.features.closechase}>
      <h1 className="display text-[2.5rem] font-semibold tracking-[-0.035em]">Account</h1>
      <div className="mt-4"><Tabs closechase={!!me?.features.closechase} /></div>
      {meError && <div className="mb-6"><ErrorNote>{meError}</ErrorNote></div>}
      {error && (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <ErrorNote>{error}</ErrorNote>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => load()}>Try again</button>
        </div>
      )}
      {confirming && <p role="status" className="mb-6 rounded-lg bg-accent px-3.5 py-3 text-sm text-accent-foreground">Confirming your payment with Dodo Payments…</p>}
      {notice && !confirming && <p role="status" className="mb-6 rounded-lg bg-accent px-3.5 py-3 text-sm text-accent-foreground">{notice}</p>}
      {forbidden && <p className="panel p-6 text-muted-foreground">Only the account owner or an admin can see and change billing. Ask them if you need a different plan.</p>}

      {!data && !error && !forbidden && !meError && <BillingSkeleton />}

      {data && summary && (
        <div className="grid gap-8">
          <section className="panel grid gap-4 p-6" aria-labelledby="plan-h">
            <div className="flex flex-wrap items-center gap-3">
              <h2 id="plan-h" className="text-lg font-semibold">Your plan: {planName(current)}</h2>
              <span className={`chip ${summary.state === 'past_due' ? 'border-destructive text-destructive' : ''}`}>{STATE_LABEL[summary.state]}</span>
            </div>
            <p className={summary.state === 'past_due' ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'} role={summary.state === 'past_due' ? 'alert' : undefined}>
              {statusLine(summary)} One plan covers the payout audit and Tieout.
            </p>
            {live && (
              <div className="flex flex-wrap gap-2">
                {sub!.has_customer ? (
                  <button type="button" className={`btn ${summary.state === 'past_due' ? 'btn-primary' : 'btn-ghost'}`} disabled={!!busy} aria-busy={busy === 'portal'} onClick={() => act('portal', 'payments', 'portal')}>
                    {summary.state === 'past_due' ? 'Update card' : 'Manage card'}
                  </button>
                ) : null}
                {sub!.cancel_at_period_end ? (
                  <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => act('resume', 'payments', 'resume', undefined, 'Your plan will renew as normal.')}>Keep my plan</button>
                ) : (
                  <button type="button" className="btn btn-ghost text-destructive" disabled={!!busy} onClick={() => choose('free')}>Cancel plan</button>
                )}
              </div>
            )}
          </section>

          <section aria-labelledby="plans-h">
            <h2 id="plans-h" className="mb-4 text-lg font-semibold">Compare plans</h2>
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {PLANS.map((p) => {
                const isCurrent = p.id === current;
                // While a cancelled plan runs out, a new checkout would double charge, so changes wait.
                const locked = !live && current !== 'free';
                const label = isCurrent ? 'Current plan' : !live ? (p.id === 'free' ? 'Free' : `Start 14-day trial`) : RANK[p.id] > RANK[current] ? 'Upgrade' : 'Downgrade';
                return (
                  <li key={p.id} className={`panel grid content-start gap-3 p-5 ${isCurrent ? 'border-primary' : ''}`} aria-current={isCurrent ? 'true' : undefined}>
                    <h3 className="font-semibold">{p.name}</h3>
                    <p><span className="text-2xl font-semibold">{money(p.monthly)}</span><span className="text-sm text-muted-foreground">/month</span></p>
                    <ul className="grid gap-1 text-sm text-muted-foreground">
                      <li>Up to {p.orders.toLocaleString('en-US')} orders per audit</li>
                      <li>{p.runs}</li>
                      <li>Tieout for {p.clients} {p.clients === 1 ? 'client' : 'clients'}</li>
                    </ul>
                    <button
                      type="button"
                      className={`btn ${!isCurrent && RANK[p.id] > RANK[current] ? 'btn-primary' : 'btn-ghost'} mt-2`}
                      disabled={isCurrent || !!busy || locked || (!live && p.id === 'free')}
                      aria-busy={busy === `buy-${p.id}` || busy === `change-${p.id}`}
                      aria-label={isCurrent ? `${p.name} is your current plan` : `${label}: ${p.name}`}
                      onClick={() => choose(p.id)}
                    >
                      {label}
                    </button>
                  </li>
                );
              })}
            </ul>
            {!live && current !== 'free' && summary.state === 'cancelling' && (
              <p className="mt-3 text-sm text-muted-foreground">You can pick a new plan after {fmtDate(summary.date)}, when this one ends.</p>
            )}
            <p className="mt-3 text-sm text-muted-foreground">Paid plans start with a 14-day free trial. Prices are in US dollars. Cancel any time.</p>
          </section>

          {legacy && (
            <section className="panel grid gap-3 p-6" aria-labelledby="legacy-h">
              <h2 id="legacy-h" className="text-lg font-semibold">Older Tieout plan: {CC_PLANS.find((p) => p.id === legacy.plan)?.name ?? legacy.plan}</h2>
              <p className="text-sm text-muted-foreground">You bought this before one plan covered both tools. It keeps working until you cancel it.</p>
              <div className="flex flex-wrap gap-2">
                {legacy.has_customer ? <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => act('portal-cc', 'closechase', 'portal')}>Manage card</button> : null}
                {legacy.cancel_at_period_end ? (
                  <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => act('resume-cc', 'closechase', 'resume', undefined, 'Your older Tieout plan will renew as normal.')}>Keep it</button>
                ) : (
                  <button type="button" className="btn btn-ghost text-destructive" disabled={!!busy}
                    onClick={() => window.confirm('Cancel the older Tieout plan at the end of its billing period?') && act('cancel-cc', 'closechase', 'cancel', undefined, 'Your older Tieout plan stops at the end of its billing period.')}>
                    Cancel it
                  </button>
                )}
              </div>
            </section>
          )}

          <section aria-labelledby="pay-h">
            <h2 id="pay-h" className="mb-4 text-lg font-semibold">Invoices</h2>
            {data.payments.length === 0 ? (
              <p className="panel p-6 text-sm text-muted-foreground">No invoices yet. Your first one appears here after your first payment.</p>
            ) : (
              <div className="panel overflow-x-auto" tabIndex={0} role="region" aria-label="Invoices, scrolls sideways on small screens">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="font-mono text-[0.74rem] text-muted-foreground"><tr>{['Date', 'Amount', 'Status', 'Invoice'].map((h) => <th key={h} scope="col" className="px-5 py-3 font-medium">{h}</th>)}</tr></thead>
                  <tbody>
                    {data.payments.map((p) => (
                      <tr key={p.id} className="border-t border-border">
                        <td className="px-5 py-3">{fmtDate(p.created_at)}</td>
                        <td className="num px-5 py-3">{amount(p)}</td>
                        <td className="px-5 py-3">{p.kind === 'refund' ? `Refund ${p.status}` : p.status === 'succeeded' ? 'Paid' : 'Failed'}</td>
                        <td className="px-5 py-3">
                          {p.kind === 'payment' && p.status === 'succeeded'
                            ? <a className="font-medium text-primary underline underline-offset-2" href={`/api/billing/invoice?id=${encodeURIComponent(p.id)}`} download>Download PDF<span className="sr-only"> for {fmtDate(p.created_at)}</span></a>
                            : <span className="text-muted-foreground">None</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}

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
      <div className="mt-4"><Tabs closechase={!!me?.features.closechase} /></div>
      {me && !me.features.closechase && <p className="text-muted-foreground">Teams are not available yet.</p>}
      {(meError || error) && <div className="mb-6"><ErrorNote>{meError || error}</ErrorNote></div>}
      {notice && <p role="status" className="mb-6 break-all text-sm text-primary">{notice}</p>}

      {data && (
        <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
          <section className="panel p-6" aria-labelledby="mem-h">
            <h2 id="mem-h" className="text-lg font-semibold">Members</h2>
            <p className="mt-1 text-sm text-muted-foreground">{data.seats > 1 ? `${data.members.length + data.invites.length} of ${data.seats} seats used, including pending invites.` : 'Team members are on the Scale plan.'}</p>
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
                <select id="i-role" name="role" className="field-input" defaultValue="member"><option value="member">Member: works on clients</option><option value="admin">Admin: also manages the team</option></select>
              </div>
              <button type="submit" className="btn btn-primary justify-self-start" disabled={!!busy} aria-busy={busy === 'invite'}>Send invite</button>
            </form>
          )}
        </div>
      )}
    </AppShell>
  );
}
