import type { Env } from "../../lib/env";
import { fail, json } from "../../lib/http";
import { verifyWebhookSignature } from "../../lib/webhook-signature";

// Resend delivery events (signed by Svix with the same Standard Webhooks scheme as Dodo).
// Bounces and complaints stop all further CloseChase email to that address for that organization.
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.RESEND_WEBHOOK_SECRET) return fail(503, "Webhook not configured");
  const raw = await request.text();
  const ok = await verifyWebhookSignature(env.RESEND_WEBHOOK_SECRET, raw, {
    id: request.headers.get("svix-id") || "",
    timestamp: request.headers.get("svix-timestamp") || "",
    signature: request.headers.get("svix-signature") || "",
  });
  if (!ok) return fail(401, "Invalid signature");
  let event: { type?: string; data?: { email_id?: string } };
  try {
    event = JSON.parse(raw);
  } catch {
    return fail(400, "Invalid JSON");
  }
  const status = { "email.delivered": "delivered", "email.bounced": "bounced", "email.complained": "complained", "email.delivery_delayed": "delayed" }[String(event.type)];
  const providerId = event.data?.email_id;
  if (!status || !providerId) return json({ ok: true, ignored: true });
  const row = await env.DB.prepare("SELECT org_id, to_email FROM cc_email_log WHERE provider_id = ?").bind(providerId).first<{ org_id: string; to_email: string }>();
  if (!row) return json({ ok: true, ignored: true });
  const stmts = [env.DB.prepare("UPDATE cc_email_log SET status = ? WHERE provider_id = ?").bind(status, providerId)];
  if (status === "bounced" || status === "complained") {
    stmts.push(env.DB.prepare("INSERT OR IGNORE INTO cc_email_suppressions (org_id, email, reason, created_at) VALUES (?, ?, ?, ?)").bind(row.org_id, row.to_email, status, new Date().toISOString()));
  }
  await env.DB.batch(stmts);
  return json({ ok: true });
};
