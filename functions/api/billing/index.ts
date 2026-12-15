import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json } from "../../lib/http";
import { dodo } from "../../lib/dodo";
import { periodFrom } from "../../lib/billing-state";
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
  await backfillPeriod(env, orgId);
  return json({
    summary: await getBillingSummary(env, orgId, user),
    entitlements: await getEntitlements(env, orgId, user),
    subscriptions: subs.results,
    payments: payments.results,
    features: { closechase: closechaseEnabled(env) },
  });
};

/**
 * Subscriptions made before renewal dates were stored have no billing_periods row.
 * Read the dates from Dodo once so the page can show them. Best effort: never blocks the page.
 */
async function backfillPeriod(env: Env, orgId: string): Promise<void> {
  try {
    const row = await env.DB.prepare(
      `SELECT s.dodo_subscription_id AS id FROM subscriptions s
       LEFT JOIN billing_periods p ON p.org_id = s.org_id AND p.product = s.product
       WHERE s.org_id = ? AND s.product = 'payments' AND s.dodo_subscription_id IS NOT NULL AND p.org_id IS NULL`
    ).bind(orgId).first<{ id: string }>();
    if (!row) return;
    const sub = await dodo<{ next_billing_date?: string; created_at?: string; trial_period_days?: number }>(env, "GET", `/subscriptions/${encodeURIComponent(row.id)}`);
    const period = periodFrom(sub);
    await env.DB.prepare("INSERT OR IGNORE INTO billing_periods (org_id, product, current_period_end, trial_ends_at, updated_at) VALUES (?, 'payments', ?, ?, ?)")
      .bind(orgId, period.currentPeriodEnd, period.trialEndsAt, new Date().toISOString()).run();
  } catch (error) {
    console.error("billing period backfill skipped", error);
  }
}
