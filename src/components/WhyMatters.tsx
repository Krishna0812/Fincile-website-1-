import { ArrowLeftRight } from 'lucide-react';
import { siPaypal, siShopify, siStripe } from 'simple-icons';
import { GatewayLogo } from './Hero';

const sources = [
  { icon: siShopify, title: 'Shopify Payments', body: 'Detects ghost orders: Shopify says “Paid”, but the funds never left the gateway.' },
  { icon: siStripe, title: 'Stripe and gateway data', body: 'Actual settlement data. Surfaces duplicate charges and hidden processor fee leaks.' },
  { icon: siPaypal, title: 'PayPal Business', body: 'PayPal data is fragmented. This export gives full visibility into your actual cash flow.' },
];

export default function WhyMatters() {
  return (
    <section id="why" className="py-24 md:py-32">
      <div className="wrap">
        <div className="mb-14 max-w-[760px]" data-reveal>
          <h2 className="display text-[2.5rem] font-semibold leading-[1.06] md:text-[3.6rem]">Why your Shopify payouts never match your bank, and where to look.</h2>
          <p className="mt-4 text-muted-foreground">One source of truth, checked against every place the money actually moves.</p>
        </div>
        <div className="grid gap-5 lg:grid-cols-[1fr_1.25fr]">
          <div className="flex min-h-[320px] flex-col justify-between gap-10 rounded-[20px] bg-foreground p-9 text-background" data-reveal>
            <span className="flex items-center gap-2 font-mono text-xs opacity-75"><GatewayLogo icon={siShopify} size={28} />Source of truth</span>
            <div>
              <h3 className="text-2xl font-semibold tracking-[-0.03em] text-background">Shopify Master Orders</h3>
              <p className="mt-3 max-w-[42ch] opacity-75">We use it to verify that every order processed was actually captured.</p>
            </div>
          </div>
          <div className="panel" data-reveal>
            <p className="flex items-center gap-2.5 border-b border-border px-7 py-3.5 font-mono text-[0.76rem] text-muted-foreground">
              <ArrowLeftRight size={15} aria-hidden="true" />Matched line by line against
            </p>
            <ul>
              {sources.map((s) => (
                <li key={s.title} className="grid grid-cols-[44px_1fr] gap-4 border-t border-border px-7 py-6 first:border-t-0">
                  <span className="grid h-11 w-11 place-items-center rounded-[10px] bg-secondary"><GatewayLogo icon={s.icon} size={20} /></span>
                  <div>
                    <h3 className="text-lg font-semibold">{s.title}</h3>
                    <p className="mt-1 text-[0.95rem] text-muted-foreground">{s.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
