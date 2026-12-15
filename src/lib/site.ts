// Links and plan wording used across the site, kept in one place.

// Payments are switched off: there is no checkout and no price. Every account gets the limits of
// OPEN_ACCESS in functions/lib/plans.ts for free; these rows only label those limits in the app.
export const PLANS = [
  { id: 'free', orders: 100, runs: '1 audit a month' },
  { id: 'starter', orders: 500, runs: '4 audits a month' },
  { id: 'growth', orders: 2000, runs: 'Unlimited audits' },
  { id: 'scale', orders: 8000, runs: 'Unlimited audits' },
] as const;
export type PlanId = (typeof PLANS)[number]['id'];

// Public marketing switch for CloseChase. Keep false until the product is deployed and verified in production
// (CLOSECHASE_ENABLED=true on the server). While false, /closechase and its pricing are not routed, prerendered or listed.
export const CLOSECHASE_LAUNCHED = true;

// Tieout limits by plan id (labels only; enforced in functions/lib/plans.ts CC_LIMITS).
export const CC_PLANS = [
  { id: 'free', clients: 1 },
  { id: 'solo', clients: 10 },
  { id: 'pro', clients: 30 },
  { id: 'firm', clients: 75 },
] as const;
export type CcPlanId = (typeof CC_PLANS)[number]['id'];
// What every Tieout account includes while payments are off. Must match CC_LIMITS[OPEN_ACCESS.closechase].
export const TIEOUT_INCLUDED = ['1 active client', '1 collection a month', 'A checklist of standard documents', 'One secure upload link per collection', 'Accept or reject each file with a note'];
export const FREE_LINE = 'Free to use. No card needed.';
