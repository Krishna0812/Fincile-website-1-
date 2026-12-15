// @vitest-environment node
// Runs real signed Dodo webhooks through the handler against the real schema (SQLite in memory).
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onRequestPost } from "./webhook";
import { getBillingSummary, getEntitlements } from "../../lib/org";
import type { Env } from "../../lib/env";
import { d1, freshDb } from "../../test/d1";

const SECRET = Buffer.from("test-webhook-secret-32-bytes-long!").toString("base64");
let n = 0;
async function send(env: Env, type: string, data: Record<string, unknown>, timestamp: string, id = `msg_${++n}`) {
  const body = JSON.stringify({ type, timestamp, data });
  const ts = String(Math.floor(Date.now() / 1000));
  const key = await crypto.subtle.importKey("raw", Buffer.from(SECRET, "base64"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`))).toString("base64");
  const request = new Request("https://x/api/billing/webhook", { method: "POST", body, headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": `v1,${sig}` } });
  return (onRequestPost as unknown as (c: { request: Request; env: Env }) => Promise<Response>)({ request, env });
}

let env: Env;
const user = { id: "u1", name: "Pat", plan: "free" as const };
const sub = (extra: Record<string, unknown> = {}) => ({
  subscription_id: "sub_1", product_id: "prod_cc_pro", customer: { email: "pat@example.com", customer_id: "cus_1" },
  metadata: { website_user_id: "u1", org_id: "org_u1", product: "closechase", plan: "pro" }, ...extra,
});
const plans = async () => getEntitlements(env, "org_u1", user);

let db: DatabaseSync;
beforeEach(() => {
  db = freshDb();
  env = {
    DB: d1(db), DODO_PAYMENTS_WEBHOOK_KEY: `whsec_${SECRET}`,
    DODO_PRODUCT_STARTER: "prod_s", DODO_PRODUCT_GROWTH: "prod_g", DODO_PRODUCT_SCALE: "prod_sc",
    DODO_PRODUCT_CC_SOLO: "prod_cc_solo", DODO_PRODUCT_CC_PRO: "prod_cc_pro", DODO_PRODUCT_CC_FIRM: "prod_cc_firm",
  } as unknown as Env;
});

describe("CloseChase billing, webhook to access", () => {
  it("rejects an unsigned webhook", async () => {
    const res = await (onRequestPost as unknown as (c: { request: Request; env: Env }) => Promise<Response>)({
      request: new Request("https://x", { method: "POST", body: "{}", headers: { "webhook-id": "a", "webhook-timestamp": String(Math.floor(Date.now() / 1000)), "webhook-signature": "v1,bad" } }), env,
    });
    expect(res.status).toBe(401);
  });

  it("goes trial, renewal, upgrade, failed payment, recovery, cancel", async () => {
    expect((await plans()).closechase).toBe("free");
    expect((await send(env, "subscription.active", sub(), "2026-12-14T00:00:00Z")).status).toBe(200);
    expect((await plans()).closechase).toBe("pro");
    await send(env, "subscription.renewed", sub(), "2026-12-28T00:00:00Z");
    expect((await plans()).closechase).toBe("pro");
    // Upgrade in Dodo: the product id changes, the old checkout metadata still says pro.
    await send(env, "subscription.plan_changed", sub({ product_id: "prod_cc_firm" }), "2026-12-29T00:00:00Z");
    expect((await plans()).closechase).toBe("firm");
    await send(env, "subscription.on_hold", sub({ product_id: "prod_cc_firm" }), "2027-01-28T00:00:00Z");
    expect((await plans()).closechase).toBe("firm"); // grace period
    await send(env, "subscription.active", sub({ product_id: "prod_cc_firm" }), "2027-01-29T00:00:00Z");
    // A late, older cancel arrives after the recovery and is ignored.
    await send(env, "subscription.cancelled", sub({ product_id: "prod_cc_firm" }), "2027-01-01T00:00:00Z");
    expect((await plans()).closechase).toBe("firm");
    await send(env, "subscription.expired", sub({ product_id: "prod_cc_firm" }), "2027-02-28T00:00:00Z");
    expect((await plans()).closechase).toBe("free");
    // The Payments plan was never touched by CloseChase events.
    expect((await plans()).payments).toBe("free");
  });

  it("treats a repeated webhook as already done", async () => {
    await send(env, "subscription.active", sub(), "2026-12-14T00:00:00Z", "msg_same");
    const body = await (await send(env, "subscription.active", sub(), "2026-12-14T00:00:00Z", "msg_same")).json();
    expect(body).toEqual({ ok: true, duplicate: true });
  });

  it("finds the customer by email when Dodo does not pass the checkout metadata on", async () => {
    await send(env, "subscription.active", sub({ metadata: {} }), "2026-12-14T00:00:00Z");
    expect((await plans()).closechase).toBe("pro");
  });

  it("one plan gives both tools: Growth unlocks the matching Tieout tier", async () => {
    await send(env, "subscription.active", sub({ subscription_id: "sub_p", product_id: "prod_g", metadata: { website_user_id: "u1" } }), "2026-12-14T00:00:00Z");
    expect((await plans()).payments).toBe("growth");
    expect((await plans()).closechase).toBe("pro");
  });
});

describe("one plan: trial, renewal date, cancel, and failures", () => {
  const growth = (extra: Record<string, unknown> = {}) => ({
    subscription_id: "sub_p", product_id: "prod_g", status: "active", customer: { email: "pat@example.com", customer_id: "cus_1" },
    metadata: { website_user_id: "u1", org_id: "org_u1", product: "payments", plan: "growth" },
    created_at: new Date(Date.now() - 86_400_000).toISOString(), trial_period_days: 14,
    next_billing_date: new Date(Date.now() + 13 * 86_400_000).toISOString(), ...extra,
  });
  const summary = () => getBillingSummary(env, "org_u1", user);
  let mails: { to: string[]; subject: string }[];
  beforeEach(() => {
    mails = [];
    Object.assign(env, { RESEND_API_KEY: "re_test", RESEND_FROM_EMAIL: "billing@getfincile.com", EMAIL_API_URL: "https://mail.test/emails" });
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (String(url).startsWith("https://mail.test")) mails.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ id: "m1" }), { status: 200 });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("creation: a trial checkout gives both tools at once and shows the trial end", async () => {
    expect((await send(env, "subscription.active", growth(), new Date().toISOString())).status).toBe(200);
    expect(await plans()).toEqual({ payments: "growth", closechase: "pro" });
    const s = await summary();
    expect(s.state).toBe("trialing");
    expect(Date.parse(s.date!)).toBeCloseTo(Date.now() + 13 * 86_400_000, -6);
  });

  it("after the trial: renewal shows the next billing date", async () => {
    await send(env, "subscription.active", growth({ created_at: new Date(Date.now() - 20 * 86_400_000).toISOString() }), new Date().toISOString());
    expect((await summary()).state).toBe("active");
  });

  it("cancellation: cancel at period end keeps access, then expiry ends it", async () => {
    await send(env, "subscription.active", growth(), "2026-12-14T00:00:00Z");
    await send(env, "subscription.updated", growth({ cancel_at_next_billing_date: true }), "2026-12-14T01:00:00Z");
    expect((await summary()).state).toBe("cancelling");
    expect((await plans()).payments).toBe("growth");
    await send(env, "subscription.expired", growth({ status: "expired" }), "2026-12-14T02:00:00Z");
    expect((await plans()).payments).toBe("free");
    expect((await summary()).state).toBe("cancelled");
    const row = db.prepare("SELECT plan, status FROM subscriptions WHERE org_id = 'org_u1' AND product = 'payments'").get();
    expect(row).toEqual({ plan: "growth", status: "cancelled" });
  });

  it("payment failure: past due keeps access for the grace period", async () => {
    await send(env, "subscription.active", growth(), "2026-12-14T00:00:00Z");
    await send(env, "subscription.on_hold", growth({ status: "on_hold" }), "2026-12-14T01:00:00Z");
    expect((await summary()).state).toBe("past_due");
    expect((await plans()).payments).toBe("growth");
  });

  it("no matching account: answers 200 (no pointless retries), records it and emails one alert", async () => {
    const data = growth({ metadata: {}, customer: { email: "stranger@example.com" } });
    expect((await send(env, "subscription.active", data, new Date().toISOString(), "msg_x")).status).toBe(200);
    expect(db.prepare("SELECT reason FROM billing_webhook_failures WHERE webhook_id = 'msg_x'").get()).toEqual({ reason: "No account matches this customer" });
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toEqual(["support@getfincile.com"]);
  });

  it("unknown product: records it and alerts", async () => {
    await send(env, "subscription.active", growth({ product_id: "prod_unknown", metadata: { website_user_id: "u1" } }), new Date().toISOString(), "msg_u");
    expect(db.prepare("SELECT reason FROM billing_webhook_failures WHERE webhook_id = 'msg_u'").get()).toMatchObject({ reason: expect.stringContaining("Unknown product") });
    expect(mails).toHaveLength(1);
  });

  it("database error: answers 500 so Dodo retries, alerts once, and the retry then succeeds", async () => {
    const real = env.DB;
    let broken = true;
    env.DB = { ...real, batch: async (l: never) => { if (broken) throw new Error("D1 busy"); return real.batch(l); } } as unknown as Env["DB"];
    expect((await send(env, "subscription.active", growth(), new Date().toISOString(), "msg_r")).status).toBe(500);
    expect((await send(env, "subscription.active", growth(), new Date().toISOString(), "msg_r")).status).toBe(500);
    expect(mails).toHaveLength(1);
    expect(db.prepare("SELECT attempts FROM billing_webhook_failures WHERE webhook_id = 'msg_r'").get()).toEqual({ attempts: 2 });
    broken = false;
    expect((await send(env, "subscription.active", growth(), new Date().toISOString(), "msg_r")).status).toBe(200);
    expect((await plans()).payments).toBe("growth");
  });

  it("a payment that arrives before the subscription still lands in the right account", async () => {
    await send(env, "payment.succeeded", { payment_id: "pay_1", subscription_id: "sub_p", total_amount: 5900, currency: "USD", customer: { email: "pat@example.com" }, metadata: { website_user_id: "u1", org_id: "org_u1" } }, new Date().toISOString());
    expect(db.prepare("SELECT org_id, amount_cents FROM billing_payments WHERE id = 'pay_1'").get()).toEqual({ org_id: "org_u1", amount_cents: 5900 });
  });

  it("works before the billing_periods table exists (schema not yet applied)", async () => {
    db.exec("DROP TABLE billing_periods");
    expect((await send(env, "subscription.active", growth(), new Date().toISOString())).status).toBe(200);
    expect((await plans()).payments).toBe("growth");
    expect((await summary()).state).toBe("active");
  });
});
