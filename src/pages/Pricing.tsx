import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { useSeoMeta } from '@/lib/seo';
import { useReveal } from '@/hooks/use-animations';
import { PLANS, TRIAL_LINE, money } from '@/lib/site';

const STEPS = [100, 250, 500, 1000, 2000, 4000, 8000];

export default function Pricing() {
  useSeoMeta({
    title: 'Pricing | Fincile Shopify Payout Reconciliation',
    description: 'One Fincile plan covers Shopify payout audits and Tieout document collection. From $29/month, free plan for 100 orders and 1 client, 14-day free trial on paid plans.',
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
            <h1 className="display max-w-[18ch] text-[2.6rem] font-semibold leading-[1.03] tracking-[-0.045em] md:text-[3.6rem]">
              One plan. Payout audit and Tieout together.
            </h1>
            <p className="mt-5 max-w-[56ch] text-lg text-muted-foreground">Every plan includes both tools. Pick a plan by your monthly orders or your number of clients. {TRIAL_LINE}</p>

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
                  className={`flex flex-col rounded-[20px] border p-7 transition-colors duration-300 ${on ? 'border-primary bg-accent' : 'border-border bg-card'}`}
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
                  <p className="mt-6 text-sm font-semibold">Payout audit</p>
                  <ul className="mt-2 grid gap-2.5 text-[0.94rem]">
                    <li className="flex gap-2.5"><Check size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />Up to {p.orders.toLocaleString('en-US')} orders per audit</li>
                    <li className="flex gap-2.5"><Check size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />{p.runs}</li>
                    <li className="flex gap-2.5"><Check size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />CSV export of every finding</li>
                  </ul>
                  <p className="mt-5 text-sm font-semibold">Tieout</p>
                  <ul className="mt-2 grid gap-2.5 text-[0.94rem]">
                    <li className="flex gap-2.5"><Check size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />{p.clients} active client{p.clients === 1 ? '' : 's'}</li>
                    {p.tieout.map((f) => <li key={f} className="flex gap-2.5"><Check size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />{f}</li>)}
                  </ul>
                  {p.monthly > 0 && <p className="mt-5 text-sm text-muted-foreground">14-day free trial</p>}
                  <Link
                    to={p.monthly ? `/app?upgrade=${p.id}` : '/signup'}
                    className={`btn mt-8 w-full ${on ? 'btn-primary' : 'btn-ghost'}`}
                  >
                    {p.monthly ? `Choose ${p.name}` : 'Start free'} <ArrowRight size={18} className="arrow" aria-hidden="true" />
                  </Link>
                </article>
              );
            })}
          </div>
        </section>

        <section className="border-t border-border py-14" aria-labelledby="faq-h">
          <div className="wrap max-w-[720px]">
            <h2 id="faq-h" className="text-xl font-semibold">What am I paying for?</h2>
            <p className="mt-2 text-muted-foreground">
              One monthly price for both tools. The payout audit checks your Shopify payouts against your orders. <Link to="/tieout" className="link">Tieout</Link> collects month-end documents from your clients. You get one bill, one checkout and one billing page.
            </p>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
