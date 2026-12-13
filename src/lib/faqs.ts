// Homepage FAQ. Shared by the FAQ section and the homepage FAQPage markup,
// so the two always say the same thing.
export const faqs = [
  {
    q: "Why doesn't my Shopify payout match my bank deposit?",
    a: "Shopify payouts rarely equal your gross sales because Shopify deducts transaction fees, refunds, chargebacks, and adjustments before sending the payout. The payout you receive is the net amount after all deductions. If the number still seems wrong, common causes are: a refund processed in Stripe but not reflected in Shopify, a duplicate charge from a webhook retry, or a settlement timing gap where an order from the previous period rolled into the next payout cycle. Fincile checks every order line by line against the payout files from each of your gateways and shows you which orders don't match."
  },
  {
    q: "How do I reconcile Shopify payouts with Stripe?",
    a: "To reconcile Shopify with Stripe manually, you export your Shopify payouts report and your Stripe balance transactions, then match each Shopify order ID to a corresponding Stripe charge. Refunds, fees, and currency conversions must all be accounted for separately. With Fincile you upload the Shopify orders export and the Stripe export, and it matches every order to its charge and lists the ones that don't add up, so you skip the spreadsheet work."
  },
  {
    q: "Why is my Shopify payout less than my sales total?",
    a: "Your Shopify payout is always less than your total sales because Shopify deducts: (1) Shopify Payments transaction fees, (2) refunds and returns issued during the payout period, (3) chargebacks and disputes, (4) Shopify balance adjustments, and (5) currency conversion fees if you sell in multiple currencies. If your payout is unexpectedly low, you may also have a missing payment, an order that shows as paid in Shopify but was never actually captured in your processor."
  },
  {
    q: "What causes Shopify payout discrepancies?",
    a: "The most common causes of Shopify payout discrepancies are: missing payments (orders settled in Shopify but not captured in Stripe/PayPal), duplicate charges from payment retry logic or webhook failures, refund mismatches where refunds are recorded in one platform but not the other, processor fee calculation errors, and settlement timing gaps where orders fall between payout cycles. Fincile flags missing payments, duplicate charges and refund gaps when you upload your order and payout files."
  },
  {
    q: "How do I find missing payments in Shopify?",
    a: "To find missing payments in Shopify, compare your list of 'Paid' orders in Shopify against the charges list in your payment processor (Stripe or PayPal). Any order ID present in Shopify but absent in your processor export is a missing payment. This is slow to do by hand for busy stores. Fincile does the comparison for you and lists each missing payment with its order ID, amount and date."
  },
  {
    q: "Shopify says order is paid but money never arrived, what do I do?",
    a: "If Shopify shows an order as paid but the money never arrived in your bank, check: (1) Has the payout been initiated? Payouts can take 1-3 business days to arrive. (2) Is there a hold on your Shopify Payments account? New accounts sometimes have a reserve. (3) Did the charge actually succeed in Stripe? Log into Stripe and search for the order amount and date. (4) Was the payment made through a processor not connected to your bank (e.g., PayPal balance not auto-transferred)? If none of these explain it, you may have a missing payment. A Fincile audit lists every order like this."
  },
  {
    q: "How do I reconcile Shopify with PayPal?",
    a: "To reconcile Shopify with PayPal, export your Shopify orders filtered by 'PayPal' as the payment gateway, then download your PayPal transaction history for the same period. Match each order total to a PayPal transaction by order ID or amount and date. Watch for PayPal fees, partial refunds, and currency conversions that can cause small variances. With Fincile you upload the Shopify orders export and the PayPal activity export, and it does this matching for you."
  },
  {
    q: "What is Shopify payout reconciliation?",
    a: "Shopify payout reconciliation is the process of verifying that every Shopify order that shows as 'paid' corresponds to an actual charge in your payment processor (Stripe, PayPal, Klarna, etc.) and that the net payout you receive in your bank matches what you expect after fees, refunds, and adjustments. It catches missing payments, duplicate charges and refund gaps before they sit unnoticed in your books."
  },
  {
    q: "How often should I reconcile Shopify payouts?",
    a: "For most Shopify stores, monthly reconciliation is the minimum. High-volume stores ($100k+/month revenue) should reconcile weekly because payment errors compound quickly at scale. Monthly reconciliation misses errors that fall across payout cycles. With Fincile you can rerun an audit for any date range whenever you need, so issues surface in minutes instead of at month end."
  },
  {
    q: "Can I reconcile Shopify with QuickBooks or Xero?",
    a: "Fincile focuses on payment-level checks between Shopify and your gateways, such as Shopify Payments, Stripe and PayPal, to confirm that every order marked paid has a matching charge. For accounting integration with QuickBooks or Xero, you keep using your sync tool or accountant's process. Fincile tells you which orders to fix first."
  },
  {
    q: "Is this instead of A2X, Synder, or my accounting software?",
    a: "No. Fincile isn't a bookkeeping sync tool, it doesn't replace Xero, QuickBooks, or the app that posts your Shopify sales to your books. It's the audit layer that sits on top: it checks whether the underlying gateway data those tools rely on is actually correct in the first place. You run it alongside your existing accounting tools."
  },
];
