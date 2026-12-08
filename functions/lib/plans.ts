// Website plans. Limits are enforced server-side only; the UI reads PLAN_INFO from src/lib/plans.ts.
// Prices are 20% below the cheapest competitor at the same order volume (see docs/PRICING_RESEARCH.md).
export const PAID_PLANS = ["starter", "growth", "scale"] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];
export type Plan = "free" | PaidPlan;

export const PLAN_LIMITS: Record<Plan, { maxRows: number; runsPerMonth: number }> = {
  free: { maxRows: 100, runsPerMonth: 1 },
  starter: { maxRows: 500, runsPerMonth: 4 },
  growth: { maxRows: 2_000, runsPerMonth: Infinity },
  scale: { maxRows: 8_000, runsPerMonth: Infinity },
};

// Add-on sold as its own Dodo subscription, on top of any plan (free included).
export const ACCOUNTING_EXPORT = "accounting_export" as const;

export const isPaidPlan = (p: unknown): p is PaidPlan => PAID_PLANS.includes(p as PaidPlan);

export function maxRowsFor(plan: Plan): number {
  return PLAN_LIMITS[plan].maxRows;
}

export function monthStartIso(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}
