import type { Env } from "./env";
import type { WebUser } from "./auth";
import { OPEN_ACCESS, type CcPlan, type Plan } from "./plans";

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

// Server-side entitlements. Payments are switched off, so every organization gets OPEN_ACCESS.
export async function getEntitlements(): Promise<Entitlements> {
  return { ...OPEN_ACCESS };
}

export function closechaseEnabled(env: Env): boolean {
  return env.CLOSECHASE_ENABLED === "true";
}
