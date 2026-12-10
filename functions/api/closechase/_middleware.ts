import type { Env } from "../../lib/env";
import type { CcData } from "../../lib/closechase";
import { getSessionUser } from "../../lib/auth";
import { fail } from "../../lib/http";
import { closechaseEnabled, getEntitlements, getMembership } from "../../lib/org";

// Every CloseChase route: feature flag, session, and the caller's org. Handlers read org only from here, never from input.
export const onRequest: PagesFunction<Env, string, CcData> = async ({ request, env, data, next }) => {
  if (!closechaseEnabled(env)) return fail(404, "Not found");
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  data.user = user;
  const m = await getMembership(env, user);
  data.orgId = m.orgId;
  data.role = m.role;
  data.plan = (await getEntitlements(env, data.orgId, user)).closechase;
  return next();
};
