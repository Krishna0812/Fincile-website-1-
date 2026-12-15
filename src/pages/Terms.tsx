import { Link } from 'react-router-dom';
import LegalPage from '@/components/LegalPage';
import { useSeoMeta } from '@/lib/seo';

// Fincile takes no payments right now. If that changes, update the "Plans and billing" section first.
const sections = [
  {
    id: 'the-service',
    h: 'The service',
    body: (
      <>
        <p>Fincile (getfincile.com) checks Shopify order exports against payment gateway payout exports and reports possible discrepancies, such as missing payments, duplicate charges, refund mismatches and settlement gaps.</p>
        <p>Fincile is a reconciliation aid, not a CPA firm. Its reports are not a formal financial audit, tax preparation or legal advice.</p>
      </>
    ),
  },
  {
    id: 'accounts',
    h: 'Your account',
    body: (
      <p>You need an account to run audits. Give a valid email address, keep your password private, and tell us at once if you think someone else has used your account. You are responsible for activity under your account.</p>
    ),
  },
  {
    id: 'plans-and-billing',
    h: 'Plans and billing',
    body: (
      <ul>
        <li>Fincile is free to use. We do not sell plans or take payments, and we do not ask for card details.</li>
        <li>Each account includes 1 audit a month on files of up to 100 rows, and Tieout for 1 active client with 1 collection a month.</li>
        <li>If we ever start charging, we will tell you first, and you will choose whether to pay.</li>
      </ul>
    ),
  },
  {
    id: 'acceptable-use',
    h: 'Acceptable use',
    body: (
      <ul>
        <li>Upload only data you are allowed to process.</li>
        <li>Do not try to get around plan limits, billing or security.</li>
        <li>Do not reverse-engineer, scrape or overload the service.</li>
        <li>Do not use Fincile to break any law or your payment processor's terms.</li>
      </ul>
    ),
  },
  {
    id: 'your-data',
    h: 'Your data',
    body: (
      <p>You own the data you upload and the reports Fincile produces. You let us process it only to provide the service, as described in our <Link className="link" to="/privacy">Privacy policy</Link>.</p>
    ),
  },
  {
    id: 'accuracy',
    h: 'Accuracy and your responsibility',
    body: (
      <p>Results depend on the accuracy and completeness of the files you upload. Findings are flags for review. Check every finding in your Shopify and payment processor dashboards before you issue refunds, dispute settlements, change your books or file taxes.</p>
    ),
  },
  {
    id: 'liability',
    h: 'Limitation of liability',
    body: (
      <p>Fincile is provided "as is" without warranties of any kind. To the extent the law allows, Fincile is not liable for indirect or consequential losses, lost profits, bank penalties or operational costs. Our total liability for any claim is limited to the fees you paid in the 30 days before the claim.</p>
    ),
  },
  {
    id: 'ending',
    h: 'Ending your use',
    body: (
      <p>You can stop using Fincile at any time and ask us to delete your account. We may suspend or close accounts that break these terms. When an account is closed, its data is deleted as the Privacy policy describes.</p>
    ),
  },
  {
    id: 'changes',
    h: 'Changes to these terms',
    body: <p>We may update these terms and will change the date at the top when we do. Using Fincile after a change means you accept the new terms.</p>,
  },
];

export default function Terms() {
  useSeoMeta({ title: 'Terms of service | Fincile', description: 'The terms for using Fincile, including plans, billing, trials and cancellation.', path: '/terms' });
  return <LegalPage title="Terms of service" intro="These terms apply when you use getfincile.com and its audit service. By creating an account you agree to them." sections={sections} />;
}
