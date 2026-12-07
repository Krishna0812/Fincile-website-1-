import { useCountUp, useInView } from '@/hooks/use-animations';

const outcomes = [
  { t: 'Spot overlooked revenue', b: 'Surface discrepancies before they compound across hundreds of orders.' },
  { t: 'Cut finance clean-up time', b: 'See which transactions reconciled cleanly and which need checking, without cross-checking exports by hand.' },
  { t: 'Report with confidence', b: 'One professional audit view for financial decisions, investor reporting and tax season.' },
];

export default function BusinessOutcomes() {
  const { ref, inView } = useInView<HTMLDivElement>(0.4);
  const n = useCountUp(5000, 1100, inView);
  return (
    <section className="border-t border-border py-24 md:py-32" aria-labelledby="outcomes-h">
      <h2 id="outcomes-h" className="sr-only">Business outcomes</h2>
      <div className="wrap grid items-end gap-12 lg:grid-cols-[1.3fr_1fr] lg:gap-16">
        <div ref={ref} data-reveal>
          <p className="num text-[3.6rem] font-medium leading-[0.95] tracking-[-0.06em] sm:text-[6rem] lg:text-[8.5rem]">
            <span className="sr-only">$5,000 a month</span>
            <span aria-hidden="true">${n.toLocaleString('en-US')}</span>
            <small className="text-[0.32em] tracking-[-0.02em] text-muted-foreground" aria-hidden="true">/mo</small>
          </p>
          <p className="mt-5 max-w-[46ch] text-muted-foreground">
            <b className="font-semibold text-foreground">Illustration, not a result.</b> For example, if 1% of payments don't match on a $500K/month store, that's $5,000 a month to look into.
          </p>
        </div>
        <ul className="grid gap-7" data-reveal>
          {outcomes.map((o) => (
            <li key={o.t} className="border-l-2 border-primary pl-5">
              <h3 className="text-lg font-semibold">{o.t}</h3>
              <p className="mt-1.5 text-[0.95rem] text-muted-foreground">{o.b}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
