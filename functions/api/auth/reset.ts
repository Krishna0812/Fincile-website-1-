import type { Env } from "../../lib/env";
import { fail, json, readJson } from "../../lib/http";
import { hashPassword } from "../../lib/auth";
import { verifyToken } from "../../lib/tokens";

// Sets a new password and signs out every session of that user.
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = await readJson(request);
  const password = String(body?.password || "");
  if (password.length < 10 || password.length > 200) return fail(400, "Password must be 10 to 200 characters");
  const id = await verifyToken(env.UPLOAD_LINK_SECRET, "reset", String(body?.token || ""));
  const now = new Date().toISOString();
  // Claim the reset first, so a link can be used only once even under parallel requests.
  const claim = id
    ? await env.DB.prepare("UPDATE password_resets SET used_at = ? WHERE id = ? AND used_at IS NULL AND expires_at > ? RETURNING user_id").bind(now, id, now).first<{ user_id: string }>()
    : null;
  if (!claim) return fail(400, "This reset link is not valid. Request a new one.");
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(password), claim.user_id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(claim.user_id),
    // The reset link reached their inbox, so the email is confirmed too.
    env.DB.prepare("DELETE FROM unconfirmed_users WHERE user_id = ?").bind(claim.user_id),
    env.DB.prepare("DELETE FROM email_checks WHERE user_id = ?").bind(claim.user_id),
  ]);
  return json({ ok: true });
};
