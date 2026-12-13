import { SITE_URL, combineSchemas } from '@/lib/seo';
import { PAID_PLANS_FROM, TRIAL_LINE } from '@/lib/site';
import { faqs } from '@/lib/faqs';

export const HOME_TITLE = 'Shopify Payout Reconciliation for Every Gateway | Fincile';
export const HOME_DESCRIPTION =
  'Check Shopify orders against Shopify Payments, PayPal, Stripe, Klarna and 7 more gateways in one audit. Find missing payments and duplicate charges.';

/** Homepage-only schema. The FAQPage is built from the FAQ section's own
 * questions, so the markup always matches what visitors can read. */
export function homeStructuredData() {
  return combineSchemas(
    {
      '@type': 'SoftwareApplication',
      name: 'Fincile',
      url: SITE_URL,
      description: HOME_DESCRIPTION,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
        description: `${TRIAL_LINE} Paid plans from ${PAID_PLANS_FROM}.`,
      },
      featureList: [
        'Shopify payout reconciliation',
        'Several payment gateways in one audit',
        'Missing payment detection',
        'Duplicate charge detection',
        'Refund mismatch checks',
      ],
    },
    {
      '@type': 'FAQPage',
      mainEntity: faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
  );
}
