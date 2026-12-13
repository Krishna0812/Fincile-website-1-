---
title: How to Reconcile Shopify With More Than One Payment Gateway
seoTitle: Reconcile Shopify With Multiple Payment Gateways
slug: shopify-multiple-payment-gateways-reconciliation
date: 2026-12-13
description: Shopify Payments, PayPal, Stripe and Klarna each pay you on their own schedule. How to check every Shopify order against the right gateway in one pass.
---

Most Shopify stores take money through more than one gateway. A typical store has Shopify Payments for cards, PayPal for buyers who prefer it, and maybe Klarna or Afterpay for pay later. Each one pays you on its own schedule, takes its own fees and sends its own report.

That makes reconciliation harder. Your Shopify orders live in one list. The money lives in three or four. This guide shows how to check them all without losing track of which order went where.

## Why more gateways means more mismatches

Every gateway adds its own ways for money to go missing:

- **Different payout timing.** Shopify Payments, PayPal and Klarna each settle on their own schedule. One day of sales can land in your bank as several deposits on different days.
- **Different fees.** Card fees, PayPal fees and pay-later fees all differ. A flat fee guess in a spreadsheet will be wrong for some orders.
- **Different IDs.** Each gateway uses its own transaction ID. Some reports show the Shopify order number. Some don't.
- **Different refund paths.** A refund can be issued in Shopify but fail or lag in the gateway, or the other way round.

If you only check one gateway, the others go unchecked. A missing PayPal payment won't show up in a Shopify Payments payout report.

## Step 1: Split your Shopify orders by gateway

Export your Shopify orders for the period as a CSV. The payment method column tells you which gateway took each order. Count how many orders went through each one. This is your checklist: every paid order should appear in exactly one gateway report.

## Step 2: Export one report per gateway for the same period

Download the transaction report from each gateway for the same dates:

- **Shopify Payments:** the payout transactions export from the Payouts page in Shopify admin.
- **PayPal:** the activity download for your business account.
- **Stripe:** the payments or balance export from your Stripe dashboard.
- **Klarna, Afterpay and others:** the settlement report from the provider's merchant portal.

Add a day or two on each side of your date range. Late settlements and timezone gaps are common, and you don't want them to show as false missing payments.

## Step 3: Match each order to its own gateway

For each paid order, look for its charge in the report for the gateway it used. Match on order number or transaction ID first. Use amount and date only as a backup, because two orders can share the same amount.

Then look for these exceptions:

- **Missing payment:** the order is marked paid, but no charge exists in its gateway report.
- **Duplicate charge:** the same order has two successful charges.
- **Refund gap:** a refund shows in Shopify but not in the gateway, or with a different amount.
- **No report at all:** orders paid through a gateway you forgot to export. These are easy to miss.

## Step 4: Explain each exception before you fix it

Not every exception is an error. Some will be timing, like a charge that settles the next day. Some will be manual payments, like a bank transfer you marked paid by hand. Write down the reason for each one. Only the ones with no reason need action.

## Doing it in one pass with Fincile

Doing this by hand means one spreadsheet per gateway and a lot of lookups. [Fincile](/) does it in one audit. You upload your Shopify orders export and up to 5 payout files, one per gateway. Fincile works out which gateway each file came from, matches every order to the right one, and lists missing payments, duplicate charges and refund gaps. If you leave out a gateway your orders used, it tells you which orders had no file to check against.

Fincile only reads the CSV files you upload. Nothing connects to your store, and it doesn't change your books. You can [start with a free audit](/pricing).

## Related guides

- [How to reconcile Shopify payouts, step by step](/blog/reconcile-shopify-payouts)
- [Shopify and PayPal reconciliation](/blog/shopify-paypal-reconciliation)
- [Shopify, Klarna and Afterpay reconciliation](/blog/shopify-bnpl-reconciliation)
- [A month-end Shopify reconciliation checklist](/blog/shopify-reconciliation-checklist)
