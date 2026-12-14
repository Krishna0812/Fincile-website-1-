import type { Env } from "../../lib/env";
import { fail, json } from "../../lib/http";
import { runReminders } from "../../lib/reminders";
import { closechaseEnabled } from "../../lib/org";

// Hourly CloseChase reminders, called by .github/workflows/reminders.yml.
// Replaces the Worker cron: the free Workers plan allows only 5 cron triggers per account.
async function sameSecret(given: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(given)), crypto.subtle.digest("SHA-256", enc.encode(expected))]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.CRON_SECRET) return fail(503, "Cron not configured");
  const auth = request.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ") || !(await sameSecret(auth.slice(7), env.CRON_SECRET))) return fail(401, "Unauthorized");
  if (!closechaseEnabled(env)) return json({ ok: true, skipped: "closechase off" });
  return json({ ok: true, ...(await runReminders(env)) });
};
