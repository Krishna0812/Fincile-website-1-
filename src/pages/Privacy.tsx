import LegalPage from '@/components/LegalPage';
import { useSeoMeta } from '@/lib/seo';

// Facts here must match the code: functions/lib/auth.ts (cookie, hashing), functions/api/runs (what is stored),
// functions/api/send-audit-request.ts (lead form services), index.html (analytics). Change both together.
const sections = [
  {
    id: 'what-we-collect',
    h: 'What we collect',
    body: (
      <ul>
        <li><strong>Account details:</strong> your email address, an optional name, and your password stored only as a salted PBKDF2 hash.</li>
        <li><strong>Audit results:</strong> when you run an audit, we keep the report summary and the list of exceptions (order IDs, dates, amounts, gateway and notes for each finding).</li>
        <li><strong>Uploaded files:</strong> your Shopify orders export and gateway payout export are processed in memory during the run and are <strong>not stored</strong>.</li>
        <li><strong>Billing status:</strong> your plan and subscription status. Card details go to Dodo Payments and never reach us.</li>
        <li><strong>Audit requests:</strong> if you use the "Request an audit" form, the name, email, store URL, order volume, gateway and message you enter.</li>
        <li><strong>Usage data:</strong> pages viewed and basic device data through Google Analytics, and standard request logs kept by our host.</li>
      </ul>
    ),
  },
  {
    id: 'how-we-use-it',
    h: 'How we use it',
    body: (
      <>
        <p>We use your data only to run Fincile: to sign you in, run and store your audits, apply your plan limits, bill your subscription, answer audit requests, and understand which pages help visitors.</p>
        <p>We never sell your data, and we do not use your audit data to train models or for advertising.</p>
      </>
    ),
  },
  {
    id: 'cookies',
    h: 'Cookies',
    body: (
      <ul>
        <li><strong>fincile_web_session</strong>: keeps you signed in. Essential, secure and HTTP-only, it expires after 30 days or when you log out.</li>
        <li><strong>Google Analytics cookies</strong>: measure visits. They load only after you first click, scroll or type on a page, or after 8 seconds.</li>
      </ul>
    ),
  },
  {
    id: 'service-providers',
    h: 'Service providers',
    body: (
      <>
        <p>These companies process data for us, only to provide their service:</p>
        <ul>
          <li><strong>Cloudflare</strong>: hosting, server code and our database.</li>
          <li><strong>Dodo Payments</strong>: subscription checkout and billing.</li>
          <li><strong>Resend</strong>: delivers audit-request emails to our team.</li>
          <li><strong>HubSpot</strong> and <strong>Klaviyo</strong>: store audit-request contacts so we can follow up.</li>
          <li><strong>Google Analytics</strong>: website analytics.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'retention',
    h: 'How long we keep it',
    body: (
      <p>We keep your account and audit results until you ask us to delete them. Sign-in sessions end after 30 days. Audit-request details are kept while we follow up, and deleted when you ask.</p>
    ),
  },
  {
    id: 'your-rights',
    h: 'Your choices and rights',
    body: (
      <p>You can ask for a copy of your data, a correction, or deletion of your account and all audit results at any time by emailing <a className="link" href="mailto:support@getfincile.com">support@getfincile.com</a>. You can also block analytics cookies in your browser without affecting the product.</p>
    ),
  },
  {
    id: 'security',
    h: 'Security',
    body: (
      <p>Traffic is encrypted with HTTPS. Passwords are hashed, session tokens are stored only as hashes, and each account can read only its own audits. No method is perfectly secure, so please use a password you do not use elsewhere.</p>
    ),
  },
  {
    id: 'changes',
    h: 'Changes to this policy',
    body: <p>If we change this policy, we update the date at the top of this page.</p>,
  },
];

export default function Privacy() {
  useSeoMeta({ title: 'Privacy policy | Fincile', description: 'What Fincile collects, why, who processes it and how to delete it.', path: '/privacy' });
  return <LegalPage title="Privacy policy" intro="Fincile keeps as little as it can: your account, your audit results and your billing status. Uploaded files are not stored." sections={sections} />;
}
