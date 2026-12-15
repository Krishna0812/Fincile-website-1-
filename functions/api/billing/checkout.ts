import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json, readJson } from "../../lib/http";
import { createCheckoutUrl } from "../../lib/dodo";
import { isPaidPlan } from "../../lib/plans";
import { canManage, getEntitlements, getMembership } from "../../lib/org";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  const body = await readJson(request);
  // One plan covers both tools, so checkout always sells the "payments" product.
  const product = "payments" as const;
  const plan = body?.plan;
  if (!isPaidPlan(plan)) return fail(400, "Choose a plan: starter, growth or scale");

  const { orgId, role } = await getMembership(env, user);
  if (!canManage(role)) return fail(403, "Only the account owner or an admin can manage billing");
  const current = (await getEntitlements(env, orgId, user))[product];
  // A second checkout would start a second subscription and bill twice; plan changes go through support for now.
  // shortcut: manual plan changes, upgrade to Dodo's change-plan API once it is verified on a live account.
  if (current !== "free") return fail(409, "You already have a plan. Change it on the Billing page.");
  try {
    const checkoutUrl = await createCheckoutUrl(env, {
      userId: user.id, orgId, email: user.email, name: user.name, product, plan,
    });
    return json({ checkoutUrl });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Checkout failed";
    return fail(503, message.startsWith("Billing is not configured") ? message : "Checkout is unavailable right now");
  }
};
