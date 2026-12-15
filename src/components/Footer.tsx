import { Link } from 'react-router-dom';
import { Brand } from './Navbar';
import ServiceTerms from './ServiceTerms';
import { CLOSECHASE_LAUNCHED, PRICING_LINE, TRIAL_LINE } from '@/lib/site';

const cols = [
  { h: 'Product', links: [['How it works', '/#how-it-works'], ['What we detect', '/#what-we-detect'], ['Pricing', '/pricing'], ...(CLOSECHASE_LAUNCHED ? [['CloseChase for bookkeepers', '/closechase']] : []), ['Security', '/security'], ['Roadmap', '/roadmap'], ['Log in', '/login']] },
  { h: 'Resources', links: [['About', '/about'], ['Blog', '/blog'], ['Shopify reconciliation software', '/blog/shopify-reconciliation-software'], ['Payout reconciliation guide', '/blog/reconcile-shopify-payouts'], ['Multiple payment gateways', '/blog/shopify-multiple-payment-gateways-reconciliation'], ['Reconciliation for bookkeepers', '/blog/shopify-reconciliation-for-bookkeepers']] },
  { h: 'Contact', links: [['support@getfincile.com', 'mailto:support@getfincile.com'], ['Request an audit', '/#contact']] },
  { h: 'Legal', links: [['Privacy policy', '/privacy'], ['Terms of service', '/terms']] },
];

const a = 'text-muted-foreground transition-colors hover:text-foreground';

export default function Footer() {
  return (
    <footer className="border-t border-border pb-10 pt-16 text-[0.92rem]">
      <div className="wrap">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
          <div>
            <Brand />
            <p className="mt-3.5 max-w-[34ch] text-muted-foreground">Revenue reconciliation and audit intelligence for Shopify merchants.</p>
          </div>
          {cols.map((c) => (
            <div key={c.h}>
              <h2 className="mb-3.5 text-[0.82rem] font-medium text-muted-foreground">{c.h}</h2>
              <ul className="grid gap-2.5">
                {c.links.map(([label, href]) => (
                  <li key={href}>
                    {href.startsWith('/') && !href.includes('#') ? (
                      <Link to={href} className={a}>{label}</Link>
                    ) : (
                      <a href={href} className={a} {...(href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{label}</a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <ServiceTerms />
        <div className="mt-10 flex flex-wrap justify-between gap-4 text-[0.84rem] text-muted-foreground">
          <span>© 2026 Fincile. All rights reserved.</span>
          <span>{TRIAL_LINE} {PRICING_LINE}</span>
        </div>
      </div>
    </footer>
  );
}
