import { Link } from 'react-router-dom';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { useSeoMeta } from '@/lib/seo';
import { CLOSECHASE_LAUNCHED } from '@/lib/site';

// Every line here must stay true. No certifications are claimed because Fincile holds none.
const SECTIONS: { h: string; items: string[]; show?: boolean }[] = [
  {
    h: 'Your account',
    items: [
      'Passwords are stored only as salted PBKDF2-SHA256 hashes. We cannot read your password.',
      'Sign-in uses a secure, HttpOnly session cookie. Changing your password signs you out everywhere.',
      'Repeated failed log-ins are rate limited.',
      'Password reset links work once and expire after 1 hour.',
    ],
  },
  {
    h: 'Payments audits',
    items: [
      'You upload CSV exports. Fincile never connects to your store or payment accounts and holds no Shopify or gateway credentials.',
      'We keep audit results, not your uploaded files.',
    ],
  },
  {
    h: 'CloseChase documents',
    show: CLOSECHASE_LAUNCHED,
    items: [
      'Client files are stored in private storage. There are no public file links. Only signed-in members of your firm can download them.',
      'Each client gets a signed upload link that only allows uploads for one collection. You can revoke it at any time, and it expires 30 days after the due date.',
      'Uploads are checked by file type and content, and limited to 25 MB per file.',
      'Files are not scanned for viruses or malware. Open client files only on devices with up-to-date antivirus.',
      'Every upload, download, review and email is written to an audit trail for that collection.',
      'Deleting an archived client deletes their files and records.',
    ],
  },
  {
    h: 'Hosting and providers',
    items: [
      'Fincile runs on Cloudflare. All traffic uses HTTPS, and Cloudflare encrypts stored data at rest.',
      'Email is sent through Resend. Subscriptions are handled by Dodo Payments, our merchant of record. We never see or store card numbers.',
      'Your data is never sold and is only used to run Fincile.',
    ],
  },
  {
    h: 'What we do not claim',
    items: [
      'Fincile does not hold SOC 2, ISO 27001 or any other security certification.',
      'Fincile is not a bank or an accounting firm, and does not give tax or legal advice.',
    ],
  },
];

export default function SecurityPage() {
  useSeoMeta({
    title: 'Security | Fincile',
    description: 'How Fincile protects your account and data: hashed passwords, least access, private storage, and no claims we cannot back up.',
    path: '/security',
  });
  return (
    <div className="min-h-screen">
      <Navbar />
      <main id="main" className="wrap max-w-[760px] pb-24 pt-14 md:pt-20">
        <h1 className="display text-[2.6rem] font-semibold leading-[1.03] tracking-[-0.045em] md:text-[3.4rem]">Security</h1>
        <p className="mt-5 text-lg text-muted-foreground">What we do to protect your data, and what we do not do. In plain words.</p>
        {SECTIONS.filter((s) => s.show !== false).map((s) => (
          <section key={s.h} className="mt-12" aria-labelledby={s.h}>
            <h2 id={s.h} className="text-xl font-semibold">{s.h}</h2>
            <ul className="mt-4 grid list-disc gap-2.5 pl-5 text-muted-foreground">
              {s.items.map((i) => <li key={i}>{i}</li>)}
            </ul>
          </section>
        ))}
        <section className="mt-12" aria-labelledby="contact-h">
          <h2 id="contact-h" className="text-xl font-semibold">Deletion and reporting issues</h2>
          <p className="mt-4 text-muted-foreground">
            To delete your data, or to report a security problem, email <a href="mailto:support@getfincile.com" className="link">support@getfincile.com</a>. See also our <Link to="/privacy" className="link">Privacy policy</Link>.
          </p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
