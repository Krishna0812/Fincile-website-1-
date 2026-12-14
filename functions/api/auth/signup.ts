import type { Env } from "../../lib/env";
import { fail, json, readJson } from "../../lib/http";
import { hashPassword } from "../../lib/auth";
import { allow, clientIp } from "../../lib/ratelimit";
import { isDisposable, isUnconfirmed, sendCheckEmail } from "../../lib/email-check";

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

// Creates the account but no session. The person signs in by clicking the link we email them.
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = await readJson(request);
  if (!body) return fail(400, "Invalid JSON body");
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const name = String(body.name || "").trim().slice(0, 120);
  if (!EMAIL.test(email) || email.length > 254) return fail(400, "Enter a valid email");
  if (isDisposable(email)) return fail(400, "Use a work or personal email. Throwaway inboxes are not accepted.");
  if (password.length < 10 || password.length > 200) return fail(400, "Password must be 10 to 200 characters");
  if (!(await allow(env, `signup-ip:${clientIp(request)}`, 10, 3600)) || !(await allow(env, `signup-email:${email}`, 3, 3600))) {
    return fail(429, "Too many sign-up attempts. Try again in an hour.");
  }

  const passwordHash = await hashPassword(password);
  const sent = json({ ok: true, confirm: true, email }, 202);
  const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first<{ id: string }>();
  if (existing) {
    // Known limit: confirmed emails are reported, so the endpoint reveals whether an email has an account.
    if (!(await isUnconfirmed(env, existing.id))) return fail(409, "An account with this email already exists");
    try {
      await sendCheckEmail(env, { id: existing.id, email }, passwordHash, String(body.next || ""));
    } catch (e) {
      console.error("check email failed", e);
      return fail(500, "We could not send the email. Try again.");
    }
    return sent;
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, email, name, passwordHash, now),
      env.DB.prepare("INSERT INTO unconfirmed_users (user_id, created_at) VALUES (?, ?)").bind(id, now),
    ]);
  } catch (error) {
    if (error instanceof Error && /UNIQUE/i.test(error.message)) return fail(409, "An account with this email already exists");
    console.error("signup insert failed", error);
    return fail(500, "Could not create account. Try again.");
  }
  try {
    await sendCheckEmail(env, { id, email }, passwordHash, String(body.next || ""));
  } catch (e) {
    console.error("check email failed", e);
    return fail(500, "Your account is made, but we could not send the email. Sign up again with the same email to resend it.");
  }
  return sent;
};
