import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json } from "../../lib/http";
import { dodo } from "../../lib/dodo";
import { canManage, getMembership } from "../../lib/org";
import { applySubscription, type DodoSubscription } from "../../lib/billing-apply";

// Called by the billing page when the customer comes back from checkout, so the new plan shows
// at once instead of waiting for the webhook. Reads the subscription from Dodo (the source of truth),
// checks it belongs to the caller, then stores it the same way the webhook does.
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  const { orgId, role } = await getMembership(env, user);
  if (!canManage(role)) return fail(403, "Only the account owner or an admin can manage billing");
  const id = new URL(request.url).searchParams.get("subscription_id") || "";
  if (!/^sub_[A-Za-z0-9]{6,64}$/.test(id)) return fail(400, "Missing subscription id");

  let sub: DodoSubscription;
  try {
    sub = await dodo<DodoSubscription>(env, "GET", `/subscriptions/${encodeURIComponent(id)}`);
  } catch (error) {
    console.error("billing sync read failed", error);
    return fail(502, "Could not reach the payment provider. Your plan will update shortly.");
  }
  // Only the account that bought it may apply it: org in the checkout metadata, or the buyer's own id or email.
  const meta = sub.metadata ?? {};
  const mine = meta.org_id === orgId || meta.website_user_id === user.id || sub.customer?.email?.toLowerCase() === user.email.toLowerCase();
  if (!mine) return fail(404, "Subscription not found");
  const result = await applySubscription(env, { userId: user.id, orgId }, "subscription.updated", { ...sub, subscription_id: sub.subscription_id || id });
  return json({ ok: true, result, status: sub.status ?? null });
};
