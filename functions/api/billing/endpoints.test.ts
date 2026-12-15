// @vitest-environment node
// Sync and invoice endpoints: each account only ever touches its own subscription and invoices.
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../../lib/env";
import { d1, freshDb } from "../../test/d1";
import { getEntitlements } from "../../lib/org";

const session = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));
vi.mock("../../lib/auth", () => ({ getSessionUser: async () => session.user }));

import { onRequestPost as sync } from "./sync";
import { onRequestGet as invoice } from "./invoice";

type Handler = (c: { request: Request; env: Env }) => Promise<Response>;
const call = (h: unknown, url: string, method = "GET") => (h as Handler)({ request: new Request(url, { method }), env });

let db: DatabaseSync;
let env: Env;
let dodoSub: Record<string, unknown>;
beforeEach(() => {
  db = freshDb();
  db.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES ('u2', 'sam@example.com', 'Sam', 'x', '2026-12-01')").run();
  db.prepare("INSERT INTO organizations (id, name, owner_user_id, created_at) VALUES ('org_u2', 'Sam', 'u2', '2026-12-01')").run();
  db.prepare("INSERT INTO memberships (org_id, user_id, role, created_at) VALUES ('org_u2', 'u2', 'owner', '2026-12-01')").run();
  env = { DB: d1(db), DODO_PAYMENTS_API_KEY: "test_key", DODO_PRODUCT_STARTER: "prod_s", DODO_PRODUCT_GROWTH: "prod_g", DODO_PRODUCT_SCALE: "prod_sc" } as unknown as Env;
  session.user = { id: "u1", email: "pat@example.com", name: "Pat", role: "user", plan: "free", plan_status: "" };
  dodoSub = {
    subscription_id: "sub_abc123", status: "active", product_id: "prod_s", created_at: new Date().toISOString(), trial_period_days: 14,
    next_billing_date: new Date(Date.now() + 14 * 86_400_000).toISOString(),
    customer: { email: "pat@example.com", customer_id: "cus_1" }, metadata: { website_user_id: "u1", org_id: "org_u1" },
  };
  vi.stubGlobal("fetch", async (url: string) => {
    if (String(url).includes("/subscriptions/")) return new Response(JSON.stringify(dodoSub));
    if (String(url).includes("/invoices/payments/")) return new Response(new Uint8Array([37, 80, 68, 70]), { headers: { "content-type": "application/pdf" } });
    return new Response("not found", { status: 404 });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("POST /api/billing/sync", () => {
  it("applies the buyer's own new subscription at once", async () => {
    const res = await call(sync, "https://x/api/billing/sync?subscription_id=sub_abc123", "POST");
    expect(res.status).toBe(200);
    expect((await getEntitlements(env, "org_u1", { plan: "free" })).payments).toBe("starter");
  });
  it("refuses a subscription that belongs to someone else", async () => {
    dodoSub = { ...dodoSub, customer: { email: "sam@example.com" }, metadata: { website_user_id: "u2", org_id: "org_u2" } };
    expect((await call(sync, "https://x/api/billing/sync?subscription_id=sub_abc123", "POST")).status).toBe(404);
    expect((await getEntitlements(env, "org_u1", { plan: "free" })).payments).toBe("free");
  });
  it("needs a valid id and a signed-in user", async () => {
    expect((await call(sync, "https://x/api/billing/sync?subscription_id=../x", "POST")).status).toBe(400);
    session.user = null;
    expect((await call(sync, "https://x/api/billing/sync?subscription_id=sub_abc123", "POST")).status).toBe(401);
  });
});

describe("GET /api/billing/invoice", () => {
  beforeEach(() => {
    const ins = db.prepare("INSERT INTO billing_payments (id, org_id, product, kind, status, amount_cents, currency, created_at) VALUES (?, ?, 'payments', 'payment', ?, 2900, 'USD', '2026-12-15')");
    ins.run("pay_mine", "org_u1", "succeeded");
    ins.run("pay_theirs", "org_u2", "succeeded");
    ins.run("pay_failed", "org_u1", "failed");
  });
  it("downloads your own invoice as a PDF", async () => {
    const res = await call(invoice, "https://x/api/billing/invoice?id=pay_mine");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toContain("fincile-invoice-pay_mine.pdf");
  });
  it("never serves another account's invoice", async () => {
    expect((await call(invoice, "https://x/api/billing/invoice?id=pay_theirs")).status).toBe(404);
  });
  it("has no invoice for a failed payment", async () => {
    expect((await call(invoice, "https://x/api/billing/invoice?id=pay_failed")).status).toBe(404);
  });
  it("is for owners and admins only", async () => {
    db.prepare("UPDATE memberships SET role = 'member' WHERE user_id = 'u1'").run();
    expect((await call(invoice, "https://x/api/billing/invoice?id=pay_mine")).status).toBe(403);
  });
});

describe("GET /api/billing", () => {
  it("fills in renewal dates once for a subscription saved before dates were stored", async () => {
    const { onRequestGet: billing } = await import("./index");
    db.prepare("INSERT INTO subscriptions (org_id, product, plan, status, dodo_subscription_id, cancel_at_period_end, updated_at) VALUES ('org_u1', 'payments', 'starter', 'active', 'sub_abc123', 0, '2026-12-14')").run();
    const body = await (await call(billing, "https://x/api/billing")).json() as { summary: { state: string; date: string } };
    expect(body.summary.state).toBe("trialing");
    expect(db.prepare("SELECT COUNT(*) AS n FROM billing_periods WHERE org_id = 'org_u1'").get()).toEqual({ n: 1 });
  });
});
