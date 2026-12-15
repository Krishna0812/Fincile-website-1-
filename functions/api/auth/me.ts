import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json } from "../../lib/http";
import { canManage, closechaseEnabled, getBillingSummary, getEntitlements, getMembership } from "../../lib/org";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Not signed in");
  const { orgId, role } = await getMembership(env, user);
  const [entitlements, billing] = await Promise.all([getEntitlements(env, orgId, user), getBillingSummary(env, orgId, user)]);
  // `user.plan` stays the Payments plan so older pages keep working. `billing` drives the app-wide banner.
  return json({
    user: { ...user, plan: entitlements.payments, billing: { ...billing, canManage: canManage(role) } },
    entitlements, features: { closechase: closechaseEnabled(env) },
  });
};
