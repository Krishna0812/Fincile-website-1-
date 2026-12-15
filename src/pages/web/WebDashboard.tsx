import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, FileUp, Loader2 } from 'lucide-react';
import { api, ApiError, formatCents, type Me, type WebUser } from '@/lib/webApi';
import { useSeoMeta } from '@/lib/seo';
import { PLANS, money } from '@/lib/site';
import { AppShell, ErrorNote } from './AppShell';

type RunRow = { id: string; created_at: string; gateway: string; total_transactions: number; total_issues: number; total_loss_cents: number; health_score: number };
type Paid = 'starter' | 'growth' | 'scale';
const isPaid = (p: string | null): p is Paid => p === 'starter' || p === 'growth' || p === 'scale';

// Must match MAX_PAYOUT_FILES in functions/lib/payout-files.ts.
const MAX_PAYMENT_FILES = 5;

function FilePick({ id, label, help, multiple = false }: { id: string; label: string; help: string; multiple?: boolean }) {
  const [name, setName] = useState('');
  const pick = (files: FileList | null) => {
    const list = Array.from(files ?? []);
    setName(list.length > 1 ? `${list.length} files: ${list.map((f) => f.name).join(', ')}` : list[0]?.name ?? '');
  };
  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium" id={`${id}-l`}>{label}</span>
      <label
        htmlFor={id}
        className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-input px-4 py-4 text-sm transition-colors duration-200 hover:border-primary focus-within:border-primary focus-within:ring-[3px] focus-within:ring-ring/20"
      >
        <FileUp size={20} className="shrink-0 text-primary" aria-hidden="true" />
        <span className={name ? 'truncate' : 'text-muted-foreground'}>{name || (multiple ? 'Choose one or more CSV files' : 'Choose a CSV file')}</span>
        <input id={id} name={id} type="file" accept=".csv,text/csv" multiple={multiple} required className="sr-only" aria-labelledby={`${id}-l`} aria-describedby={`${id}-h`} onChange={(e) => pick(e.target.files)} />
      </label>
      <p id={`${id}-h`} className="text-sm text-muted-foreground">{help}</p>
    </div>
  );
}

export function WebDashboard() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  useSeoMeta({ title: 'Audits | Fincile', description: 'Your Fincile reconciliation dashboard.', path: '/app', noindex: true });

  const [user, setUser] = useState<WebUser | null>(null);
  const [closechase, setClosechase] = useState(false);
  const [runs, setRuns] = useState<RunRow[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState<Paid | null>(null);
  const upgrade = params.get('upgrade');
  const wanted = isPaid(upgrade) ? upgrade : null;

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const me = await api<Me>('/api/auth/me');
      setUser(me.user);
      setClosechase(!!me.features?.closechase);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        const next = `/app${window.location.search}`;
        // Coming from a "Choose plan" button: new visitors need an account first, so open Sign up (it links to Log in).
        const page = wanted ? 'signup' : 'login';
        return navigate(`/${page}?next=${encodeURIComponent(next)}`, { replace: true });
      }
      return setLoadError('We could not load your account. Check your connection and try again.');
    }
    try {
      setRuns((await api<{ runs: RunRow[] }>('/api/runs')).runs);
    } catch {
      setLoadError('We could not load your past audits. Try again.');
      setRuns([]);
    }
  }, [navigate, wanted]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const orders = form.get('orders') as File | null;
    const payments = (form.getAll('payments') as File[]).filter((f) => f.size > 0);
    if (!orders?.size || payments.length === 0) return setError('Choose your orders CSV and at least one payment CSV.');
    if (payments.length > MAX_PAYMENT_FILES) return setError(`Choose up to ${MAX_PAYMENT_FILES} payment files.`);
    setBusy(true);
    setError('');
    try {
      const result = await api<{ id: string }>('/api/runs', {
        method: 'POST',
        body: JSON.stringify({
          shopifyCsv: await orders.text(),
          gatewayCsvs: await Promise.all(payments.map(async (f) => ({ csv: await f.text(), name: f.name }))),
          merchantName: form.get('merchantName') || '',
        }),
      });
      navigate(`/app/runs/${result.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const checkout = async (plan: Paid) => {
    setPaying(plan);
    setError('');
    try {
      const { checkoutUrl } = await api<{ checkoutUrl: string }>('/api/billing/checkout', { method: 'POST', body: JSON.stringify({ plan }) });
      window.location.assign(checkoutUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout is unavailable right now.');
      setPaying(null);
    }
  };

  const current = PLANS.find((p) => p.id === user?.plan);
  const returned = params.get('billing') === 'return';

  return (
    <AppShell user={user} closechase={closechase} product="payments">
      <h1 className="display text-[2.5rem] font-semibold tracking-[-0.035em]">Audits</h1>
      {loadError && <div className="mt-6 flex flex-wrap items-center gap-3"><ErrorNote>{loadError}</ErrorNote><button type="button" className="btn btn-ghost btn-sm" onClick={load}>Retry</button></div>}
      {returned && <p role="status" className="mt-6 rounded-lg bg-accent px-3.5 py-3 text-sm text-accent-foreground">Thanks. Your plan updates here as soon as Dodo Payments confirms it, usually within a minute.</p>}

      {wanted && user?.plan === 'free' && (
        <div className="panel mt-6 flex flex-wrap items-center justify-between gap-4 border-primary bg-accent p-6">
          <p>
            Continue to checkout for <b className="font-semibold">{PLANS.find((p) => p.id === wanted)!.name}</b> at{' '}
            <span className="num">{money(PLANS.find((p) => p.id === wanted)!.monthly)}</span>/month. 14-day free trial.
          </p>
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setParams({})}>Not now</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => checkout(wanted)} disabled={!!paying} aria-busy={!!paying}>
              {paying ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null}Continue to checkout
            </button>
          </div>
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <form onSubmit={run} className="panel grid gap-5 p-6 md:p-8" aria-labelledby="new-h">
          <h2 id="new-h" className="text-lg font-semibold">New audit</h2>
          <div className="grid gap-2">
            <label htmlFor="merchantName" className="text-sm font-medium">Store name <span className="font-normal text-muted-foreground">(optional)</span></label>
            <input id="merchantName" name="merchantName" className="field-input" maxLength={120} />
          </div>
          <FilePick id="orders" label="Shopify orders CSV" help="Shopify admin: Orders, Export, all orders for the period." />
          <FilePick id="payments" label="Payment CSVs" multiple help="One export per gateway for the same period, up to 5: Shopify Payments, PayPal, Stripe, Klarna and more. Select them together." />
          {error && <ErrorNote>{error}</ErrorNote>}
          <button type="submit" className="btn btn-primary" disabled={busy || !user} aria-busy={busy}>
            {busy ? <><Loader2 size={18} className="animate-spin" aria-hidden="true" />Reconciling</> : <>Run audit <ArrowRight size={18} className="arrow" aria-hidden="true" /></>}
          </button>
        </form>

        <section className="panel p-6 md:p-8" aria-labelledby="plan-h">
          <h2 id="plan-h" className="text-lg font-semibold">Plan</h2>
          {!user ? (
            <div className="mt-4 grid gap-2"><span className="skeleton h-5 w-40" /><span className="skeleton h-5 w-56" /></div>
          ) : (
            <>
              <p className="mt-2 text-muted-foreground">
                {current?.name}: up to {current?.orders.toLocaleString('en-US')} orders per file, {current?.runs.toLowerCase()}.
              </p>
              {user.plan !== 'free' && (
                <p className="mt-4 text-sm text-muted-foreground">To change or cancel your plan, email <a href="mailto:support@getfincile.com" className="link">support@getfincile.com</a>.</p>
              )}
              <div className="mt-5 grid gap-2">
                {user.plan === 'free' && PLANS.filter((p) => p.monthly > 0).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="btn btn-ghost justify-between"
                    onClick={() => checkout(p.id as Paid)}
                    disabled={!!paying}
                    aria-busy={paying === p.id}
                  >
                    <span>Upgrade to {p.name}</span>
                    <span className="num text-muted-foreground">{paying === p.id ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : `${money(p.monthly)}/mo`}</span>
                  </button>
                ))}
              </div>
              <p className="mt-4 text-sm text-muted-foreground"><Link to="/pricing" className="link">Compare plans</Link></p>
            </>
          )}
        </section>
      </div>

      <section className="mt-10" aria-labelledby="past-h">
        <h2 id="past-h" className="mb-4 text-lg font-semibold">Past audits</h2>
        {runs === null ? (
          <div className="panel grid gap-3 p-6">{[0, 1, 2].map((i) => <span key={i} className="skeleton h-6 w-full" />)}</div>
        ) : runs.length === 0 ? (
          <div className="panel grid place-items-center gap-2 px-6 py-14 text-center">
            <FileUp size={28} className="text-muted-foreground" aria-hidden="true" />
            <p className="font-medium">No audits yet</p>
            <p className="max-w-[44ch] text-sm text-muted-foreground">Upload your Shopify orders and a payout export above. Results appear here.</p>
          </div>
        ) : (
          <div className="panel overflow-x-auto" tabIndex={0} role="region" aria-label="Table, scrolls sideways on small screens">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="font-mono text-[0.74rem] text-muted-foreground">
                <tr>{['Date', 'Gateway', 'Transactions', 'Issues', 'Impact', 'Health'].map((h) => <th key={h} scope="col" className="px-5 py-3 font-medium">{h}</th>)}</tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-t border-border transition-colors hover:bg-secondary">
                    <td className="px-5 py-3.5"><Link to={`/app/runs/${r.id}`} className="link">{new Date(r.created_at).toLocaleString()}</Link></td>
                    <td className="px-5 py-3.5 capitalize">{r.gateway}</td>
                    <td className="num px-5 py-3.5">{r.total_transactions}</td>
                    <td className="num px-5 py-3.5">{r.total_issues}</td>
                    <td className={`num px-5 py-3.5 ${r.total_loss_cents ? 'text-destructive' : ''}`}>{formatCents(r.total_loss_cents)}</td>
                    <td className="num px-5 py-3.5">{r.health_score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
