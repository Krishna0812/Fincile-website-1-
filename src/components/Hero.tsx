import { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Download, Rows3 } from 'lucide-react';
import { siAdyen, siAfterpay, siBraintree, siKlarna, siPaypal, siRazorpay, siShopify, siSquare, siStripe } from 'simple-icons';

export function GatewayLogo({ icon, size = 24 }: { icon: { title: string; path: string }; size?: number }) {
  return (
    <svg role="img" aria-label={icon.title} viewBox="0 0 24 24" width={size} height={size} className="fill-current">
      <path d={icon.path} />
    </svg>
  );
}

// Example data, labelled as such on the page. Rows add up to the totals shown elsewhere in the card.
const rows = [
  { issue: 'Missing payment', order: '#1048', shopify: '$5,240.00', gateway: null, gatewayNote: 'No charge', variance: '−$5,240.00' },
  { issue: 'Duplicate charge', order: '#1121', shopify: '$1,880.00', gateway: '$3,760.00', variance: '$1,880.00' },
  { issue: 'Refund mismatch', order: '#1184', shopify: '−$690.00', gateway: null, gatewayNote: 'Not found', variance: '$690.00' },
];

function Report() {
  return (
    <figure className="m-0">
      <div className="panel overflow-hidden" role="group" aria-label="Example revenue integrity report">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <strong className="text-[0.95rem] font-semibold">Revenue integrity report</strong>
          <span className="chip">Last 30 days</span>
        </div>
        <dl className="grid grid-cols-3 border-b border-border">
          {[
            ['Total audited', '$142,184', ''],
            ['Issues found', '18', ''],
            ['Identified impact', '$16,298', 'text-destructive'],
          ].map(([k, v, c], i) => (
            <div key={k} className={`px-4 py-4 sm:px-5 ${i ? 'border-l border-border' : ''}`}>
              <dt className="mb-1.5 text-[0.78rem] text-muted-foreground">{k}</dt>
              <dd className={`num m-0 text-[1.05rem] font-medium sm:text-[1.35rem] ${c}`}>{v}</dd>
            </div>
          ))}
        </dl>
        <table className="w-full text-[0.88rem]">
          <thead>
            <tr className="font-mono text-[0.74rem] text-muted-foreground">
              <th className="px-4 pb-2 pt-3 text-left font-medium sm:px-5">Issue</th>
              <th className="hidden px-5 pb-2 pt-3 text-right font-medium sm:table-cell">Shopify</th>
              <th className="hidden px-5 pb-2 pt-3 text-right font-medium sm:table-cell">Gateway</th>
              <th className="px-4 pb-2 pt-3 text-right font-medium sm:px-5">Variance</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.order} className="row-in border-t border-border" style={{ animationDelay: `${350 + i * 150}ms` }}>
                <td className="px-4 py-3 align-top sm:px-5">
                  <span className="font-medium">{r.issue}</span>
                  <span className="num block text-[0.78rem] text-muted-foreground">{r.order}</span>
                </td>
                <td className="num hidden px-5 py-3 text-right align-top sm:table-cell">{r.shopify}</td>
                <td className="hidden px-5 py-3 text-right align-top sm:table-cell">
                  {r.gateway ? <span className="num">{r.gateway}</span> : <span className="italic text-muted-foreground">{r.gatewayNote}</span>}
                </td>
                <td className="num px-4 py-3 text-right align-top text-destructive sm:px-5">{r.variance}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex justify-between gap-3 border-t border-border bg-secondary px-5 py-3.5 text-[0.82rem] text-muted-foreground">
          <span className="flex items-center gap-2"><Rows3 size={15} aria-hidden="true" />15 more findings</span>
          <span className="flex items-center gap-2"><Download size={15} aria-hidden="true" />CSV export</span>
        </div>
      </div>
      <figcaption className="mt-3 text-[0.8rem] text-muted-foreground">Example audit using test data.</figcaption>
    </figure>
  );
}

const gateways = [siShopify, siStripe, siPaypal, siSquare, siKlarna, siAfterpay, siBraintree, siAdyen, siRazorpay];

// One action, like the reference: an email field that carries the address into sign-up.
function StartForm() {
  const navigate = useNavigate();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get('email') || '').trim();
    navigate(email ? `/signup?email=${encodeURIComponent(email)}` : '/signup');
  };
  return (
    <form action="/signup" method="get" onSubmit={submit} className="mt-9 max-w-[520px]" aria-label="Start a free audit">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:rounded-full sm:border sm:border-input sm:bg-card sm:p-1.5 sm:transition-[border-color,box-shadow] sm:focus-within:border-foreground sm:focus-within:shadow-[0_0_0_3px_hsl(var(--foreground)/0.12)]">
        <label htmlFor="hero-email" className="sr-only">Work email</label>
        <input
          id="hero-email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@yourstore.com"
          className="field-input sm:h-11 sm:flex-1 sm:border-0 sm:bg-transparent sm:pl-4 sm:shadow-none sm:focus:shadow-none"
        />
        <button type="submit" className="btn btn-primary w-full sm:h-11 sm:w-auto">
          Start free audit <ArrowRight size={18} className="arrow" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-3.5 pl-1 text-sm text-muted-foreground">
        Free to use. No card needed.
      </p>
    </form>
  );
}

// The page's one h1. It sits above the fold at every width, so bookkeepers see Tieout first.
function TieoutHeading() {
  return (
    <section aria-labelledby="tieout-h" className="border-b border-border bg-accent">
      <div className="wrap flex flex-col gap-5 py-7 md:flex-row md:items-center md:justify-between md:gap-10 md:py-9">
        <div>
          <p className="kicker mb-3">For bookkeepers</p>
          <h1 id="tieout-h" className="display max-w-[20ch] lg:max-w-none text-[2.25rem] leading-[1.05] sm:text-[3rem] lg:text-[4rem]">
            <span className="text-primary">Tieout</span> collects your clients' month-end documents for you.
          </h1>
        </div>
        <Link to="/tieout" className="btn btn-primary min-h-11 shrink-0 self-start md:self-auto">
          See how Tieout works <ArrowRight size={18} className="arrow" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

export default function Hero() {
  return (
    <>
      <TieoutHeading />
      <section className="pb-16 pt-10 md:pb-24 md:pt-20">
        <div className="wrap grid items-center gap-12 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
          <div>
            <p className="kicker mb-6">Shopify payout reconciliation</p>
            <h2 className="display text-[2.25rem] sm:text-[2.75rem] lg:text-[3.25rem]">
              Check Shopify orders against <em className="text-primary">all your gateways at once.</em>
            </h2>
            <p className="mt-6 max-w-[54ch] text-lg leading-relaxed text-muted-foreground">
              Upload your Shopify orders and the payout files from Shopify Payments, PayPal, Stripe and 8 more. Fincile shows every order that doesn't match. No app to install, so bookkeepers can check any client's store.
            </p>
            <StartForm />
          </div>
          <Report />
        </div>
      </section>
      <section aria-label="Supported payment sources" className="border-y border-border py-9">
        <div className="wrap flex flex-wrap items-center gap-x-11 gap-y-6">
          <p className="text-[0.88rem] text-muted-foreground">Reconciles against</p>
          <ul className="flex flex-1 flex-wrap items-center gap-x-11 gap-y-6 text-muted-foreground">
            {gateways.map((g) => (
              <li key={g.slug} className="transition-colors duration-200 hover:text-foreground"><GatewayLogo icon={g} /></li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
