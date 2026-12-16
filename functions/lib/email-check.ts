import type { Env } from "./env";
import { DISPOSABLE_DOMAINS } from "./disposable-domains";
import { randomId, signToken } from "./tokens";
import { sendEmail } from "./email";

let blocked: Set<string> | null = null;

/** True when the email's domain, or a parent domain, is a known throwaway inbox. */
export function isDisposable(email: string): boolean {
  blocked ??= new Set(DISPOSABLE_DOMAINS.split(" "));
  const parts = email.slice(email.lastIndexOf("@") + 1).toLowerCase().split(".");
  for (let i = 0; i < parts.length - 1; i++) if (blocked.has(parts.slice(i).join("."))) return true;
  return false;
}

// Only same-site paths (no open redirects).
export const safeNext = (n: unknown) => (typeof n === "string" && n.length < 500 && /^\/(?![/\\])/.test(n) ? n : "/app/dashboard");

const DAY = 86_400_000;

/**
 * Emails a one-time link that confirms the address. The password hash to keep is stored with the link,
 * so a stranger who signs up with someone else's email can't set the password the owner ends up with.
 */
export async function sendCheckEmail(env: Env, user: { id: string; email: string }, passwordHash: string, next: string): Promise<void> {
  if (!env.UPLOAD_LINK_SECRET || !env.WEBSITE_URL) throw new Error("Email links are not configured");
  const id = randomId();
  const now = new Date();
  await env.DB.prepare("INSERT INTO email_checks (id, user_id, password_hash, next_path, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, user.id, passwordHash, safeNext(next), new Date(now.getTime() + DAY).toISOString(), now.toISOString()).run();
  const url = `${env.WEBSITE_URL}/verify?token=${await signToken(env.UPLOAD_LINK_SECRET, "verify", id)}`;
  await sendEmail(env, {
    to: user.email,
    subject: "Confirm your email for Fincile",
    text: `Confirm this email to finish creating your Fincile account:\n${url}\n\nThe link works once, within 24 hours.\n\nIf you did not sign up, ignore this email. No account is created without this step.`,
  });
}

/** True while an account has signed up but not confirmed its email. */
export async function isUnconfirmed(env: Env, userId: string): Promise<boolean> {
  return !!(await env.DB.prepare("SELECT 1 FROM unconfirmed_users WHERE user_id = ?").bind(userId).first());
}
