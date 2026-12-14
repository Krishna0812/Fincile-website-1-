import type { Env } from "../../../lib/env";
import { createSession, sessionCookie } from "../../../lib/auth";
import { STATE_COOKIE, parseIdToken, readState, redirectUri } from "../../../lib/google";

const UNUSABLE_PASSWORD = "!google"; // verifyPassword rejects it; the person can set one with "Forgot password".

function go(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  headers.append("Set-Cookie", `${STATE_COOKIE}=; Path=/api/auth/google; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers });
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const failed = "/login?error=google";
  const params = new URL(request.url).searchParams;
  const saved = readState(request);
  const code = params.get("code");
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !saved || !code || params.get("state") !== saved.state) return go(failed);

  // GOOGLE_TOKEN_URL only exists so local tests can point at a fake server.
  const res = await fetch(env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(request), grant_type: "authorization_code",
    }),
  });
  const id = res.ok ? parseIdToken(String(((await res.json()) as { id_token?: string }).id_token || ""), env.GOOGLE_CLIENT_ID) : null;
  if (!id) {
    console.error("google token exchange failed", res.status);
    return go(failed);
  }

  const now = new Date().toISOString();
  let userId = (await env.DB.prepare("SELECT user_id FROM google_logins WHERE sub = ?").bind(id.sub).first<{ user_id: string }>())?.user_id;
  if (!userId) {
    const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(id.email).first<{ id: string }>();
    if (existing) {
      userId = existing.id;
      const pending = await env.DB.prepare("SELECT 1 FROM unconfirmed_users WHERE user_id = ?").bind(userId).first();
      await env.DB.batch([
        env.DB.prepare("INSERT OR IGNORE INTO google_logins (sub, user_id, created_at) VALUES (?, ?, ?)").bind(id.sub, userId, now),
        // Google proved the email. If it was never confirmed, the password may be a stranger's, so drop it.
        ...(pending
          ? [
              env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(UNUSABLE_PASSWORD, userId),
              env.DB.prepare("DELETE FROM unconfirmed_users WHERE user_id = ?").bind(userId),
              env.DB.prepare("DELETE FROM email_checks WHERE user_id = ?").bind(userId),
              env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId),
            ]
          : []),
      ]);
    } else {
      userId = crypto.randomUUID();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)").bind(userId, id.email, id.name, UNUSABLE_PASSWORD, now),
        env.DB.prepare("INSERT INTO google_logins (sub, user_id, created_at) VALUES (?, ?, ?)").bind(id.sub, userId, now),
      ]);
    }
  }
  const { token, maxAge } = await createSession(env, userId);
  return go(saved.next, [sessionCookie(token, maxAge)]);
};
