import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { PRICING_LINE } from '@/lib/site';

export default function EarlyAccess() {
  return (
    <section className="pb-12">
      <div className="wrap">
        <div className="grid items-center gap-10 rounded-3xl bg-accent px-6 py-10 md:grid-cols-[1.15fr_1fr] md:gap-14 md:p-16" data-reveal>
          <div>
            <h2 className="display text-[2.5rem] font-semibold leading-[1.06] md:text-[3.25rem]">Run your first audit free. No card required.</h2>
            <p className="mt-4 max-w-[52ch] text-muted-foreground">
              Run your first audit free (up to 100 orders). See exactly what your store might be missing before you pay anything.
            </p>
          </div>
          <div>
            <ul className="grid gap-3.5">
              {['Free audit, up to 100 orders', 'Results in minutes', 'We keep the results, not your uploaded files'].map((t) => (
                <li key={t} className="flex items-start gap-3"><Check size={20} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />{t}</li>
              ))}
            </ul>
            <Link to="/signup" className="btn btn-primary mt-7">Start free audit <ArrowRight size={18} className="arrow" aria-hidden="true" /></Link>
            <p className="mt-3.5 text-sm text-muted-foreground">{PRICING_LINE} <Link to="/pricing" className="link">See pricing</Link></p>
          </div>
        </div>
      </div>
    </section>
  );
}
