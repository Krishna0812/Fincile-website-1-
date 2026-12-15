import type { Env } from "../../lib/env";
import { fail, json } from "../../lib/http";
import { planForProductId, verifyDodoWebhook } from "../../lib/dodo";
import { isPaidPlanFor, type Product } from "../../lib/plans";
import { getOrgId } from "../../lib/org";
import { SUBSCRIPTION_EVENTS, decideSubscriptionChange } from "../../lib/billing-events";

// Recorded for billing history only. A refund does not change the plan; cancel the subscription for that.
const PAYMENT_EVENTS = new Set(["payment.succeeded", "payment.failed", "refund.succeeded", "refund.failed"]);

type DodoEvent = {
  type?: string;
  timestamp?: string;
  data?: {
    subscription_id?: string;
    status?: string;
    next_billing_date?: string;
    past_due_ends_at?: string;
    product_id?: string;
    cancel_at_next_billing_date?: boolean;
    payment_id?: string;
    refund_id?: string;
    total_amount?: number;
    amount?: number;
    currency?: string;
    customer?: { email?: string; customer_id?: string };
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
  if (SUBSCRIPTION_EVENTS.has(type)) {
    const meta = event.data?.metadata ?? {};
    // After a plan change the checkout metadata still names the old plan, so the Dodo product id wins.
    const byProduct = planForProductId(env, event.data?.product_id);
    // Checkouts created before products existed carry no product: they are Payments.
    const product: Product = byProduct?.product ?? (meta.product === "closechase" ? "closechase" : "payments");
    const email = event.data?.customer?.email?.toLowerCase();
    // By the id the checkout stored; if Dodo did not carry it over, by the checkout email.
    const byId = meta.website_user_id
      ? await env.DB.prepare("SELECT id, name FROM users WHERE id = ?").bind(meta.website_user_id).first<{ id: string; name: string }>()
      : null;
    const user = byId ?? (email ? await env.DB.prepare("SELECT id, name FROM users WHERE email = ?").bind(email).first<{ id: string; name: string }>() : null);
    if (user) {
      // Org from metadata only if this user belongs to it; never trust it on its own.
      const member = meta.org_id
        ? await env.DB.prepare("SELECT org_id FROM memberships WHERE org_id = ? AND user_id = ?").bind(meta.org_id, user.id).first<{ org_id: string }>()
        : null;
      const orgId = member?.org_id ?? (await getOrgId(env, user));
      const existing = await env.DB.prepare("SELECT plan, status, dodo_subscription_id, last_event_at FROM subscriptions WHERE org_id = ? AND product = ?")
        .bind(orgId, product)
        .first<{ plan: string; status: string; dodo_subscription_id: string | null; last_event_at: string | null }>();
      const plan = byProduct?.plan ?? (isPaidPlanFor(product, meta.plan) ? meta.plan! : existing?.plan);
      const eventAt = event.timestamp && Number.isFinite(Date.parse(event.timestamp)) ? new Date(Date.parse(event.timestamp)).toISOString() : undefined;
      const change = decideSubscriptionChange(type, event.data ?? {}, existing ?? null, eventAt);
      // A grant without a known plan cannot be mapped to limits; record the event and leave the user unchanged.
      if (plan && change) {
        const now = new Date();
        const stmts = [
          env.DB.prepare(
            `INSERT INTO subscriptions (org_id, product, plan, status, dodo_subscription_id, dodo_customer_id, cancel_at_period_end, grace_until, updated_at, last_event_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (org_id, product) DO UPDATE SET plan = excluded.plan, status = excluded.status,
               dodo_subscription_id = COALESCE(excluded.dodo_subscription_id, subscriptions.dodo_subscription_id),
               dodo_customer_id = COALESCE(excluded.dodo_customer_id, subscriptions.dodo_customer_id),
               cancel_at_period_end = excluded.cancel_at_period_end, grace_until = excluded.grace_until, updated_at = excluded.updated_at,
               last_event_at = COALESCE(excluded.last_event_at, subscriptions.last_event_at)`
          ).bind(
            orgId, product, plan, change.status, event.data?.subscription_id ?? null, event.data?.customer?.customer_id ?? null,
            change.cancelAtPeriodEnd ? 1 : 0, change.graceUntil, now.toISOString(), eventAt ?? null
          ),
        ];
        // Legacy column, still shown in admin and used as the Payments fallback.
        if (product === "payments") {
          const stillPaid = change.status === "active" || !!change.graceUntil;
          stmts.push(env.DB.prepare("UPDATE users SET plan = ?, plan_status = ? WHERE id = ?").bind(stillPaid ? plan : "free", type, user.id));
        }
        await env.DB.batch(stmts);
      }
    }
  }
  if (PAYMENT_EVENTS.has(type)) {
    const d = event.data ?? {};
    const sub = d.subscription_id
      ? await env.DB.prepare("SELECT org_id, product FROM subscriptions WHERE dodo_subscription_id = ?").bind(d.subscription_id).first<{ org_id: string; product: string }>()
      : null;
    const id = (type.startsWith("refund") ? d.refund_id : d.payment_id) || headers.id;
    await env.DB.prepare(
      "INSERT OR REPLACE INTO billing_payments (id, org_id, product, kind, status, amount_cents, currency, dodo_subscription_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(
      id, sub?.org_id ?? null, sub?.product ?? null, type.startsWith("refund") ? "refund" : "payment", type.split(".")[1],
      d.total_amount ?? d.amount ?? null, d.currency ?? null, d.subscription_id ?? null, new Date().toISOString()
    ).run();
  }
  await env.DB.prepare("INSERT OR IGNORE INTO billing_events (webhook_id, event_type, received_at) VALUES (?, ?, ?)")
    .bind(headers.id, type, new Date().toISOString())
    .run();
  return json({ ok: true });
};
