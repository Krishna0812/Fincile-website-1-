import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json } from "../../lib/http";
import { createCheckoutUrl } from "../../lib/dodo";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  if (user.plan === "paid") return fail(409, "Already on the paid plan");
  try {
    const checkoutUrl = await createCheckoutUrl(env, { userId: user.id, email: user.email, name: user.name });
    return json({ checkoutUrl });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Checkout failed";
    return fail(503, message.startsWith("Billing is not configured") ? message : "Checkout is unavailable right now");
  }
};
