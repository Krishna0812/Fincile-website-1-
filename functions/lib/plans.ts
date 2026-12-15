// Website plans. Limits are enforced server-side only; the UI reads PLAN_INFO from src/lib/plans.ts.
// One plan covers the payout audit and Tieout. Prices live in Dodo products and src/lib/site.ts.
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

export type CcLimits = {
  activeClients: number;
  cyclesPerMonth: number; // collections started per calendar month
  customDocTypes: boolean;
  reminders: boolean; // automated reminder emails
  customReminders: boolean; // change or pause the reminder schedule
  exports: boolean; // CSV and printable PDF reports
  seats: number; // people in the organization
};
export const CC_LIMITS: Record<CcPlan, CcLimits> = {
  free: { activeClients: 1, cyclesPerMonth: 1, customDocTypes: false, reminders: false, customReminders: false, exports: false, seats: 1 },
  solo: { activeClients: 10, cyclesPerMonth: Infinity, customDocTypes: false, reminders: true, customReminders: false, exports: false, seats: 1 },
  pro: { activeClients: 30, cyclesPerMonth: Infinity, customDocTypes: true, reminders: true, customReminders: true, exports: true, seats: 1 },
  firm: { activeClients: 75, cyclesPerMonth: Infinity, customDocTypes: true, reminders: true, customReminders: true, exports: true, seats: 5 },
};
export const DEFAULT_REMINDER_DAYS = [3, 7, 10];

export function isPaidPlanFor(product: Product, plan: unknown): boolean {
  return product === "payments" ? isPaidPlan(plan) : isCcPaidPlan(plan);
}

// One subscription (product "payments") unlocks both tools. Each paid plan maps to a Tieout tier.
export const TIEOUT_FOR_PLAN: Record<Plan, CcPlan> = { free: "free", starter: "solo", growth: "pro", scale: "firm" };
const CC_ORDER: CcPlan[] = ["free", "solo", "pro", "firm"];
export const higherCcPlan = (a: CcPlan, b: CcPlan): CcPlan => (CC_ORDER.indexOf(a) >= CC_ORDER.indexOf(b) ? a : b);
