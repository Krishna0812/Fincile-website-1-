import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json, readJson } from "../../lib/http";
import { dodo, DodoError, dodoProductId } from "../../lib/dodo";
import { canManage, getMembership } from "../../lib/org";
import { isPaidPlanFor, type CcPaidPlan, type PaidPlan, type Product } from "../../lib/plans";

// Self-serve billing. The webhook, not this endpoint, changes plans in the database once Dodo confirms.
// Body: { product, action: "portal" | "cancel" | "resume" | "change", plan? }
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  const { orgId, role } = await getMembership(env, user);
  if (!canManage(role)) return fail(403, "Only the account owner or an admin can manage billing");
  const body = await readJson(request);
  const product: Product = body?.product === "closechase" ? "closechase" : "payments";
  const action = String(body?.action || "");
  const sub = await env.DB.prepare("SELECT dodo_subscription_id, dodo_customer_id, status, plan, cancel_at_period_end FROM subscriptions WHERE org_id = ? AND product = ?")
    .bind(orgId, product).first<{ dodo_subscription_id: string | null; dodo_customer_id: string | null; status: string; plan: string; cancel_at_period_end: number | null }>();
  if (!sub?.dodo_subscription_id) return fail(404, "No subscription found for this product");

  try {
    if (action === "portal") {
      if (!sub.dodo_customer_id) return fail(404, "No billing account found yet");
      const back = encodeURIComponent(`${env.WEBSITE_URL}/app/billing`);
      const r = await dodo<{ link?: string }>(env, "POST", `/customers/${encodeURIComponent(sub.dodo_customer_id)}/customer-portal/session?return_url=${back}`);
      if (!r.link) return fail(503, "Billing portal is unavailable right now");
      return json({ url: r.link });
    }
    if (action === "cancel" || action === "resume") {
      // Cancel at the end of the paid period, never immediately, so the customer keeps what they paid for.
      await dodo(env, "PATCH", `/subscriptions/${encodeURIComponent(sub.dodo_subscription_id)}`, { cancel_at_next_billing_date: action === "cancel" });
      await env.DB.prepare("UPDATE subscriptions SET cancel_at_period_end = ?, updated_at = ? WHERE org_id = ? AND product = ?")
        .bind(action === "cancel" ? 1 : 0, new Date().toISOString(), orgId, product).run();
      return json({ ok: true });
    }
    if (action === "change") {
      if (!isPaidPlanFor(product, body?.plan) || body?.plan === sub.plan) return fail(400, "Choose a different plan");
      const productId = dodoProductId(env, product, body!.plan as PaidPlan | CcPaidPlan);
      if (!productId) return fail(503, "Billing is not configured");
      // Dodo refuses a plan change while a cancel is scheduled. Picking a new paid plan means "keep paying",
      // so lift the scheduled cancel first.
      if (sub.cancel_at_period_end) {
        await dodo(env, "PATCH", `/subscriptions/${encodeURIComponent(sub.dodo_subscription_id)}`, { cancel_at_next_billing_date: false });
        await env.DB.prepare("UPDATE subscriptions SET cancel_at_period_end = 0, updated_at = ? WHERE org_id = ? AND product = ?")
          .bind(new Date().toISOString(), orgId, product).run();
      }
      try {
        await dodo(env, "POST", `/subscriptions/${encodeURIComponent(sub.dodo_subscription_id)}/change-plan`, {
          product_id: productId, quantity: 1, proration_billing_mode: "prorated_immediately",
        });
      } catch (error) {
        // The change failed: put the scheduled cancel back so the customer's plan still ends as they chose.
        if (sub.cancel_at_period_end) {
          await dodo(env, "PATCH", `/subscriptions/${encodeURIComponent(sub.dodo_subscription_id)}`, { cancel_at_next_billing_date: true }).catch(() => {});
          await env.DB.prepare("UPDATE subscriptions SET cancel_at_period_end = 1, updated_at = ? WHERE org_id = ? AND product = ?")
            .bind(new Date().toISOString(), orgId, product).run();
        }
        throw error;
      }
      return json({ ok: true, pending: true });
    }
    return fail(400, "Unknown action");
  } catch (error) {
    console.error("billing manage failed", action, error instanceof DodoError ? { status: error.status, code: error.code, detail: error.detail } : error);
    // Dodo said no to the request itself (not an outage): tell the customer why, with Dodo's code for support.
    if (error instanceof DodoError && error.status >= 400 && error.status < 500) return fail(409, rejectedMessage(action, error));
    // Never 502: Cloudflare swaps a 502 for its own error page, which hides this message.
    return fail(503, "Billing is unavailable right now. Try again or email support@getfincile.com.");
  }
};

const REJECTED: Record<string, string> = {
  INACTIVE_SUBSCRIPTION_PLAN_CHANGE_NOT_SUPPORTED: "Your plan can't be changed while it isn't active. Update your card first.",
  PENDING_PLAN_CHANGE_EXISTS: "A plan change is already in progress. Refresh this page in a minute.",
  PLAN_CHANGE_PAYMENT_IN_PROGRESS: "A plan change payment is in progress. Refresh this page in a minute.",
  PLAN_CHANGE_NOT_ALLOWED_FOR_SCHEDULED_CANCELLATION: "Your plan is set to end. Press Keep my plan, then pick the new plan.",
  PREVIOUS_PAYMENT_PENDING: "Your last payment is still processing. Try again in a few minutes.",
};

export function rejectedMessage(action: string, error: DodoError): string {
  if (error.code && REJECTED[error.code]) return REJECTED[error.code];
  const what = action === "change" ? "this plan change" : "this request";
  return `Dodo Payments did not accept ${what} (${error.code || `error ${error.status}`}). Try again or email support@getfincile.com.`;
}
