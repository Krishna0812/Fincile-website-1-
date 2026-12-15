import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, ApiError, formatCents } from '@/lib/webApi';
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
type Billing = {
  entitlements: Record<Product, string>;
  subscriptions: { product: Product; plan: string; status: string; cancel_at_period_end: number; grace_until: string | null; updated_at: string; has_customer: number }[];
  payments: { id: string; product: string; kind: string; status: string; amount_cents: number; currency: string; created_at: string }[];
  features: { closechase: boolean };
};

export function BillingPage() {
  useSeoMeta({ title: 'Billing | Fincile', description: 'Plans and payments.', path: '/app/billing', noindex: true });
  const { me, error: meError } = useMe();
  const [data, setData] = useState<Billing | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api<Billing>('/api/billing'));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'We could not load billing. Try again.');
    }
  }, []);
  useEffect(() => { if (me) load(); }, [me, load]);

  const act = async (key: string, product: Product, action: string, plan?: string, message = '') => {
    setBusy(key);
    setError('');
    setNotice('');
    try {
      const r = await api<{ link?: string }>('/api/billing/manage', { method: 'POST', body: JSON.stringify({ product, action, plan }) });
      if (r.link) return window.location.assign(r.link);
      setNotice(message);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Billing is unavailable right now.');
    } finally {
      setBusy('');
    }
  };

  const checkout = async (product: Product, plan: string) => {
    setBusy(`buy-${product}`);
    setError('');
    try {
      const { checkoutUrl } = await api<{ checkoutUrl: string }>('/api/billing/checkout', { method: 'POST', body: JSON.stringify({ product, plan }) });
      window.location.assign(checkoutUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout is unavailable right now.');
      setBusy('');
    }
  };

  const legacyTieout = data?.subscriptions.some((s) => s.product === 'closechase' && s.status !== 'cancelled');
  const products: Product[] = legacyTieout ? ['payments', 'closechase'] : ['payments'];
  return (
    <AppShell user={me?.user ?? null} closechase={me?.features.closechase}>
      <h1 className="display text-[2.5rem] font-semibold tracking-[-0.035em]">Account</h1>
      <div className="mt-4"><Tabs closechase={!!me?.features.closechase} /></div>
      {(meError || error) && <div className="mb-6"><ErrorNote>{meError || error}</ErrorNote></div>}
      {notice && <p role="status" className="mb-6 text-sm text-primary">{notice}</p>}

      {data && (
        <>
          <div className="grid gap-6 md:grid-cols-2">
            {products.map((product) => {
              const sub = data.subscriptions.find((s) => s.product === product);
              const current = product === 'closechase' ? (sub?.plan ?? 'free') : data.entitlements[product];
              const paid = PRODUCT_PLANS[product].plans.filter((p) => p.monthly > 0);
              const live = sub && sub.status !== 'cancelled' && current !== 'free';
              return (
                <section key={product} className="panel grid content-start gap-4 p-6" aria-labelledby={`${product}-h`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 id={`${product}-h`} className="text-lg font-semibold">{PRODUCT_PLANS[product].name}</h2>
                    <span className="chip capitalize">{PRODUCT_PLANS[product].plans.find((p) => p.id === current)?.name ?? current}</span>
                  </div>
                  {product === 'payments' && <p className="text-sm text-muted-foreground">One plan covers the payout audit and Tieout.</p>}
                  {sub?.status === 'past_due' && sub.grace_until && (
                    <p role="alert" className="text-sm text-destructive">Your last payment failed. Update your card before {new Date(sub.grace_until).toLocaleDateString()} to keep this plan.</p>
                  )}
                  {live && sub.cancel_at_period_end ? <p className="text-sm text-muted-foreground">Cancels at the end of this billing period. You keep paid features until then.</p> : null}
                  {live ? (
                    <div className="grid gap-3">
                      <form className="flex flex-wrap items-end gap-2" onSubmit={(e: FormEvent<HTMLFormElement>) => {
                        e.preventDefault();
                        const plan = String(new FormData(e.currentTarget).get('plan'));
                        if (window.confirm(`Change ${PRODUCT_PLANS[product].name} to ${plan}? The price difference is charged or credited now.`)) act(`change-${product}`, product, 'change', plan, 'Plan change sent. It shows here once the payment provider confirms it.');
                      }}>
                        <div className="grid flex-1 gap-2">
                          <label htmlFor={`plan-${product}`} className="text-sm font-medium">Change plan</label>
                          <select id={`plan-${product}`} name="plan" className="field-input" defaultValue={paid.find((p) => p.id !== current)?.id}>
                            {paid.filter((p) => p.id !== current).map((p) => <option key={p.id} value={p.id}>{p.name}, {money(p.monthly)}/month</option>)}
                          </select>
                        </div>
                        <button type="submit" className="btn btn-ghost" disabled={!!busy}>Change</button>
                      </form>
                      <div className="flex flex-wrap gap-2">
                        {sub.has_customer ? <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => act(`portal-${product}`, product, 'portal')}>Update card and invoices</button> : null}
                        {sub.cancel_at_period_end ? (
                          <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => act(`resume-${product}`, product, 'resume', undefined, 'Your plan will renew as normal.')}>Keep my plan</button>
                        ) : (
                          <button type="button" className="btn btn-ghost text-destructive" disabled={!!busy}
                            onClick={() => window.confirm('Cancel at the end of this billing period? You keep paid features until then.') && act(`cancel-${product}`, product, 'cancel', undefined, 'Cancellation scheduled for the end of this billing period.')}>
                            Cancel plan
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <form className="flex flex-wrap items-end gap-2" onSubmit={(e: FormEvent<HTMLFormElement>) => { e.preventDefault(); checkout(product, String(new FormData(e.currentTarget).get('plan'))); }}>
                      <div className="grid flex-1 gap-2">
                        <label htmlFor={`buy-${product}`} className="text-sm font-medium">Choose a plan</label>
                        <select id={`buy-${product}`} name="plan" className="field-input">
                          {paid.map((p) => <option key={p.id} value={p.id}>{p.name}, {money(p.monthly)}/month</option>)}
                        </select>
                      </div>
                      <button type="submit" className="btn btn-primary" disabled={!!busy} aria-busy={busy === `buy-${product}`}>Continue to checkout</button>
                    </form>
                  )}
                </section>
              );
            })}
          </div>

          <section className="mt-8" aria-labelledby="pay-h">
            <h2 id="pay-h" className="mb-4 text-lg font-semibold">Payment history</h2>
            {data.payments.length === 0 ? <p className="panel p-6 text-sm text-muted-foreground">No payments yet.</p> : (
              <div className="panel overflow-x-auto" tabIndex={0} role="region" aria-label="Payment history, scrolls sideways on small screens">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="font-mono text-[0.74rem] text-muted-foreground"><tr>{['Date', 'For', 'Type', 'Status', 'Amount'].map((h) => <th key={h} scope="col" className="px-5 py-3 font-medium">{h}</th>)}</tr></thead>
                  <tbody>
                    {data.payments.map((p) => (
                      <tr key={p.id} className="border-t border-border">
                        <td className="px-5 py-3">{new Date(p.created_at).toLocaleDateString()}</td>
                        <td className="px-5 py-3">{p.product === 'closechase' ? 'Older Tieout plan' : 'Plan'}</td>
                        <td className="px-5 py-3 capitalize">{p.kind}</td>
                        <td className="px-5 py-3">{p.status}</td>
                        <td className="num px-5 py-3">{p.currency === 'USD' ? formatCents(p.kind === 'refund' ? -p.amount_cents : p.amount_cents) : `${(p.amount_cents / 100).toFixed(2)} ${p.currency}`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-sm text-muted-foreground">Invoices and receipts come from our payment provider, Dodo Payments. Use "Update card and invoices" to download them.</p>
          </section>
        </>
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
