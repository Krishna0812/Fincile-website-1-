import { Eye, History, LockKeyhole } from 'lucide-react';

const points = [
  {
    icon: Eye,
    title: 'Least access',
    desc: 'On the website you upload CSV exports; nothing connects to your store. The Shopify app uses read-only OAuth to your orders and encrypts gateway credentials with AES-256.',
  },
  {
    icon: History,
    title: 'Your audit history, your control',
    desc: 'We keep audit results, not your uploaded files. Request full deletion any time at support@getfincile.com.',
  },
  {
    icon: LockKeyhole,
    title: 'Never sold',
    desc: 'Your data is never sold and is only used to run Fincile. We use a few trusted service providers (Cloudflare for hosting, Resend for email) to run the service.',
  },
];

export default function Security() {
  return (
    <section id="security" className="py-24 md:py-32">
      <div className="wrap grid items-start gap-10 lg:grid-cols-[1fr_1.2fr] lg:gap-[72px]">
        <h2 className="text-[2rem] font-semibold leading-[1.06] md:text-[2.85rem]" data-reveal>
          Your data stays secure. <span className="block text-muted-foreground">Read-only. Encrypted. Never sold.</span>
        </h2>
        <ul data-reveal>
          {points.map((p) => (
            <li key={p.title} className="grid grid-cols-[28px_1fr] gap-4 border-t border-border py-7 first:border-t-0 first:pt-0">
              <p.icon className="text-primary" aria-hidden="true" />
              <div>
                <h3 className="text-lg font-semibold">{p.title}</h3>
                <p className="mt-1.5 text-[0.95rem] text-muted-foreground">
                  {p.desc.split('support@getfincile.com').flatMap((part, i) =>
                    i ? [<a key={i} href="mailto:support@getfincile.com" className="link">support@getfincile.com</a>, part] : [part],
                  )}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
