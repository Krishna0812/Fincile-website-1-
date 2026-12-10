import type { Env } from "../../../lib/env";
import { getSessionUser } from "../../../lib/auth";
import { fail, json } from "../../../lib/http";
import { canManage, getMembership } from "../../../lib/org";

export const onRequestDelete: PagesFunction<Env, "id"> = async ({ request, env, params }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  const { orgId, role } = await getMembership(env, user);
  if (!canManage(role)) return fail(403, "Only the account owner or an admin can cancel invites");
  const r = await env.DB.prepare("DELETE FROM team_invites WHERE id = ? AND org_id = ? AND accepted_at IS NULL").bind(String(params.id), orgId).run();
  return r.meta.changes ? json({ ok: true }) : fail(404, "Not found");
};
