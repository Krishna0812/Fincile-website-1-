import type { Env } from "../../lib/env";
import { fail, json, readJson } from "../../lib/http";
import { createSession, sessionCookie } from "../../lib/auth";
import { verifyToken } from "../../lib/tokens";

// Confirms the email from the link, keeps the password chosen with that link, and signs the person in.
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const id = await verifyToken(env.UPLOAD_LINK_SECRET, "verify", String((await readJson(request))?.token || ""));
  const now = new Date().toISOString();
  // Claim the link first, so it works only once even under parallel requests.
  const link = id
    ? await env.DB.prepare("UPDATE email_checks SET used_at = ? WHERE id = ? AND used_at IS NULL AND expires_at > ? RETURNING user_id, password_hash, next_path")
        .bind(now, id, now).first<{ user_id: string; password_hash: string; next_path: string }>()
    : null;
  if (!link) return fail(400, "This link is not valid or has expired. Sign up again with the same email to get a new one.");
  const pending = await env.DB.prepare("SELECT 1 FROM unconfirmed_users WHERE user_id = ?").bind(link.user_id).first();
  if (!pending) return fail(400, "This email is already confirmed. Log in instead.");
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(link.password_hash, link.user_id),
    env.DB.prepare("DELETE FROM unconfirmed_users WHERE user_id = ?").bind(link.user_id),
    env.DB.prepare("DELETE FROM email_checks WHERE user_id = ?").bind(link.user_id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(link.user_id),
  ]);
  const { token, maxAge } = await createSession(env, link.user_id);
  return json({ ok: true, next: link.next_path }, 200, { "Set-Cookie": sessionCookie(token, maxAge) });
};
