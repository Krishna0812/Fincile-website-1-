import type { Env } from "./env";
import type { WebUser } from "./auth";
import { billingSummary, type BillingSummary } from "./billing-state";
import { higherCcPlan, isPaidPlanFor, TIEOUT_FOR_PLAN, type CcPlan, type Plan, type Product } from "./plans";

// Grace after a failed renewal (Dodo `subscription.on_hold`) before paid features stop.
export const GRACE_DAYS = 7;

export type SubscriptionRow = { product: Product; plan: string; status: string; grace_until: string | null };
export type Entitlements = { payments: Plan; closechase: CcPlan };

export type Role = "owner" | "admin" | "member";

// Each user owns one organization (id derived from the user id, so creation is idempotent).
// A user who joined a team works in that team's organization instead of their own.
export async function getMembership(env: Env, user: Pick<WebUser, "id" | "name">): Promise<{ orgId: string; role: Role }> {
  const row = await env.DB.prepare(
    "SELECT org_id, role FROM memberships WHERE user_id = ? ORDER BY role = 'owner', created_at DESC LIMIT 1"
  ).bind(user.id).first<{ org_id: string; role: Role }>();
  if (row) return { orgId: row.org_id, role: row.role };
  const orgId = `org_${user.id}`;
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO organizations (id, name, owner_user_id, created_at) VALUES (?, ?, ?, ?)").bind(orgId, user.name || "", user.id, now),
    env.DB.prepare("INSERT OR IGNORE INTO memberships (org_id, user_id, role, created_at) VALUES (?, ?, 'owner', ?)").bind(orgId, user.id, now),
  ]);
  return { orgId, role: "owner" };
}

export async function getOrgId(env: Env, user: Pick<WebUser, "id" | "name">): Promise<string> {
  return (await getMembership(env, user)).orgId;
}

export const canManage = (role: Role) => role === "owner" || role === "admin";

// Pure: which plan a subscription row grants right now. Exported for tests.
export function effectivePlan(product: Product, row: SubscriptionRow | null | undefined, now = Date.now()): string {
  if (!row || !isPaidPlanFor(product, row.plan)) return "free";
  if (row.status === "active") return row.plan;
  // past_due: payment failed, inside the grace period. cancelled: keeps the time already paid for.
  if ((row.status === "past_due" || row.status === "cancelled") && row.grace_until && Date.parse(row.grace_until) > now) return row.plan;
  return "free";
}

// Server-side entitlements. One plan (the "payments" row) covers both tools; Tieout follows it.
// A legacy Tieout-only row still counts, so nobody who paid for it loses access.
// Payments falls back to the legacy users.plan column when no subscription row exists.
export async function getEntitlements(env: Env, orgId: string, user: Pick<WebUser, "plan">): Promise<Entitlements> {
  const { results } = await env.DB.prepare("SELECT product, plan, status, grace_until FROM subscriptions WHERE org_id = ?").bind(orgId).all<SubscriptionRow>();
  const find = (p: Product) => results.find((r) => r.product === p);
  const paymentsRow = find("payments");
  const payments = (paymentsRow ? effectivePlan("payments", paymentsRow) : user.plan) as Plan;
  const legacyTieout = effectivePlan("closechase", find("closechase")) as CcPlan;
  return { payments, closechase: higherCcPlan(TIEOUT_FOR_PLAN[payments] ?? "free", legacyTieout) };
}

export function closechaseEnabled(env: Env): boolean {
  return env.CLOSECHASE_ENABLED === "true";
}

/** The org's one-plan billing state, for the billing page and the app-wide banner. */
export async function getBillingSummary(env: Env, orgId: string, user: Pick<WebUser, "plan">): Promise<BillingSummary> {
  const [sub, period] = await Promise.all([
    env.DB.prepare("SELECT plan, status, cancel_at_period_end, grace_until FROM subscriptions WHERE org_id = ? AND product = 'payments'").bind(orgId)
      .first<{ plan: string; status: string; cancel_at_period_end: number; grace_until: string | null }>(),
    loadPeriod(env, orgId),
  ]);
  const plan = sub ? effectivePlan("payments", { product: "payments", ...sub }) : user.plan;
  // Accounts from before subscriptions existed: users.plan only, shown as active with no dates.
  if (!sub && plan !== "free") return { state: "active", plan, date: null };
  return billingSummary(sub, period, plan);
}

/** Period dates, or null if the billing_periods table is not there yet. */
async function loadPeriod(env: Env, orgId: string) {
  try {
    return await env.DB.prepare("SELECT current_period_end, trial_ends_at FROM billing_periods WHERE org_id = ? AND product = 'payments'").bind(orgId)
      .first<{ current_period_end: string | null; trial_ends_at: string | null }>();
  } catch {
    return null;
  }
}
