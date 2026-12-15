// @vitest-environment node
// Plan changes: when Dodo says no, the customer sees why (with Dodo's code), never Cloudflare's 502 page.
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../../lib/env";
import { d1, freshDb } from "../../test/d1";

const session = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));
vi.mock("../../lib/auth", () => ({ getSessionUser: async () => session.user }));

import { onRequestPost as manage } from "./manage";

type Handler = (c: { request: Request; env: Env }) => Promise<Response>;
const post = (body: unknown) => (manage as unknown as Handler)({
  request: new Request("https://x/api/billing/manage", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }), env,
});

let db: DatabaseSync;
let env: Env;
let dodoReply: () => Response;
const sent: { url: string; body: unknown }[] = [];
beforeEach(() => {
  db = freshDb();
  db.prepare("INSERT INTO subscriptions (org_id, product, dodo_subscription_id, dodo_customer_id, plan, status, cancel_at_period_end, updated_at) VALUES ('org_u1', 'payments', 'sub_abc123', 'cus_1', 'growth', 'active', 0, '2026-12-15')").run();
  env = { DB: d1(db), DODO_PAYMENTS_API_KEY: "test_key", DODO_PRODUCT_STARTER: "prod_s", DODO_PRODUCT_GROWTH: "prod_g", DODO_PRODUCT_SCALE: "prod_sc", WEBSITE_URL: "https://x" } as unknown as Env;
  session.user = { id: "u1", email: "pat@example.com", name: "Pat", role: "user", plan: "growth", plan_status: "active" };
  sent.length = 0;
  dodoReply = () => new Response("{}");
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    sent.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return dodoReply();
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("POST /api/billing/manage change", () => {
  it("sends the new product to Dodo", async () => {
    const res = await post({ product: "payments", action: "change", plan: "scale" });
    expect(res.status).toBe(200);
    expect(sent[0].url).toContain("/subscriptions/sub_abc123/change-plan");
    expect(sent[0].body).toMatchObject({ product_id: "prod_sc", quantity: 1 });
  });
  it("lifts a scheduled cancel before changing plan", async () => {
    db.prepare("UPDATE subscriptions SET cancel_at_period_end = 1").run();
    const res = await post({ product: "payments", action: "change", plan: "scale" });
    expect(res.status).toBe(200);
    expect(sent[0].url).toContain("/subscriptions/sub_abc123");
    expect(sent[0].body).toEqual({ cancel_at_next_billing_date: false });
    expect(sent[1].url).toContain("/change-plan");
    expect(db.prepare("SELECT cancel_at_period_end AS c FROM subscriptions").get()).toEqual({ c: 0 });
  });
  it("puts the scheduled cancel back when the change fails", async () => {
    db.prepare("UPDATE subscriptions SET cancel_at_period_end = 1").run();
    dodoReply = () => new Response("{}");
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      sent.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return String(url).includes("/change-plan") ? new Response(JSON.stringify({ code: "PREVIOUS_PAYMENT_PENDING" }), { status: 409 }) : new Response("{}");
    });
    const res = await post({ product: "payments", action: "change", plan: "scale" });
    expect(res.status).toBe(409);
    expect(sent.at(-1)?.body).toEqual({ cancel_at_next_billing_date: true });
    expect(db.prepare("SELECT cancel_at_period_end AS c FROM subscriptions").get()).toEqual({ c: 1 });
  });
  it("explains a known Dodo refusal in plain words", async () => {
    dodoReply = () => new Response(JSON.stringify({ code: "PENDING_PLAN_CHANGE_EXISTS", message: "pending" }), { status: 409 });
    const res = await post({ product: "payments", action: "change", plan: "scale" });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toMatch(/already in progress/);
  });
  it("shows Dodo's code for any other refusal, never a 502", async () => {
    dodoReply = () => new Response(JSON.stringify({ code: "SOME_NEW_CODE", message: "nope" }), { status: 422 });
    const res = await post({ product: "payments", action: "change", plan: "starter" });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toContain("SOME_NEW_CODE");
  });
  it("answers 503, not 502, when Dodo is down", async () => {
    dodoReply = () => new Response("oops", { status: 500 });
    const res = await post({ product: "payments", action: "change", plan: "scale" });
    expect(res.status).toBe(503);
  });
});
