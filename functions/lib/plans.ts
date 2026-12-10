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

export const isPaidPlan = (p: unknown): p is PaidPlan => PAID_PLANS.includes(p as PaidPlan);

export function maxRowsFor(plan: Plan): number {
  return PLAN_LIMITS[plan].maxRows;
}

export function monthStartIso(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

// ===== Products. Each product is bought on its own; entitlements are read server-side (functions/lib/org.ts). =====
export const PRODUCTS = ["payments", "closechase"] as const;
export type Product = (typeof PRODUCTS)[number];
export const isProduct = (p: unknown): p is Product => PRODUCTS.includes(p as Product);

// CloseChase plans. Prices live in Dodo products and src/lib/site.ts; limits are enforced here only.
export const CC_PAID_PLANS = ["solo", "pro", "firm"] as const;
export type CcPaidPlan = (typeof CC_PAID_PLANS)[number];
export type CcPlan = "free" | CcPaidPlan;
export const isCcPaidPlan = (p: unknown): p is CcPaidPlan => CC_PAID_PLANS.includes(p as CcPaidPlan);

export const CC_LIMITS: Record<CcPlan, { activeClients: number; customDocTypes: boolean }> = {
  free: { activeClients: 1, customDocTypes: false },
  solo: { activeClients: 10, customDocTypes: false },
  pro: { activeClients: 30, customDocTypes: true },
  firm: { activeClients: 75, customDocTypes: true },
};

export function isPaidPlanFor(product: Product, plan: unknown): boolean {
  return product === "payments" ? isPaidPlan(plan) : isCcPaidPlan(plan);
}
