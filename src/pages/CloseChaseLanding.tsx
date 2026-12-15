import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { useSeoMeta } from '@/lib/seo';
import { TIEOUT_INCLUDED } from '@/lib/site';

// Routed only when CLOSECHASE_LAUNCHED is true. Features listed here must all work in production.
const STEPS = [
  ['Set a checklist per client', 'Bank statements, card statements, invoices, receipts and other standard documents.'],
  ['Send one secure link', 'Clients upload from any device. No account or password for them.'],
  ['See what is missing', 'Each collection shows which documents are in, which are late and which you sent back.'],
  ['Review and close', 'Accept or reject each file with a note. The month closes when every document is accepted.'],
];
export default function CloseChaseLanding() {
  useSeoMeta({
    title: 'Tieout: Collect Client Documents for Month-End Close | Fincile',
    description: 'Tieout gives bookkeepers a checklist per client and a secure upload link, so month-end documents arrive in one place. Free to use.',
    path: '/tieout',
  });
  return (
    <div className="min-h-screen">
      <Navbar />
      <main id="main">
        <section className="pb-16 pt-14 md:pt-20">
          <div className="wrap">
            <h1 className="display max-w-[18ch] text-[2.6rem] font-semibold leading-[1.03] tracking-[-0.045em] md:text-[3.6rem]">Stop chasing clients for month-end documents.</h1>
            <p className="mt-5 max-w-[56ch] text-lg text-muted-foreground">Tieout sends each client a checklist and a secure upload link, and shows what is still missing.</p>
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
        <section className="border-t border-border py-20" aria-labelledby="inc-h">
          <div className="wrap">
            <h2 id="inc-h" className="display text-[2.5rem] font-semibold">What you get</h2>
            <p className="mt-3 max-w-[56ch] text-muted-foreground">Tieout is free to use. No card needed.</p>
            <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {TIEOUT_INCLUDED.map((f) => <li key={f} className="panel flex gap-2.5 p-5 text-[0.94rem]"><Check size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />{f}</li>)}
            </ul>
            <p className="mt-6 text-sm text-muted-foreground">Files are not scanned for viruses. Read how we handle documents on the <Link to="/security" className="link">Security page</Link>.</p>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
