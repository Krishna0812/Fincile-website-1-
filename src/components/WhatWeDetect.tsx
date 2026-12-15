import { ArrowUpLeft, Copy, FileQuestion, Percent, ReceiptText, Scale } from 'lucide-react';

function Mini({ rows }: { rows: [string, string, boolean?][] }) {
  return (
    <div className="mt-auto overflow-hidden rounded-[10px] border border-border bg-card font-mono text-[0.82rem]" aria-label="Example">
      {rows.map(([k, v, bad]) => (
        <div key={k} className="flex justify-between gap-4 border-t border-border px-4 py-2.5 first:border-t-0">
          <span className="text-muted-foreground">{k}</span>
          <span className={bad ? 'text-destructive' : ''}>{v}</span>
        </div>
      ))}
    </div>
  );
}

const cell = 'flex flex-col gap-3 rounded-[20px] border border-border bg-card p-7';
const icon = 'text-primary';

export default function WhatWeDetect() {
  return (
    <section id="what-we-detect" className="dark band py-24 md:py-32">
      <div className="wrap">
        <h2 className="display mb-14 max-w-[760px] text-[2.5rem] font-semibold leading-[1.06] md:text-[3.6rem]" data-reveal>
          6 Shopify payout problems Fincile detects automatically.
        </h2>
        <div className="grid gap-4 md:grid-cols-6">
          <article className={`${cell} border-transparent bg-accent md:col-span-6 lg:col-span-4`} data-reveal>
            <ReceiptText className={icon} aria-hidden="true" />
            <h3 className="text-lg font-semibold">Missing payments</h3>
            <p className="text-muted-foreground">Orders marked paid in Shopify with no matching charge in your processor. It looks settled, but it never arrived.</p>
            <div className="mt-3 max-w-[520px]"><Mini rows={[['Shopify #1048', 'Paid · $5,240.00'], ['Stripe', 'No matching charge', true]]} /></div>
          </article>
          <article className={`${cell} md:col-span-3 lg:col-span-2`} data-reveal>
            <Copy className={icon} aria-hidden="true" />
            <h3 className="text-lg font-semibold">Duplicate charges</h3>
            <p className="text-muted-foreground">The same order charged twice in Stripe or PayPal, from retry logic, webhook failures or sync errors.</p>
          </article>
          <article className={`${cell} md:col-span-3 lg:col-span-2`} data-reveal>
            <ArrowUpLeft className={icon} aria-hidden="true" />
            <h3 className="text-lg font-semibold">Refund verification</h3>
            <p className="text-muted-foreground">Refunds recorded in Shopify with no confirmed evidence in your processor export.</p>
          </article>
          <article className={`${cell} md:col-span-3 lg:col-span-2`} data-reveal>
            <Scale className={icon} aria-hidden="true" />
            <h3 className="text-lg font-semibold">Settlement reconciliation</h3>
            <p className="text-muted-foreground">Order totals matched against payout records to surface amount drift, rounding errors and settlement gaps.</p>
          </article>
          <article className={`${cell} md:col-span-3 lg:col-span-2`} data-reveal>
            <Percent className={icon} aria-hidden="true" />
            <h3 className="text-lg font-semibold">Processor fee analysis</h3>
            <p className="text-muted-foreground">Fees pulled from payout exports, so you can check the net you received against the expected value.</p>
          </article>
          <article className={`${cell} grid items-center gap-8 border-transparent bg-secondary md:col-span-6 md:grid-cols-[1fr_1.1fr]`} data-reveal>
            <div className="flex flex-col gap-3">
              <FileQuestion className={icon} aria-hidden="true" />
              <h3 className="text-lg font-semibold">Unmatched payments</h3>
              <p className="text-muted-foreground">Payments in Stripe or PayPal with no Shopify order behind them. Funds you hold but cannot attribute.</p>
            </div>
            <Mini rows={[['PayPal txn', 'Received · $312.40'], ['Shopify', 'No order found', true]]} />
          </article>
        </div>
      </div>
    </section>
  );
}
