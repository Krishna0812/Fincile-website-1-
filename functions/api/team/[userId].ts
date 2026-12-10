import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json } from "../../lib/http";
import { canManage, getMembership } from "../../lib/org";

// Removes a person from the team. The owner cannot be removed. Their own account and data are untouched.
export const onRequestDelete: PagesFunction<Env, "userId"> = async ({ request, env, params }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  const { orgId, role } = await getMembership(env, user);
  const target = String(params.userId);
  if (!canManage(role) && target !== user.id) return fail(403, "Only the account owner or an admin can remove people");
  const r = await env.DB.prepare("DELETE FROM memberships WHERE org_id = ? AND user_id = ? AND role != 'owner'").bind(orgId, target).run();
  if (!r.meta.changes) return fail(404, "Not found");
  return json({ ok: true });
};
