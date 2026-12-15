// Writes a Dodo subscription to the database. Shared by the webhook and the post-checkout sync,
// so both paths store exactly the same thing.
import type { Env } from "./env";
import { planForProductId } from "./dodo";
import { isPaidPlanFor, type Product } from "./plans";
import { getOrgId } from "./org";
import { decideSubscriptionChange } from "./billing-events";
import { periodFrom } from "./billing-state";
import { sendEmail } from "./email";

export type DodoSubscription = {
  subscription_id?: string;
  status?: string;
  next_billing_date?: string;
  past_due_ends_at?: string;
  product_id?: string;
  cancel_at_next_billing_date?: boolean;
  created_at?: string;
  trial_period_days?: number;
  payment_id?: string;
  refund_id?: string;
  total_amount?: number;
  amount?: number;
  currency?: string;
  customer?: { email?: string; customer_id?: string };
  metadata?: { website_user_id?: string; org_id?: string; product?: string; plan?: string };
};

export type Target = { userId: string; orgId: string };

/** Which account a Dodo object belongs to. Metadata org is used only if the user is a member of it. */
export async function resolveTarget(env: Env, data: DodoSubscription): Promise<Target | null> {
  const meta = data.metadata ?? {};
  const email = data.customer?.email?.toLowerCase();
  const byId = meta.website_user_id
    ? await env.DB.prepare("SELECT id, name FROM users WHERE id = ?").bind(meta.website_user_id).first<{ id: string; name: string }>()
    : null;
  const user = byId ?? (email ? await env.DB.prepare("SELECT id, name FROM users WHERE email = ?").bind(email).first<{ id: string; name: string }>() : null);
  if (!user) return null;
  const member = meta.org_id
    ? await env.DB.prepare("SELECT org_id FROM memberships WHERE org_id = ? AND user_id = ?").bind(meta.org_id, user.id).first<{ org_id: string }>()
    : null;
  return { userId: user.id, orgId: member?.org_id ?? (await getOrgId(env, user)) };
}

export type ApplyResult = "applied" | "ignored" | "unknown_plan";

/** Applies one subscription event (or a fresh read from Dodo) to the org's row. */
export async function applySubscription(env: Env, target: Target, type: string, data: DodoSubscription, eventAt?: string, now = Date.now()): Promise<ApplyResult> {
  const meta = data.metadata ?? {};
  // After a plan change the checkout metadata still names the old plan, so the Dodo product id wins.
  const byProduct = planForProductId(env, data.product_id);
  const product: Product = byProduct?.product ?? (meta.product === "closechase" ? "closechase" : "payments");
  const existing = await env.DB.prepare("SELECT plan, status, dodo_subscription_id, last_event_at FROM subscriptions WHERE org_id = ? AND product = ?")
    .bind(target.orgId, product)
    .first<{ plan: string; status: string; dodo_subscription_id: string | null; last_event_at: string | null }>();
  const plan = byProduct?.plan ?? (isPaidPlanFor(product, meta.plan) ? meta.plan! : existing?.plan);
  const change = decideSubscriptionChange(type, data, existing ?? null, eventAt, now);
  if (!change) return "ignored";
  if (!plan) return "unknown_plan";

  const stamp = new Date(now).toISOString();
  const period = periodFrom(data);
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
      target.orgId, product, plan, change.status, data.subscription_id ?? null, data.customer?.customer_id ?? null,
      change.cancelAtPeriodEnd ? 1 : 0, change.graceUntil, stamp, eventAt ?? null
    ),
  ];
  // Legacy column, still shown in admin and used as the Payments fallback.
  if (product === "payments") {
    const stillPaid = change.status === "active" || !!change.graceUntil;
    stmts.push(env.DB.prepare("UPDATE users SET plan = ?, plan_status = ? WHERE id = ?").bind(stillPaid ? plan : "free", type, target.userId));
  }
  await env.DB.batch(stmts);
  // Dates are extra detail for the billing page. Saved on their own so a missing billing_periods
  // table (schema not applied yet) can never block the plan change itself.
  try {
    await env.DB.prepare(
      `INSERT INTO billing_periods (org_id, product, current_period_end, trial_ends_at, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (org_id, product) DO UPDATE SET
         current_period_end = COALESCE(excluded.current_period_end, billing_periods.current_period_end),
         trial_ends_at = COALESCE(excluded.trial_ends_at, billing_periods.trial_ends_at), updated_at = excluded.updated_at`
    ).bind(target.orgId, product, period.currentPeriodEnd, period.trialEndsAt, stamp).run();
  } catch (error) {
    console.error("billing_periods write failed", error);
  }
  return "applied";
}

/**
 * Records a webhook we could not apply and emails an alert the first time it is seen.
 * Never throws: an alert failure must not change what the webhook returns to Dodo.
 */
export async function recordWebhookFailure(env: Env, webhookId: string, eventType: string, reason: string, summary: string): Promise<void> {
  const now = new Date().toISOString();
  try {
    const seen = await env.DB.prepare("SELECT attempts FROM billing_webhook_failures WHERE webhook_id = ?").bind(webhookId).first<{ attempts: number }>();
    if (seen) {
      await env.DB.prepare("UPDATE billing_webhook_failures SET attempts = attempts + 1, last_attempt_at = ?, reason = ? WHERE webhook_id = ?").bind(now, reason, webhookId).run();
      return;
    }
    await env.DB.prepare("INSERT INTO billing_webhook_failures (webhook_id, event_type, reason, summary, created_at, last_attempt_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(webhookId, eventType, reason, summary, now, now).run();
  } catch (error) {
    console.error("could not record billing webhook failure", error);
  }
  try {
    await sendEmail(env, {
      to: env.BILLING_ALERT_EMAIL || "support@getfincile.com",
      subject: `Billing webhook needs a look: ${eventType}`,
      text: `A Dodo Payments webhook could not be applied.\n\nEvent: ${eventType}\nWebhook id: ${webhookId}\nReason: ${reason}\n${summary}\n\nCheck the Dodo dashboard (Webhooks, then Logs) and the billing_webhook_failures table. Set resolved_at once it is dealt with.`,
    });
  } catch (error) {
    console.error("billing alert email failed", error);
  }
}

/** Short, non-secret description of an event for the alert. No card or address data. */
export function describe(data: DodoSubscription): string {
  return [
    data.subscription_id && `Subscription: ${data.subscription_id}`,
    data.payment_id && `Payment: ${data.payment_id}`,
    data.product_id && `Product: ${data.product_id}`,
    data.status && `Status: ${data.status}`,
    data.customer?.email && `Customer email: ${data.customer.email}`,
  ].filter(Boolean).join("\n");
}
