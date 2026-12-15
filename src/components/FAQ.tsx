import { Plus } from 'lucide-react';
import { faqs } from '@/lib/faqs';

export default function FAQ() {
  return (
    <section id="faq" className="py-24 md:py-32">
      <div className="wrap grid items-start gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-[72px]">
        <div className="lg:sticky lg:top-28">
          <h2 className="display text-[2.5rem] font-semibold leading-[1.06] md:text-[3.25rem]">Shopify payout reconciliation, common questions.</h2>
          <p className="mt-4 max-w-[52ch] text-muted-foreground">What Shopify merchants ask about payout mismatches, missing payments and reconciliation errors.</p>
        </div>
        <div>
          {faqs.map((f, i) => (
            <details key={f.q} className="group border-b border-border first:border-t" open={i === 0}>
              <summary className="flex cursor-pointer list-none items-start justify-between gap-6 py-5 text-[1.04rem] font-medium transition-colors duration-200 hover:text-accent-foreground [&::-webkit-details-marker]:hidden">
                {f.q}
                <Plus size={18} aria-hidden="true" className="mt-1 shrink-0 text-muted-foreground transition-transform duration-300 group-open:rotate-45 group-open:text-primary" />
              </summary>
              <p className="max-w-[68ch] pb-6 pr-10 leading-relaxed text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
