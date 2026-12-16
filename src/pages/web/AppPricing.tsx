import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useMe } from '@/lib/useMe';
import { useSeoMeta } from '@/lib/seo';
import { PLANS, money } from '@/lib/site';
import { AppShell } from './AppShell';

// In-app pricing. Read-only: the plan is changed on the Billing page, which checks the price on the server.
const FAQ = [
  ['Is there a free trial?', 'Paid plans start with a 14-day free trial. The Free plan has no time limit.'],
  ['Can I cancel?', 'Yes, any time on the Billing page. You keep paid features until the end of the period you paid for.'],
  ['What currency are prices in?', 'US dollars, per month.'],
  ['Where are my invoices?', 'On the Billing page, where you can download each one.'],
] as const;

export function AppPricing() {
  useSeoMeta({ title: 'Plans | Fincile', description: 'Compare Fincile plans.', path: '/app/pricing', noindex: true });
  const { me, error } = useMe();
  const current = me?.user.billing?.plan ?? me?.user.plan;
  const canManage = me?.user.billing?.canManage ?? false;

  return (
    <AppShell user={me?.user ?? null} closechase={!!me?.features.closechase} product="pricing">
      <h1 className="text-3xl font-semibold tracking-tight">Plans</h1>
      <p className="mt-2 max-w-[60ch] text-muted-foreground">One plan covers the payout audit and Tieout. Paid plans start with a 14-day free trial.</p>
      {error && <p role="alert" className="mt-6 text-sm text-destructive">{error}</p>}

      <div className="panel mt-8 overflow-x-auto" tabIndex={0} role="region" aria-label="Plan comparison, scrolls sideways on small screens">
        <table className="w-full min-w-[720px] text-left text-sm">
          <caption className="sr-only">What each plan includes</caption>
          <thead>
            <tr>
              <td className="px-5 py-4" />
              {PLANS.map((p) => (
                <th key={p.id} scope="col" className="px-5 py-4 align-top font-semibold">
                  {p.name}{p.id === current && <span className="chip ml-2">Your plan</span>}
                  <span className="mt-1 block text-2xl"><span>{money(p.monthly)}</span><span className="text-sm font-normal text-muted-foreground">/month</span></span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {([
              ['Orders per audit', (p: (typeof PLANS)[number]) => p.orders.toLocaleString('en-US')],
              ['Payout audits', (p: (typeof PLANS)[number]) => p.runs],
              ['Tieout clients', (p: (typeof PLANS)[number]) => String(p.clients)],
            ] as const).map(([label, val]) => (
              <tr key={label} className="border-t border-border">
                <th scope="row" className="px-5 py-3.5 font-medium">{label}</th>
                {PLANS.map((p) => <td key={p.id} className="num px-5 py-3.5">{val(p)}</td>)}
              </tr>
            ))}
            <tr className="border-t border-border">
              <th scope="row" className="px-5 py-3.5 align-top font-medium">Tieout features</th>
              {PLANS.map((p) => (
                <td key={p.id} className="px-5 py-3.5 align-top">
                  <ul className="grid gap-1.5">{p.tieout.map((t) => <li key={t} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" /><span>{t}</span></li>)}</ul>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <p className="mt-6">
        {canManage || !me
          ? <Link to="/app/billing" className="btn btn-primary">Change plan on the Billing page</Link>
          : <span className="text-sm text-muted-foreground">Ask your account owner to change the plan.</span>}
      </p>

      <section className="mt-12" aria-labelledby="faq-h">
        <h2 id="faq-h" className="mb-4 text-lg font-semibold">Questions</h2>
        <dl className="grid gap-5 md:grid-cols-2">
          {FAQ.map(([q, a]) => <div key={q}><dt className="font-medium">{q}</dt><dd className="mt-1 text-sm text-muted-foreground">{a}</dd></div>)}
        </dl>
      </section>
    </AppShell>
  );
}
