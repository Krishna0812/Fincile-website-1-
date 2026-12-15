// @vitest-environment node
// Runs real signed Dodo webhooks through the handler against the real schema (SQLite in memory).
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { onRequestPost } from "./webhook";
import { getEntitlements } from "../../lib/org";
import type { Env } from "../../lib/env";

type Bound = { sql: string; args: unknown[] };
function d1(db: DatabaseSync) {
  const stmt = (sql: string, args: unknown[] = []): Bound & Record<string, unknown> => {
    const self = {
      sql, args,
      bind: (...a: unknown[]) => stmt(sql, a),
      first: async <T,>() => (db.prepare(sql).get(...(args as never[])) ?? null) as T | null,
      all: async <T,>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
      run: async () => { db.prepare(sql).run(...(args as never[])); return { success: true }; },
    };
    return self;
  };
  return {
    prepare: (sql: string) => stmt(sql),
    batch: async (list: Bound[]) => { for (const s of list) db.prepare(s.sql).run(...(s.args as never[])); return []; },
  };
}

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

beforeEach(() => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("db/schema.sql", "utf8"));
  db.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES ('u1', 'pat@example.com', 'Pat', 'x', '2026-12-01')").run();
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
