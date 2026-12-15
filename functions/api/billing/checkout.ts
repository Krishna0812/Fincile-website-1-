import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json, readJson } from "../../lib/http";
import { createCheckoutUrl } from "../../lib/dodo";
import { isCcPaidPlan, isPaidPlan, type CcPaidPlan, type PaidPlan } from "../../lib/plans";
import { canManage, closechaseEnabled, getEntitlements, getMembership } from "../../lib/org";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  const body = await readJson(request);
  // Older clients send only { plan }; that means Payments.
  const product = body?.product === "closechase" ? "closechase" : "payments";
  const plan = body?.plan;
  if (product === "closechase" && !closechaseEnabled(env)) return fail(404, "Not found");
  if (product === "payments" && !isPaidPlan(plan)) return fail(400, "Choose a plan: starter, growth or scale");
  if (product === "closechase" && !isCcPaidPlan(plan)) return fail(400, "Choose a plan: solo, pro or firm");

  const { orgId, role } = await getMembership(env, user);
  if (!canManage(role)) return fail(403, "Only the account owner or an admin can manage billing");
  const current = (await getEntitlements(env, orgId, user))[product];
  // A second checkout would start a second subscription and bill twice; plan changes go through support for now.
  // shortcut: manual plan changes, upgrade to Dodo's change-plan API once it is verified on a live account.
  if (current !== "free") return fail(409, "You already have a subscription. Email support@getfincile.com to change plans.");
  try {
    const checkoutUrl = await createCheckoutUrl(env, {
      userId: user.id, orgId, email: user.email, name: user.name, product, plan: plan as PaidPlan | CcPaidPlan,
    });
    return json({ checkoutUrl });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Checkout failed";
    return fail(503, message.startsWith("Billing is not configured") ? message : "Checkout is unavailable right now");
  }
};
