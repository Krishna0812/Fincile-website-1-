import type { Env } from "./env";
import type { WebUser } from "./auth";
import { isPaidPlanFor, type CcPlan, type Plan, type Product } from "./plans";

// Grace after a failed renewal (Dodo `subscription.on_hold`) before paid features stop.
export const GRACE_DAYS = 7;

export type SubscriptionRow = { product: Product; plan: string; status: string; grace_until: string | null };
export type Entitlements = { payments: Plan; closechase: CcPlan };

// Every user has exactly one organization for now. The id is derived from the user id, so creation is idempotent.
export async function getOrgId(env: Env, user: Pick<WebUser, "id" | "name">): Promise<string> {
  const row = await env.DB.prepare("SELECT org_id FROM memberships WHERE user_id = ? LIMIT 1").bind(user.id).first<{ org_id: string }>();
  if (row) return row.org_id;
  const orgId = `org_${user.id}`;
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO organizations (id, name, owner_user_id, created_at) VALUES (?, ?, ?, ?)").bind(orgId, user.name || "", user.id, now),
    env.DB.prepare("INSERT OR IGNORE INTO memberships (org_id, user_id, role, created_at) VALUES (?, ?, 'owner', ?)").bind(orgId, user.id, now),
  ]);
  return orgId;
}

// Pure: which plan a subscription row grants right now. Exported for tests.
export function effectivePlan(product: Product, row: SubscriptionRow | null | undefined, now = Date.now()): string {
  if (!row || !isPaidPlanFor(product, row.plan)) return "free";
  if (row.status === "active") return row.plan;
  if (row.status === "past_due" && row.grace_until && Date.parse(row.grace_until) > now) return row.plan;
  return "free";
}

// Server-side entitlements. Payments falls back to the legacy users.plan column when no subscription row exists.
export async function getEntitlements(env: Env, orgId: string, user: Pick<WebUser, "plan">): Promise<Entitlements> {
  const { results } = await env.DB.prepare("SELECT product, plan, status, grace_until FROM subscriptions WHERE org_id = ?").bind(orgId).all<SubscriptionRow>();
  const find = (p: Product) => results.find((r) => r.product === p);
  const paymentsRow = find("payments");
  return {
    payments: (paymentsRow ? effectivePlan("payments", paymentsRow) : user.plan) as Plan,
    closechase: effectivePlan("closechase", find("closechase")) as CcPlan,
  };
}

export function closechaseEnabled(env: Env): boolean {
  return env.CLOSECHASE_ENABLED === "true";
}
