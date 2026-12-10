import type { Env } from "../../lib/env";
import { fail, json } from "../../lib/http";
import { verifyDodoWebhook } from "../../lib/dodo";
import { isPaidPlanFor, type Product } from "../../lib/plans";
import { GRACE_DAYS, getOrgId } from "../../lib/org";

const GRANT_EVENTS = new Set(["subscription.active", "subscription.renewed", "subscription.plan_changed"]);
// Renewal payment failed: keep access for GRACE_DAYS, then the plan reads as free.
const GRACE_EVENTS = new Set(["subscription.on_hold"]);
const REVOKE_EVENTS = new Set(["subscription.cancelled", "subscription.expired", "subscription.failed", "subscription.paused"]);

type DodoEvent = {
  type?: string;
  data?: {
    subscription_id?: string;
    customer?: { email?: string };
    metadata?: { website_user_id?: string; org_id?: string; product?: string; plan?: string };
  };
};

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

  let event: DodoEvent;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return fail(400, "Invalid JSON");
  }

  // Replay protection: a webhook-id is processed once. Recorded only after success so a failed write is retried.
  const already = await env.DB.prepare("SELECT 1 AS n FROM billing_events WHERE webhook_id = ?").bind(headers.id).first();
  if (already) return json({ ok: true, duplicate: true });

  const type = String(event.type || "");
  if (GRANT_EVENTS.has(type) || GRACE_EVENTS.has(type) || REVOKE_EVENTS.has(type)) {
    const meta = event.data?.metadata ?? {};
    // Checkouts created before products existed carry no product: they are Payments.
    const product: Product = meta.product === "closechase" ? "closechase" : "payments";
    const email = event.data?.customer?.email?.toLowerCase();
    const user = meta.website_user_id
      ? await env.DB.prepare("SELECT id, name FROM users WHERE id = ?").bind(meta.website_user_id).first<{ id: string; name: string }>()
      : email
        ? await env.DB.prepare("SELECT id, name FROM users WHERE email = ?").bind(email).first<{ id: string; name: string }>()
        : null;
    if (user) {
      // Org from metadata only if this user belongs to it; never trust it on its own.
      const member = meta.org_id
        ? await env.DB.prepare("SELECT org_id FROM memberships WHERE org_id = ? AND user_id = ?").bind(meta.org_id, user.id).first<{ org_id: string }>()
        : null;
      const orgId = member?.org_id ?? (await getOrgId(env, user));
      const existing = await env.DB.prepare("SELECT plan FROM subscriptions WHERE org_id = ? AND product = ?").bind(orgId, product).first<{ plan: string }>();
      const plan = isPaidPlanFor(product, meta.plan) ? meta.plan! : existing?.plan;
      // A grant without a known plan cannot be mapped to limits; record the event and leave the user unchanged.
      if (plan) {
        const now = new Date();
        const status = GRANT_EVENTS.has(type) ? "active" : GRACE_EVENTS.has(type) ? "past_due" : "cancelled";
        const graceUntil = status === "past_due" ? new Date(now.getTime() + GRACE_DAYS * 86_400_000).toISOString() : null;
        const stmts = [
          env.DB.prepare(
            `INSERT INTO subscriptions (org_id, product, plan, status, dodo_subscription_id, grace_until, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (org_id, product) DO UPDATE SET plan = excluded.plan, status = excluded.status,
               dodo_subscription_id = COALESCE(excluded.dodo_subscription_id, subscriptions.dodo_subscription_id),
               grace_until = excluded.grace_until, updated_at = excluded.updated_at`
          ).bind(orgId, product, plan, status, event.data?.subscription_id ?? null, graceUntil, now.toISOString()),
        ];
        // Legacy column, still shown in admin and used as the Payments fallback.
        if (product === "payments") {
          stmts.push(env.DB.prepare("UPDATE users SET plan = ?, plan_status = ? WHERE id = ?").bind(status === "cancelled" ? "free" : plan, type, user.id));
        }
        await env.DB.batch(stmts);
      }
    }
  }
  await env.DB.prepare("INSERT OR IGNORE INTO billing_events (webhook_id, event_type, received_at) VALUES (?, ?, ?)")
    .bind(headers.id, type, new Date().toISOString())
    .run();
  return json({ ok: true });
};
