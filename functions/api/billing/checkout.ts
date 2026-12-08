import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json, readJson } from "../../lib/http";
import { createCheckoutUrl } from "../../lib/dodo";
import { ACCOUNTING_EXPORT, isPaidPlan } from "../../lib/plans";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  const body = await readJson(request);
  const plan = body?.plan;
  if (plan === ACCOUNTING_EXPORT) {
    if (user.accounting_export) return fail(409, "You already have the QuickBooks and Xero export.");
  } else {
    if (!isPaidPlan(plan)) return fail(400, "Choose a plan: starter, growth or scale");
    // A second checkout would start a second subscription and bill twice; plan changes go through support for now.
    // shortcut: manual plan changes, upgrade to Dodo's change-plan API once it is verified on a live account.
    if (user.plan !== "free") return fail(409, "You already have a subscription. Email support@getfincile.com to change plans.");
  }
  try {
    const checkoutUrl = await createCheckoutUrl(env, { userId: user.id, email: user.email, name: user.name, plan });
    return json({ checkoutUrl });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Checkout failed";
    return fail(503, message.startsWith("Billing is not configured") ? message : "Checkout is unavailable right now");
  }
};
