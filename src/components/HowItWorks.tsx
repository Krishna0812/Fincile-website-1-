import { Link } from 'react-router-dom';
import { ArrowRight, ListChecks, Play, Upload } from 'lucide-react';

const steps = [
  { icon: Upload, title: 'Upload your files', chip: '2 minutes', body: 'Sign up and upload your Shopify orders export plus the payout CSVs from each gateway you use: Shopify Payments, PayPal, Stripe and 8 more.' },
  { icon: Play, title: 'Run an audit', body: 'Fincile checks every order against every payout using cent-safe integer math.' },
  { icon: ListChecks, title: 'Review findings', body: 'Every exception shows the order ID, amount and variance. Export the list as a CSV.' },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="bg-secondary py-24 md:py-32">
      <div className="wrap">
        <h2 className="display mb-14 text-[2.5rem] font-semibold leading-[1.06] md:text-[3.6rem]" data-reveal>Data in, audit out.</h2>
        <ol className="grid gap-9 md:grid-cols-3 md:gap-0">
          {steps.map((s, i) => (
            <li key={s.title} className="md:pr-9" data-reveal style={{ transitionDelay: `${i * 80}ms` }}>
              <div className="mb-6 flex items-center gap-3.5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-input bg-background text-primary">
                  <s.icon size={18} aria-hidden="true" />
                </span>
                {i < steps.length - 1 && <span className="hidden h-px flex-1 bg-input md:block" aria-hidden="true" />}
              </div>
              <h3 className="flex flex-wrap items-baseline gap-3 text-lg font-semibold">
                {s.title}
                {s.chip && <span className="chip">{s.chip}</span>}
              </h3>
              <p className="mt-2.5 text-[0.95rem] text-muted-foreground">{s.body}</p>
            </li>
          ))}
        </ol>
        <div className="mt-14" data-reveal>
          <Link to="/signup" className="btn btn-primary">Start free audit <ArrowRight size={18} className="arrow" aria-hidden="true" /></Link>
        </div>
      </div>
    </section>
  );
}
