import type { Env } from "../../lib/env";
import { fail, json } from "../../lib/http";
import { verifyDodoWebhook } from "../../lib/dodo";

const GRANT_EVENTS = new Set(["payment.succeeded", "subscription.active", "subscription.renewed"]);
const REVOKE_EVENTS = new Set(["subscription.cancelled", "subscription.expired", "subscription.failed"]);

// Dodo sends webhook-id, webhook-timestamp, webhook-signature (Standard Webhooks).
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DODO_PAYMENTS_WEBHOOK_KEY) return fail(503, "Webhook not configured");
  const rawBody = await request.text();
  const headers = {
    id: request.headers.get("webhook-id") || "",
    timestamp: request.headers.get("webhook-timestamp") || "",
    signature: request.headers.get("webhook-signature") || "",
  };
  if (!(await verifyDodoWebhook(env.DODO_PAYMENTS_WEBHOOK_KEY, rawBody, headers))) return fail(401, "Invalid signature");

  let event: { type?: string; data?: { customer?: { email?: string }; metadata?: { website_user_id?: string } } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return fail(400, "Invalid JSON");
  }

  // Replay protection: a webhook-id is processed once. Recorded only after success so a failed write is retried.
  const already = await env.DB.prepare("SELECT 1 AS n FROM billing_events WHERE webhook_id = ?").bind(headers.id).first();
  if (already) return json({ ok: true, duplicate: true });

  const type = String(event.type || "");
  const email = event.data?.customer?.email?.toLowerCase();
  const userId = event.data?.metadata?.website_user_id;
  if (GRANT_EVENTS.has(type) || REVOKE_EVENTS.has(type)) {
    const plan = GRANT_EVENTS.has(type) ? "paid" : "free";
    if (userId) {
      await env.DB.prepare("UPDATE users SET plan = ?, plan_status = ? WHERE id = ?").bind(plan, type, userId).run();
    } else if (email) {
      await env.DB.prepare("UPDATE users SET plan = ?, plan_status = ? WHERE email = ?").bind(plan, type, email).run();
    }
  }
  await env.DB.prepare("INSERT OR IGNORE INTO billing_events (webhook_id, event_type, received_at) VALUES (?, ?, ?)")
    .bind(headers.id, type, new Date().toISOString())
    .run();
  return json({ ok: true });
};
