// Links and plan wording used across the site, kept in one place.

// Website plans (billed by Dodo Payments). Prices are 20% below the cheapest
// competitor at the same order volume; see docs/PRICING_RESEARCH.md. Limits are
// enforced in functions/lib/plans.ts, so change both together.
export const PLANS = [
  { id: 'free', name: 'Free audit', monthly: 0, orders: 100, runs: '1 audit a month', pitch: 'See real exceptions before you pay.' },
  { id: 'starter', name: 'Starter', monthly: 28, orders: 500, runs: '4 audits a month', pitch: 'A reliable regular check without spreadsheets.' },
  { id: 'growth', name: 'Growth', monthly: 44.8, orders: 2000, runs: 'Unlimited audits', pitch: 'Weekly checks for growing stores.' },
  { id: 'scale', name: 'Scale', monthly: 89.6, orders: 8000, runs: 'Unlimited audits', pitch: 'High volume, where one missed settlement costs thousands.' },
] as const;
export type PlanId = (typeof PLANS)[number]['id'];
export const money = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);
export const PAID_PLANS_FROM = '$28/month';
// Competitor monthly list prices at each plan's order volume, checked in Chrome on 2026-12-07.
export const COMPETITORS = {
  checked: '7 December 2026',
  rows: [
    { plan: 'starter', orders: 500, a2x: 49, synder: 65, linkMyBooks: 35 },
    { plan: 'growth', orders: 2000, a2x: 85, synder: 129, linkMyBooks: 56 },
    { plan: 'scale', orders: 8000, a2x: 169, synder: 299, linkMyBooks: 112 },
  ],
} as const;
// Add-on: QuickBooks and Xero payout journal export. Priced 20% below the lowest
// price Taxomate lists for its 200-order Starter plan ($16/month billed yearly;
// $19 billed monthly), checked on 2026-12-08. Billed by its own Dodo product.
export const ACCOUNTING_EXPORT = {
  id: 'accounting_export',
  name: 'QuickBooks and Xero export',
  monthly: 12.8,
  competitor: { name: 'Taxomate Starter', orders: 200, monthly: 16, monthlyBilledMonthly: 19, checked: '8 December 2026' },
} as const;
export const PRICING_LINE = `Start with a free audit. Paid plans from ${PAID_PLANS_FROM}.`;
export const TRIAL_LINE = 'Free audit plan, plus a 14-day free trial on paid plans.';

