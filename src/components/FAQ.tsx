import { Plus } from 'lucide-react';

const faqs = [
  {
    q: "Why doesn't my Shopify payout match my bank deposit?",
    a: "Shopify payouts rarely equal your gross sales because Shopify deducts transaction fees, refunds, chargebacks, and adjustments before sending the payout. The payout you receive is the net amount after all deductions. If the number still seems wrong, common causes are: a refund processed in Stripe but not reflected in Shopify, a duplicate charge from a webhook retry, or a settlement timing gap where an order from the previous period rolled into the next payout cycle. Fincile reconciles every order line-by-line against your Stripe and PayPal records to show you exactly where the discrepancy is."
  },
  {
    q: "How do I reconcile Shopify payouts with Stripe?",
    a: "To reconcile Shopify with Stripe manually, you export your Shopify payouts report and your Stripe balance transactions, then match each Shopify order ID to a corresponding Stripe charge. Refunds, fees, and currency conversions must all be accounted for separately. Fincile automates this entire process, it connects to both platforms, matches every transaction automatically, and flags any lines that don't add up, saving hours of spreadsheet work every month."
  },
  {
    q: "Why is my Shopify payout less than my sales total?",
    a: "Your Shopify payout is always less than your total sales because Shopify deducts: (1) Shopify Payments transaction fees, (2) refunds and returns issued during the payout period, (3) chargebacks and disputes, (4) Shopify balance adjustments, and (5) currency conversion fees if you sell in multiple currencies. If your payout is unexpectedly low, you may also have a missing payment, an order that shows as paid in Shopify but was never actually captured in your processor."
  },
  {
    q: "What causes Shopify payout discrepancies?",
    a: "The most common causes of Shopify payout discrepancies are: missing payments (orders settled in Shopify but not captured in Stripe/PayPal), duplicate charges from payment retry logic or webhook failures, refund mismatches where refunds are recorded in one platform but not the other, processor fee calculation errors, and settlement timing gaps where orders fall between payout cycles. Fincile detects all of these automatically."
  },
  {
    q: "How do I find missing payments in Shopify?",
    a: "To find missing payments in Shopify, compare your list of 'Paid' orders in Shopify against the charges list in your payment processor (Stripe or PayPal). Any order ID present in Shopify but absent in your processor export is a missing payment. This is tedious to do manually for high-volume stores. Fincile automates this comparison and surfaces missing payments with the exact order ID, amount, and date."
  },
  {
    q: "Shopify says order is paid but money never arrived, what do I do?",
    a: "If Shopify shows an order as paid but the money never arrived in your bank, check: (1) Has the payout been initiated? Payouts can take 1-3 business days to arrive. (2) Is there a hold on your Shopify Payments account? New accounts sometimes have a reserve. (3) Did the charge actually succeed in Stripe? Log into Stripe and search for the order amount and date. (4) Was the payment made through a processor not connected to your bank (e.g., PayPal balance not auto-transferred)? If none of these explain it, you likely have a missing payment that Fincile's audit will surface."
  },
  {
    q: "How do I reconcile Shopify with PayPal?",
    a: "To reconcile Shopify with PayPal, export your Shopify orders filtered by 'PayPal' as the payment gateway, then download your PayPal transaction history for the same period. Match each order total to a PayPal transaction by order ID or amount and date. Watch for PayPal fees, partial refunds, and currency conversions that can cause small variances. Fincile connects to both Shopify and PayPal directly and performs this matching automatically."
  },
  {
    q: "What is Shopify payout reconciliation?",
    a: "Shopify payout reconciliation is the process of verifying that every Shopify order that shows as 'paid' corresponds to an actual charge in your payment processor (Stripe, PayPal, Klarna, etc.) and that the net payout you receive in your bank matches what you expect after fees, refunds, and adjustments. It catches missing payments, duplicate charges, and refund discrepancies that can cost merchants thousands of dollars per month."
  },
  {
    q: "How often should I reconcile Shopify payouts?",
    a: "For most Shopify stores, monthly reconciliation is the minimum. High-volume stores ($100k+/month revenue) should reconcile weekly because payment errors compound quickly at scale. Monthly reconciliation misses errors that fall across payout cycles. With Fincile you can rerun an audit for any date range whenever you need, so issues surface in minutes instead of at month end."
  },
  {
    q: "Can I reconcile Shopify with QuickBooks or Xero?",
    a: "Fincile focuses on payment-level reconciliation between Shopify, Stripe, and PayPal, verifying that every order that shows as paid actually has a corresponding charge. For accounting integration with QuickBooks or Xero, you would use Fincile's reconciled data as a clean source of truth, then import verified transaction records into your accounting software."
  },
  {
    q: "Is this instead of A2X, Synder, or my accounting software?",
    a: "No. Fincile isn't a bookkeeping sync tool, it doesn't replace Xero, QuickBooks, or the app that posts your Shopify sales to your books. It's the audit layer that sits on top: it checks whether the underlying gateway data those tools rely on is actually correct in the first place. Most Fincile customers run it alongside their existing accounting stack."
  },
];

export default function FAQ() {
  return (
    <section id="faq" className="py-24 md:py-32">
      <div className="wrap grid items-start gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-[72px]">
        <div className="lg:sticky lg:top-28">
          <h2 className="text-[2rem] font-semibold leading-[1.06] md:text-[2.6rem]">Shopify payout reconciliation, common questions.</h2>
          <p className="mt-4 max-w-[52ch] text-muted-foreground">What Shopify merchants ask about payout mismatches, missing payments and reconciliation errors.</p>
        </div>
        <div>
          {faqs.map((f, i) => (
            <details key={f.q} className="group border-b border-border first:border-t" open={i === 0}>
              <summary className="flex cursor-pointer list-none items-start justify-between gap-6 py-5 text-[1.04rem] font-medium transition-colors duration-200 hover:text-accent-foreground [&::-webkit-details-marker]:hidden">
                {f.q}
                <Plus size={18} aria-hidden="true" className="mt-1 shrink-0 text-muted-foreground transition-transform duration-300 group-open:rotate-45 group-open:text-primary" />
              </summary>
              <p className="max-w-[68ch] pb-6 pr-10 leading-relaxed text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
