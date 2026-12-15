// Links and plan wording used across the site, kept in one place.

// One plan covers both tools: the payout audit and Tieout (billed by Dodo Payments).
// Limits are enforced in functions/lib/plans.ts (PLAN_LIMITS and CC_LIMITS via TIEOUT_FOR_PLAN), so change both together.
export const PLANS = [
  { id: 'free', name: 'Free', monthly: 0, orders: 100, runs: '1 audit a month', clients: 1, tieout: ['1 collection a month', 'Secure upload link'], pitch: 'Try both tools before you pay.' },
  { id: 'starter', name: 'Starter', monthly: 29, orders: 500, runs: '4 audits a month', clients: 10, tieout: ['Email reminders', 'Monthly completion report'], pitch: 'For a small store or a solo bookkeeper.' },
  { id: 'growth', name: 'Growth', monthly: 59, orders: 2000, runs: 'Unlimited audits', clients: 30, tieout: ['Custom reminder days', 'Custom document types', 'CSV exports and printable reports'], pitch: 'For growing stores and practices.' },
  { id: 'scale', name: 'Scale', monthly: 99, orders: 8000, runs: 'Unlimited audits', clients: 75, tieout: ['Everything in Growth', 'Up to 5 team members with roles'], pitch: 'For high volume and small firms.' },
] as const;
export type PlanId = (typeof PLANS)[number]['id'];

// Public marketing switch for CloseChase. Keep false until the product is deployed and verified in production
// (CLOSECHASE_ENABLED=true on the server). While false, /closechase and its pricing are not routed, prerendered or listed.
export const CLOSECHASE_LAUNCHED = true;

// Tieout tiers, one per plan above (same name and price). id is the server's Tieout tier; plan is the plan to buy.
export const CC_PLANS = PLANS.map((p) => ({
  id: ({ free: 'free', starter: 'solo', growth: 'pro', scale: 'firm' } as const)[p.id],
  plan: p.id, name: p.name, monthly: p.monthly, clients: p.clients, pitch: p.pitch,
}));
export type CcPlanId = (typeof CC_PLANS)[number]['id'];
export const money = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);
export const PAID_PLANS_FROM = '$29/month';
export const PRICING_LINE = `Start free. One plan covers the payout audit and Tieout, from ${PAID_PLANS_FROM}.`;
export const TRIAL_LINE = 'Free plan, plus a 14-day free trial on paid plans.';

