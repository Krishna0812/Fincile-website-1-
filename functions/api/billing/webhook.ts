import type { Env } from "../../lib/env";
import { fail, json } from "../../lib/http";
import { verifyDodoWebhook } from "../../lib/dodo";
import { SUBSCRIPTION_EVENTS } from "../../lib/billing-events";
import { applySubscription, describe, recordWebhookFailure, resolveTarget, type DodoSubscription } from "../../lib/billing-apply";

// Recorded for billing history only. A refund does not change the plan; cancel the subscription for that.
const PAYMENT_EVENTS = new Set(["payment.succeeded", "payment.failed", "refund.succeeded", "refund.failed"]);

type DodoEvent = { type?: string; timestamp?: string; data?: DodoSubscription };

// Dodo sends webhook-id, webhook-timestamp, webhook-signature (Standard Webhooks).
// Replies: 2xx = done (also for events we could not match; those raise an alert instead).
// 5xx = try again: Dodo retries with backoff, and the first failure also raises an alert.
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DODO_PAYMENTS_WEBHOOK_KEY) return fail(503, "Webhook not configured");
  const rawBody = await request.text();
  const headers = {
    id: request.headers.get("webhook-id") || "",
    timestamp: request.headers.get("webhook-timestamp") || "",
    signature: request.headers.get("webhook-signature") || "",
  };
  if (!(await verifyDodoWebhook(env.DODO_PAYMENTS_WEBHOOK_KEY, rawBody, headers))) return fail(401, "Invalid signature");

  let event: DodoEvent;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return fail(400, "Invalid JSON");
  }
  const type = String(event.type || "");
  const data = event.data ?? {};

  try {
    // Replay protection: a webhook-id is processed once. Recorded only after success so a failed write is retried.
    const already = await env.DB.prepare("SELECT 1 AS n FROM billing_events WHERE webhook_id = ?").bind(headers.id).first();
    if (already) return json({ ok: true, duplicate: true });

    if (SUBSCRIPTION_EVENTS.has(type)) {
      const target = await resolveTarget(env, data);
      const eventAt = event.timestamp && Number.isFinite(Date.parse(event.timestamp)) ? new Date(Date.parse(event.timestamp)).toISOString() : undefined;
      if (!target) {
        // Retrying will not help: nobody on the site matches. Alert a person instead.
        await recordWebhookFailure(env, headers.id, type, "No account matches this customer", describe(data));
      } else if ((await applySubscription(env, target, type, data, eventAt)) === "unknown_plan") {
        await recordWebhookFailure(env, headers.id, type, "Unknown product: check the DODO_PRODUCT_* settings", describe(data));
      }
    }
    if (PAYMENT_EVENTS.has(type)) {
      // A payment can arrive before subscription.active, so fall back to the checkout metadata or email.
      const sub = data.subscription_id
        ? await env.DB.prepare("SELECT org_id, product FROM subscriptions WHERE dodo_subscription_id = ?").bind(data.subscription_id).first<{ org_id: string; product: string }>()
        : null;
      const orgId = sub?.org_id ?? (await resolveTarget(env, data))?.orgId ?? null;
      const product = sub?.product ?? (data.metadata?.product === "closechase" ? "closechase" : "payments");
      const id = (type.startsWith("refund") ? data.refund_id : data.payment_id) || headers.id;
      await env.DB.prepare(
        "INSERT OR REPLACE INTO billing_payments (id, org_id, product, kind, status, amount_cents, currency, dodo_subscription_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(
        id, orgId, product, type.startsWith("refund") ? "refund" : "payment", type.split(".")[1],
        data.total_amount ?? data.amount ?? null, data.currency ?? null, data.subscription_id ?? null, new Date().toISOString()
      ).run();
      if (!orgId) await recordWebhookFailure(env, headers.id, type, "Payment saved without an account", describe(data));
    }
    await env.DB.prepare("INSERT OR IGNORE INTO billing_events (webhook_id, event_type, received_at) VALUES (?, ?, ?)")
      .bind(headers.id, type, new Date().toISOString())
      .run();
    return json({ ok: true });
  } catch (error) {
    console.error("billing webhook failed", error);
    await recordWebhookFailure(env, headers.id, type, `Error while saving: ${error instanceof Error ? error.message : "unknown"}`, describe(data));
    return fail(500, "Could not apply the event; Dodo will retry");
  }
};
