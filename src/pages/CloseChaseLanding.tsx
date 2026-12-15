import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { useSeoMeta } from '@/lib/seo';
import { CC_PLANS, money } from '@/lib/site';

// Routed only when CLOSECHASE_LAUNCHED is true. Features listed here must all work in production.
const STEPS = [
  ['Set a checklist per client', 'Bank statements, receipts, payroll reports, or your own document types.'],
  ['Send one secure link', 'Clients upload from any device. No account or password for them.'],
  ['Reminders go out for you', 'Polite emails on a schedule until the documents arrive. One per day at most.'],
  ['Review and close', 'Accept or reject each file with a note. The month closes when every document is accepted.'],
];
const PLAN_FEATURES: Record<string, string[]> = {
  free: ['1 client', '1 collection a month', 'Secure upload link'],
  solo: ['10 clients', 'Email reminders', 'Monthly completion report'],
  pro: ['30 clients', 'Custom reminder days', 'Custom document types', 'CSV exports and printable reports'],
  firm: ['75 clients', 'Everything in Growth', 'Up to 5 team members with roles'],
};

export default function CloseChaseLanding() {
  useSeoMeta({
    title: 'Tieout: Collect Client Documents for Month-End Close | Fincile',
    description: 'Tieout gives bookkeepers a secure upload link, automatic reminders and a checklist per client, so month-end documents arrive without the chasing.',
    path: '/tieout',
  });
  return (
    <div className="min-h-screen">
      <Navbar />
      <main id="main">
        <section className="pb-16 pt-14 md:pt-20">
          <div className="wrap">
            <h1 className="display max-w-[18ch] text-[2.6rem] font-semibold leading-[1.03] tracking-[-0.045em] md:text-[3.6rem]">Stop chasing clients for month-end documents.</h1>
            <p className="mt-5 max-w-[56ch] text-lg text-muted-foreground">Tieout sends each client a checklist and a secure upload link, reminds them for you, and shows what is still missing.</p>
            <Link to="/signup?next=/app/closechase" className="btn btn-primary mt-8">Start free <ArrowRight size={18} className="arrow" aria-hidden="true" /></Link>
          </div>
        </section>
        <section className="border-t border-border py-20" aria-labelledby="how-h">
          <div className="wrap">
            <h2 id="how-h" className="display text-[2.5rem] font-semibold">How it works</h2>
            <ol className="mt-8 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="panel p-6"><p className="num text-sm text-muted-foreground">{i + 1}</p><h3 className="mt-2 font-semibold">{t}</h3><p className="mt-2 text-sm text-muted-foreground">{d}</p></li>
              ))}
            </ol>
          </div>
        </section>
        <section className="border-t border-border py-20" aria-labelledby="price-h">
          <div className="wrap">
            <h2 id="price-h" className="display text-[2.5rem] font-semibold">Pricing</h2>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {CC_PLANS.map((p) => (
                <article key={p.id} className="flex flex-col rounded-[20px] border border-border bg-card p-7">
                  <h3 className="text-lg font-semibold">{p.name}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{p.pitch}</p>
                  <p className="mt-6"><span className="num text-[2.4rem] font-medium tracking-[-0.03em]">{money(p.monthly)}</span><span className="text-muted-foreground">{p.monthly ? ' /month' : ''}</span></p>
                  <ul className="mt-6 grid gap-2.5 text-[0.94rem]">
                    {PLAN_FEATURES[p.id].map((f) => <li key={f} className="flex gap-2.5"><Check size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />{f}</li>)}
                  </ul>
                </article>
              ))}
            </div>
            <p className="mt-6 text-sm text-muted-foreground">Every plan also includes the Shopify payout audit, for one price. <Link to="/pricing" className="link">See all plans</Link></p>
            <p className="mt-2 text-sm text-muted-foreground">Files are not scanned for viruses. Read how we handle documents on the <Link to="/security" className="link">Security page</Link>.</p>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
