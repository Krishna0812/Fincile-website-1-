import type { Env } from "../../lib/env";
import { fail, json, readJson } from "../../lib/http";
import { createSession, sessionCookie, verifyPassword } from "../../lib/auth";
import { allow, clientIp } from "../../lib/ratelimit";
import { isUnconfirmed, sendCheckEmail } from "../../lib/email-check";

// Used when the email is unknown so the response time does not reveal which emails exist.
const DUMMY_HASH = "pbkdf2_sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = await readJson(request);
  if (!body) return fail(400, "Invalid JSON body");
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  // 20 tries per IP and 10 per email every 15 minutes.
  if (!(await allow(env, `login-ip:${clientIp(request)}`, 20, 900)) || !(await allow(env, `login-email:${email}`, 10, 900))) {
    return fail(429, "Too many sign-in attempts. Wait 15 minutes, or reset your password.");
  }
  const row = await env.DB.prepare("SELECT id, password_hash FROM users WHERE email = ?")
    .bind(email)
    .first<{ id: string; password_hash: string }>();
  const valid = await verifyPassword(password, row ? row.password_hash : DUMMY_HASH);
  if (!row || !valid) return fail(401, "Email or password is incorrect");
  if (await isUnconfirmed(env, row.id)) {
    // Right password but the email is not confirmed yet: send a fresh link (at most 3 an hour).
    if (await allow(env, `confirm-resend:${email}`, 3, 3600)) {
      await sendCheckEmail(env, { id: row.id, email }, row.password_hash, String(body.next || "")).catch((e) => console.error("check email failed", e));
    }
    return json({ error: "Confirm your email first. We sent a new link to your inbox.", confirm: true, email }, 403);
  }
  const { token, maxAge } = await createSession(env, row.id);
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(token, maxAge) });
};
