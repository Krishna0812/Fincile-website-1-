import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ClipboardCheck, FileUp } from 'lucide-react';
import { api, formatCents, type BillingSummary } from '@/lib/webApi';
import { STATE_LABEL, planName, statusLine } from '@/lib/billing';
import { useMe } from '@/lib/useMe';
import { useSeoMeta } from '@/lib/seo';
import { AppShell, ErrorNote } from './AppShell';

// Signed-in home: where the plan stands, the latest audits and the Tieout totals, with a link to each tool.
type RunRow = { id: string; created_at: string; gateway: string; total_issues: number; total_loss_cents: number; health_score: number };
type CcStats = { clients: number; activeCycles: number; missing: number; overdue: number; completionRate: number };

export function Overview() {
  useSeoMeta({ title: 'Dashboard | Fincile', description: 'Your plan, latest audits and Tieout at a glance.', path: '/app/dashboard', noindex: true });
  const { me, error } = useMe();
  const [runs, setRuns] = useState<RunRow[] | null>(null);
  const [cc, setCc] = useState<CcStats | null>(null);
  const [partial, setPartial] = useState('');
  const closechase = !!me?.features.closechase;

  useEffect(() => {
    if (!me) return;
    api<{ runs: RunRow[] }>('/api/runs').then((r) => setRuns(r.runs)).catch(() => { setRuns([]); setPartial('We could not load your audits.'); });
    if (closechase) api<{ stats: CcStats }>('/api/closechase/dashboard').then((d) => setCc(d.stats)).catch(() => setPartial('We could not load Tieout.'));
  }, [me, closechase]);

  const b: (BillingSummary & { canManage: boolean }) | undefined = me?.user.billing;
  const name = me?.user.name?.split(' ')[0];
  const latest = runs?.slice(0, 5) ?? [];

  return (
    <AppShell user={me?.user ?? null} closechase={closechase} product="dashboard">
      <h1 className="text-3xl font-semibold tracking-tight">{name ? `Welcome back, ${name}` : 'Dashboard'}</h1>
      {error && <div className="mt-6"><ErrorNote>{error}</ErrorNote></div>}
      {partial && <div className="mt-6"><ErrorNote>{partial} Refresh to try again.</ErrorNote></div>}

      <section className="panel mt-8 grid gap-3 p-6" aria-labelledby="plan-h">
        {!me || !b ? <div aria-busy="true"><span className="skeleton block h-6 w-48" /><span className="skeleton mt-3 block h-5 w-72" /></div> : (
          <>
            <h2 id="plan-h" className="flex flex-wrap items-center gap-2 text-lg font-semibold">Your plan: {planName(b.plan)} <span className="chip">{STATE_LABEL[b.state]}</span></h2>
            <p className="text-sm text-muted-foreground">{statusLine(b)}</p>
            <div className="flex flex-wrap gap-2">
              <Link to="/app/pricing" className="btn btn-ghost">Compare plans</Link>
              {b.canManage && <Link to="/app/billing" className="btn btn-ghost">Billing and invoices</Link>}
            </div>
          </>
        )}
      </section>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <section className="panel grid content-start gap-3 p-6" aria-labelledby="audit-h">
          <h2 id="audit-h" className="flex items-center gap-2 text-lg font-semibold"><FileUp size={18} aria-hidden="true" />Payout audit</h2>
          {runs === null ? <span className="skeleton block h-5 w-56" /> : runs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No audits yet. Export your Shopify orders and your payments as CSV, upload both, and see what does not match.</p>
          ) : (
            <ul className="grid gap-2 text-sm">
              {latest.map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 border-t border-border pt-2 first:border-0 first:pt-0">
                  <Link to={`/app/runs/${r.id}`} className="link">{new Date(r.created_at).toLocaleDateString()} <span className="capitalize">{r.gateway}</span></Link>
                  <span className="num text-muted-foreground">{r.total_issues} issues, <span className={r.total_loss_cents ? 'text-destructive' : ''}>{formatCents(r.total_loss_cents)}</span></span>
                </li>
              ))}
            </ul>
          )}
          <Link to="/app" className="btn btn-primary mt-2 justify-self-start">{runs?.length ? 'Run another audit' : 'Run your first audit'} <ArrowRight size={18} className="arrow" aria-hidden="true" /></Link>
        </section>

        {closechase && (
          <section className="panel grid content-start gap-3 p-6" aria-labelledby="cc-h">
            <h2 id="cc-h" className="flex items-center gap-2 text-lg font-semibold"><ClipboardCheck size={18} aria-hidden="true" />Tieout</h2>
            {cc === null ? <span className="skeleton block h-5 w-56" /> : cc.clients === 0 ? (
              <p className="text-sm text-muted-foreground">No clients yet. Add one and send a secure upload link to collect their documents.</p>
            ) : (
              <dl className="grid grid-cols-2 gap-3 text-sm">
                {([['Clients', cc.clients], ['Open collections', cc.activeCycles], ['Documents missing', cc.missing], ['Overdue', cc.overdue]] as const).map(([k, v]) => (
                  <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="num text-2xl font-semibold">{v}</dd></div>
                ))}
              </dl>
            )}
            <Link to="/app/closechase" className="btn btn-primary mt-2 justify-self-start">{cc?.clients ? 'Open Tieout' : 'Add your first client'} <ArrowRight size={18} className="arrow" aria-hidden="true" /></Link>
          </section>
        )}
      </div>
    </AppShell>
  );
}
