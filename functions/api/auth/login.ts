import type { Env } from "../../lib/env";
import { fail, json, readJson } from "../../lib/http";
import { createSession, sessionCookie, verifyPassword } from "../../lib/auth";

// Used when the email is unknown so the response time does not reveal which emails exist.
const DUMMY_HASH = "pbkdf2_sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = await readJson(request);
  if (!body) return fail(400, "Invalid JSON body");
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const row = await env.DB.prepare("SELECT id, password_hash FROM users WHERE email = ?")
    .bind(email)
    .first<{ id: string; password_hash: string }>();
  const valid = await verifyPassword(password, row ? row.password_hash : DUMMY_HASH);
  if (!row || !valid) return fail(401, "Email or password is incorrect");
  const { token, maxAge } = await createSession(env, row.id);
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(token, maxAge) });
};
