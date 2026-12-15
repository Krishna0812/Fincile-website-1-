import { useRef } from 'react';
import { BookOpenText, ChevronLeft, ChevronRight, Copy, Percent, ShieldAlert, Workflow } from 'lucide-react';

const upcoming = [
  { icon: ShieldAlert, title: 'Chargeback defense', desc: 'Assemble evidence from your real transaction data and submit it to Stripe, PayPal, Braintree, Razorpay, Afterpay and Shopify Payments.' },
  { icon: Percent, title: 'Gateway fee audits', desc: 'Catch processor fees that drift from your contracted rate before they eat into your margin.' },
  { icon: Copy, title: 'Duplicate and fraud interception', desc: "Flag suspicious duplicate charges as they happen, using your own store's transaction patterns." },
  { icon: Workflow, title: 'Revenue recovery engine', desc: 'Approve a fix once. Fincile runs it safely, then confirms with the gateway that it went through.' },
  { icon: BookOpenText, title: 'No-Ledger view', desc: 'Money earned, missing and cleared, in plain English. No spreadsheet or accounting background needed.' },
];

export default function ComingSoon() {
  const track = useRef<HTMLDivElement>(null);
  const page = (dir: 1 | -1) => track.current?.scrollBy({ left: dir * track.current.clientWidth * 0.8, behavior: 'smooth' });

  return (
    <section id="coming-soon" className="py-24 md:py-32">
      <div className="wrap">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-6" data-reveal>
          <div className="max-w-[640px]">
            <p className="mb-5 font-mono text-[0.75rem] uppercase tracking-[0.08em] text-accent-foreground">In development</p>
            <h1 className="display text-[2.5rem] font-semibold leading-[1.06] md:text-[3.6rem]">Beyond reconciliation.</h1>
            <p className="mt-4 text-muted-foreground">These are being built now and are not in the live product yet. This is where Fincile is headed, not a claim about what it does today.</p>
          </div>
          <div className="flex gap-2 xl:hidden">
            <button type="button" className="btn btn-ghost btn-sm w-10 px-0" onClick={() => page(-1)} aria-label="Previous features"><ChevronLeft size={18} aria-hidden="true" /></button>
            <button type="button" className="btn btn-ghost btn-sm w-10 px-0" onClick={() => page(1)} aria-label="Next features"><ChevronRight size={18} aria-hidden="true" /></button>
          </div>
        </div>
        <div
          ref={track}
          tabIndex={0}
          role="region"
          aria-label="Upcoming features"
          className="grid snap-x snap-mandatory auto-cols-[minmax(280px,1fr)] grid-flow-col gap-4 overflow-x-auto pb-4 xl:grid-flow-row xl:grid-cols-5 xl:overflow-visible"
        >
          {upcoming.map((u) => (
            <article key={u.title} className="flex min-h-[240px] min-w-0 snap-start flex-col gap-3 rounded-[20px] border border-dashed border-input p-7">
              <u.icon className="text-muted-foreground" aria-hidden="true" />
              <h3 className="text-lg font-semibold">{u.title}</h3>
              <p className="text-[0.94rem] text-muted-foreground">{u.desc}</p>
              <span className="chip mt-auto self-start">Coming soon</span>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
