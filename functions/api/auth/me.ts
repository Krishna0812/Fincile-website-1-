import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json } from "../../lib/http";
import { closechaseEnabled, getEntitlements, getOrgId } from "../../lib/org";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Not signed in");
  const entitlements = await getEntitlements(env, await getOrgId(env, user), user);
  // `user.plan` stays the Payments plan so older pages keep working.
  return json({ user: { ...user, plan: entitlements.payments }, entitlements, features: { closechase: closechaseEnabled(env) } });
};
