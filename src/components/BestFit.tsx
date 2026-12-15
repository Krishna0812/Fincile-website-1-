import { useRef, useState } from 'react';

const fits = [
  { tab: 'Growing stores', big: '200+', title: 'Orders a month', body: 'At this volume, checking reconciliation by hand is slow, inconsistent or not happening at all. You need automated verification.' },
  { tab: 'Refund-heavy operations', big: 'BNPL', title: 'Disputes, partial refunds, several gateways', body: 'Frequent charge disputes, partial refunds, Buy Now Pay Later complexity, or several gateways running on the same store.' },
  { tab: 'Founders and finance leads', big: '1 answer', title: 'Does collected equal settled?', body: 'A definite answer on whether what Shopify shows as collected matches what settled in your bank, before investors or accountants ask.' },
];

export default function BestFit() {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const n = (i + d + fits.length) % fits.length;
    setActive(n);
    tabs.current[n]?.focus();
  };

  return (
    <section className="border-t border-border py-24 md:py-32">
      <div className="wrap">
        <h2 className="display mb-12 max-w-[760px] text-[2.5rem] font-semibold leading-[1.06] md:text-[3.6rem]" data-reveal>Built for Shopify merchants with reconciliation pain.</h2>
        <div data-reveal>
          <div role="tablist" aria-label="Who Fincile is for" className="mb-7 flex flex-wrap gap-2">
            {fits.map((f, i) => (
              <button
                key={f.tab}
                ref={(el) => (tabs.current[i] = el)}
                role="tab"
                id={`fit-tab-${i}`}
                aria-controls={`fit-panel-${i}`}
                aria-selected={active === i}
                tabIndex={active === i ? 0 : -1}
                onClick={() => setActive(i)}
                onKeyDown={(e) => onKey(e, i)}
                className={`h-11 rounded-full border px-5 text-[0.94rem] font-medium transition-colors duration-200 ${
                  active === i ? 'border-foreground bg-foreground text-background' : 'border-input text-muted-foreground hover:border-foreground hover:text-foreground'
                }`}
              >
                {f.tab}
              </button>
            ))}
          </div>
          {fits.map((f, i) => (
            <div
              key={f.tab}
              role="tabpanel"
              id={`fit-panel-${i}`}
              aria-labelledby={`fit-tab-${i}`}
              hidden={active !== i}
              className="panel items-start [&:not([hidden])]:grid gap-4 p-7 md:grid-cols-[auto_1fr] md:gap-10 md:p-10"
            >
              <span className="num text-[2.6rem] font-medium leading-none text-primary md:text-[4rem]">{f.big}</span>
              <div>
                <h3 className="text-2xl font-semibold tracking-[-0.03em]">{f.title}</h3>
                <p className="mt-2.5 max-w-[60ch] text-muted-foreground">{f.body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
