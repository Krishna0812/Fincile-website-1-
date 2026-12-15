import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json } from "../../lib/http";
import { canManage, closechaseEnabled, getBillingSummary, getEntitlements, getMembership } from "../../lib/org";

// Plans, subscription state and payment history for the caller's organization.
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  const { orgId, role } = await getMembership(env, user);
  if (!canManage(role)) return fail(403, "Only the account owner or an admin can see billing");
  const [subs, payments] = await env.DB.batch([
    env.DB.prepare("SELECT product, plan, status, cancel_at_period_end, grace_until, updated_at, dodo_customer_id IS NOT NULL AS has_customer FROM subscriptions WHERE org_id = ?").bind(orgId),
    env.DB.prepare("SELECT id, product, kind, status, amount_cents, currency, created_at FROM billing_payments WHERE org_id = ? ORDER BY created_at DESC LIMIT 100").bind(orgId),
  ]);
  return json({
    summary: await getBillingSummary(env, orgId, user),
    entitlements: await getEntitlements(env, orgId, user),
    subscriptions: subs.results,
    payments: payments.results,
    features: { closechase: closechaseEnabled(env) },
  });
};
