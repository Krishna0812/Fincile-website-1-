import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json, readJson } from "../../lib/http";
import { verifyToken } from "../../lib/tokens";
import { getEntitlements } from "../../lib/org";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  const id = await verifyToken(env.UPLOAD_LINK_SECRET, "invite", String((await readJson(request))?.token || ""));
  const invite = id
    ? await env.DB.prepare("SELECT id, org_id, email, role FROM team_invites WHERE id = ? AND accepted_at IS NULL AND expires_at > ?").bind(id, new Date().toISOString())
        .first<{ id: string; org_id: string; email: string; role: string }>()
    : null;
  if (!invite) return fail(404, "This invite is not valid. It may have expired or been cancelled.");
  if (invite.email !== user.email) return fail(403, `This invite is for ${invite.email}. Log in with that email to accept it.`);
  // Joining moves the person into the team's account; block it while they pay for their own, so nothing paid is hidden.
  const own = await getEntitlements(env, `org_${user.id}`, { plan: "free" });
  if (own.payments !== "free" || own.closechase !== "free") return fail(409, "Cancel your own paid plan before joining a team");
  await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO memberships (org_id, user_id, role, created_at) VALUES (?, ?, ?, ?)").bind(invite.org_id, user.id, invite.role, new Date().toISOString()),
    env.DB.prepare("UPDATE team_invites SET accepted_at = ? WHERE id = ?").bind(new Date().toISOString(), invite.id),
  ]);
  return json({ ok: true });
};
