import type { Env } from "../../lib/env";
import { fail, json, readJson } from "../../lib/http";
import { createSession, hashPassword, sessionCookie } from "../../lib/auth";

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const body = await readJson(request);
  if (!body) return fail(400, "Invalid JSON body");
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const name = String(body.name || "").trim().slice(0, 120);
  if (!EMAIL.test(email) || email.length > 254) return fail(400, "Enter a valid email");
  if (password.length < 10 || password.length > 200) return fail(400, "Password must be 10 to 200 characters");

  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  try {
    await env.DB.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(id, email, name, passwordHash, new Date().toISOString())
      .run();
  } catch (error) {
    // Known limit: duplicate emails are reported, so the endpoint reveals whether an email has an account.
    if (error instanceof Error && /UNIQUE/i.test(error.message)) return fail(409, "An account with this email already exists");
    console.error("signup insert failed", error);
    return fail(500, "Could not create account. Try again.");
  }
  const { token, maxAge } = await createSession(env, id);
  return json({ ok: true }, 201, { "Set-Cookie": sessionCookie(token, maxAge) });
};
