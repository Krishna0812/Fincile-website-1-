// Links and plan wording used across the site, kept in one place.

// Website plans (billed by Dodo Payments). Prices are whole dollars, at least
// 20% below the cheapest competitor at the same order volume; see docs/PRICING_RESEARCH.md. Limits are
// enforced in functions/lib/plans.ts, so change both together.
export const PLANS = [
  { id: 'free', name: 'Free audit', monthly: 0, orders: 100, runs: '1 audit a month', pitch: 'See real exceptions before you pay.' },
  { id: 'starter', name: 'Starter', monthly: 28, orders: 500, runs: '4 audits a month', pitch: 'A reliable regular check without spreadsheets.' },
  { id: 'growth', name: 'Growth', monthly: 44, orders: 2000, runs: 'Unlimited audits', pitch: 'Weekly checks for growing stores.' },
  { id: 'scale', name: 'Scale', monthly: 89, orders: 8000, runs: 'Unlimited audits', pitch: 'High volume, where one missed settlement costs thousands.' },
] as const;
export type PlanId = (typeof PLANS)[number]['id'];

// Public marketing switch for CloseChase. Keep false until the product is deployed and verified in production
// (CLOSECHASE_ENABLED=true on the server). While false, /closechase and its pricing are not routed, prerendered or listed.
export const CLOSECHASE_LAUNCHED = true;

// CloseChase plans (in-app only while the product is behind its feature flag). Limits: functions/lib/plans.ts CC_LIMITS.
export const CC_PLANS = [
  { id: 'free', name: 'Free', monthly: 0, clients: 1, pitch: 'Basic document tracking for one client.' },
  { id: 'solo', name: 'Solo', monthly: 29, clients: 10, pitch: 'For independent bookkeepers.' },
  { id: 'pro', name: 'Pro', monthly: 59, clients: 30, pitch: 'Custom document types for growing practices.' },
  { id: 'firm', name: 'Firm', monthly: 99, clients: 75, pitch: 'For small firms and agencies.' },
] as const;
export type CcPlanId = (typeof CC_PLANS)[number]['id'];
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
export const PRICING_LINE = `Start with a free audit. Paid plans from ${PAID_PLANS_FROM}.`;
export const TRIAL_LINE = 'Free audit plan, plus a 14-day free trial on paid plans.';

