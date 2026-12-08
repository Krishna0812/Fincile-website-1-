import type { Env } from "../../lib/env";
import { fail, json } from "../../lib/http";
import { verifyDodoWebhook } from "../../lib/dodo";
import { ACCOUNTING_EXPORT, isPaidPlan } from "../../lib/plans";

const GRANT_EVENTS = new Set(["subscription.active", "subscription.renewed", "subscription.plan_changed"]);
const REVOKE_EVENTS = new Set([
  "subscription.cancelled", "subscription.expired", "subscription.failed", "subscription.on_hold", "subscription.paused",
]);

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

  let event: { type?: string; data?: { customer?: { email?: string }; metadata?: { website_user_id?: string; plan?: string } } };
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
  const granted = event.data?.metadata?.plan;
  if ((GRANT_EVENTS.has(type) || REVOKE_EVENTS.has(type)) && granted === ACCOUNTING_EXPORT) {
    // The add-on has its own subscription; its events never touch the core plan.
    const on = GRANT_EVENTS.has(type) ? 1 : 0;
    if (userId) await env.DB.prepare("UPDATE users SET accounting_export = ? WHERE id = ?").bind(on, userId).run();
    else if (email) await env.DB.prepare("UPDATE users SET accounting_export = ? WHERE email = ?").bind(on, email).run();
  } else if (GRANT_EVENTS.has(type) || REVOKE_EVENTS.has(type)) {
    // A grant without a known plan cannot be mapped to limits; record it and leave the user unchanged.
    const plan = REVOKE_EVENTS.has(type) ? "free" : isPaidPlan(granted) ? granted : null;
    if (plan && userId) {
      await env.DB.prepare("UPDATE users SET plan = ?, plan_status = ? WHERE id = ?").bind(plan, type, userId).run();
    } else if (plan && email) {
      await env.DB.prepare("UPDATE users SET plan = ?, plan_status = ? WHERE email = ?").bind(plan, type, email).run();
    }
  }
  await env.DB.prepare("INSERT OR IGNORE INTO billing_events (webhook_id, event_type, received_at) VALUES (?, ?, ?)")
    .bind(headers.id, type, new Date().toISOString())
    .run();
  return json({ ok: true });
};
