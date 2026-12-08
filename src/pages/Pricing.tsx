import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { useSeoMeta } from '@/lib/seo';
import { useReveal } from '@/hooks/use-animations';
import { ACCOUNTING_EXPORT, COMPETITORS, PLANS, TRIAL_LINE, money } from '@/lib/site';

const STEPS = [100, 250, 500, 1000, 2000, 4000, 8000];

export default function Pricing() {
  useSeoMeta({
    title: 'Pricing | Fincile Shopify Payout Reconciliation',
    description: 'Fincile plans from $28/month, 20% below the cheapest comparable tool at every order volume. Free audit up to 100 orders, 14-day free trial on paid plans.',
    path: '/pricing',
  });
  useReveal();
  const [step, setStep] = useState(2);
  const orders = STEPS[step];
  const fit = useMemo(() => PLANS.find((p) => p.orders >= orders) ?? PLANS[PLANS.length - 1], [orders]);

  return (
    <div className="min-h-screen">
      <Navbar />
      <main id="main">
        <section className="pb-16 pt-14 md:pt-20">
          <div className="wrap">
            <h1 className="max-w-[18ch] text-[2.6rem] font-semibold leading-[1.03] tracking-[-0.045em] md:text-[3.6rem]">
              Pricing that costs 20% less than the cheapest alternative.
            </h1>
            <p className="mt-5 max-w-[56ch] text-lg text-muted-foreground">Start with a free audit. Pay only when you need more orders or more audits. {TRIAL_LINE}</p>

            <div className="panel mt-10 grid gap-6 p-6 md:grid-cols-[1fr_auto] md:items-center md:p-8">
              <div>
                <label htmlFor="orders" className="text-sm font-medium">How many orders a month?</label>
                <input
                  id="orders"
                  type="range"
                  min={0}
                  max={STEPS.length - 1}
                  step={1}
                  value={step}
                  onChange={(e) => setStep(Number(e.target.value))}
                  aria-valuetext={`${orders.toLocaleString('en-US')} orders`}
                  className="mt-4 h-11 w-full cursor-pointer accent-[hsl(var(--primary))]"
                />
              </div>
              <p className="text-muted-foreground md:text-right" aria-live="polite">
                <span className="num block text-3xl font-medium text-foreground">{orders.toLocaleString('en-US')}</span>
                orders fit <b className="font-semibold text-foreground">{fit.name}</b>
              </p>
            </div>
          </div>
        </section>

        <section aria-label="Plans" className="pb-24">
          <div className="wrap grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PLANS.map((p) => {
              const on = p.id === fit.id;
              return (
                <article
                  key={p.id}
                  className={`flex flex-col rounded-[14px] border p-7 transition-colors duration-300 ${on ? 'border-primary bg-accent' : 'border-border bg-card'}`}
                  aria-current={on ? 'true' : undefined}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold">{p.name}</h2>
                    {on && <span className="chip chip-accent">Fits you</span>}
                  </div>
                  <p className="mt-2 min-h-[3em] text-sm text-muted-foreground">{p.pitch}</p>
                  <p className="mt-6">
                    <span className="num text-[2.4rem] font-medium tracking-[-0.03em]">{money(p.monthly)}</span>
                    <span className="text-muted-foreground">{p.monthly ? ' /month' : ''}</span>
                  </p>
                  <ul className="mt-6 grid gap-2.5 text-[0.94rem]">
                    <li className="flex gap-2.5"><Check size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />Up to {p.orders.toLocaleString('en-US')} orders per audit</li>
                    <li className="flex gap-2.5"><Check size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />{p.runs}</li>
                    <li className="flex gap-2.5"><Check size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />CSV export of every finding</li>
                    {p.monthly > 0 && <li className="flex gap-2.5"><Check size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />14-day free trial</li>}
                  </ul>
                  <Link
                    to={p.monthly ? `/app?upgrade=${p.id}` : '/signup'}
                    className={`btn mt-8 w-full ${on ? 'btn-primary' : 'btn-ghost'}`}
                  >
                    {p.monthly ? `Choose ${p.name}` : 'Start free audit'} <ArrowRight size={18} className="arrow" aria-hidden="true" />
                  </Link>
                </article>
              );
            })}
          </div>
        </section>

        <section className="pb-24" aria-labelledby="addon-h">
          <div className="wrap">
            <div className="panel grid gap-6 p-7 md:grid-cols-[1fr_auto] md:items-center md:p-8">
              <div>
                <p className="chip">Add-on, works with any plan</p>
                <h2 id="addon-h" className="mt-3 text-xl font-semibold">{ACCOUNTING_EXPORT.name}</h2>
                <p className="mt-2 max-w-[60ch] text-muted-foreground">
                  Turn each audit into balanced payout journals: gross sales, refunds, fees and chargebacks per payout day. Import the file into QuickBooks Online or Xero. You pick the account names or codes.
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  20% below {ACCOUNTING_EXPORT.competitor.name} at {ACCOUNTING_EXPORT.competitor.orders} orders (${ACCOUNTING_EXPORT.competitor.monthly}/month billed yearly, ${ACCOUNTING_EXPORT.competitor.monthlyBilledMonthly} billed monthly; checked {ACCOUNTING_EXPORT.competitor.checked}). Ours has no order cap beyond your plan.
                </p>
              </div>
              <div className="md:text-right">
                <p><span className="num text-[2.2rem] font-medium tracking-[-0.03em]">{money(ACCOUNTING_EXPORT.monthly)}</span><span className="text-muted-foreground"> /month</span></p>
                <Link to="/app" className="btn btn-ghost mt-4">Add to my account <ArrowRight size={18} className="arrow" aria-hidden="true" /></Link>
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-border py-24" aria-labelledby="compare-h">
          <div className="wrap">
            <div className="max-w-[720px]" data-reveal>
              <h2 id="compare-h" className="text-[2rem] font-semibold leading-[1.06] md:text-[2.6rem]">How we set these prices.</h2>
              <p className="mt-4 text-muted-foreground">
                Each paid plan is exactly 20% below the cheapest of these tools at the same monthly order volume. List prices, monthly billing, US dollars, checked on {COMPETITORS.checked}. They post your books to Xero or QuickBooks; Fincile audits payouts for errors, so the match is close, not identical.
              </p>
            </div>
            <div className="mt-10 overflow-x-auto" data-reveal tabIndex={0} role="region" aria-label="Price comparison table">
              <table className="w-full min-w-[640px] text-left text-[0.95rem]">
                <caption className="sr-only">Monthly prices by order volume</caption>
                <thead className="font-mono text-[0.76rem] text-muted-foreground">
                  <tr className="border-b border-border">
                    <th scope="col" className="py-3 pr-4 font-medium">Orders a month</th>
                    <th scope="col" className="py-3 pr-4 text-right font-medium">A2X</th>
                    <th scope="col" className="py-3 pr-4 text-right font-medium">Synder</th>
                    <th scope="col" className="py-3 pr-4 text-right font-medium">Link My Books</th>
                    <th scope="col" className="py-3 text-right font-medium text-foreground">Fincile</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPETITORS.rows.map((r) => {
                    const plan = PLANS.find((p) => p.id === r.plan)!;
                    return (
                      <tr key={r.plan} className="border-b border-border">
                        <th scope="row" className="num py-4 pr-4 font-normal">{r.orders.toLocaleString('en-US')}</th>
                        <td className="num py-4 pr-4 text-right text-muted-foreground">${r.a2x}</td>
                        <td className="num py-4 pr-4 text-right text-muted-foreground">${r.synder}</td>
                        <td className="num py-4 pr-4 text-right text-muted-foreground">${r.linkMyBooks}</td>
                        <td className="num py-4 text-right font-medium text-accent-foreground">{money(plan.monthly)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
