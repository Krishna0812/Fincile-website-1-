import type { Env } from "../../lib/env";
import { fail, json, readJson } from "../../lib/http";
import { allow, clientIp } from "../../lib/ratelimit";
import { randomId, signToken } from "../../lib/tokens";
import { sendEmail } from "../../lib/email";

// Always answers the same way, so it does not reveal whether an email has an account.
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await allow(env, `reset:${clientIp(request)}`, 5, 3600))) return fail(429, "Too many requests. Try again in an hour.");
  const email = String((await readJson(request))?.email || "").trim().toLowerCase().slice(0, 254);
  const done = json({ ok: true, message: "If an account uses this email, a reset link is on its way." });
  const user = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first<{ id: string }>();
  if (!user || !env.UPLOAD_LINK_SECRET || !env.WEBSITE_URL) return done;
  const id = randomId();
  const now = new Date();
  await env.DB.prepare("INSERT INTO password_resets (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .bind(id, user.id, new Date(now.getTime() + 3_600_000).toISOString(), now.toISOString()).run();
  const url = `${env.WEBSITE_URL}/reset?token=${await signToken(env.UPLOAD_LINK_SECRET, "reset", id)}`;
  await sendEmail(env, {
    to: email,
    subject: "Reset your Fincile password",
    text: `Someone asked to reset the password for this Fincile account.\n\nSet a new password here within 1 hour:\n${url}\n\nIf this was not you, ignore this email. Your password stays the same.`,
  }).catch((e) => console.error("reset email failed", e));
  return done;
};
