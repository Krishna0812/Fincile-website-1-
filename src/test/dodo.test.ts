import { describe, expect, it } from "vitest";
import { accessFor, verifyWebhook } from "../../functions/_lib/dodo";

const secret = "whsec_" + btoa("test-secret-key");

async function sign(id: string, ts: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("test-secret-key"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`));
  return "v1," + btoa(String.fromCharCode(...new Uint8Array(sig)));
}

describe("verifyWebhook", () => {
  const now = Date.now();
  const ts = String(Math.floor(now / 1000));
  it("accepts a valid signature", async () => {
    expect(await verifyWebhook(secret, "id1", ts, await sign("id1", ts, "{}"), "{}", now)).toBe(true);
  });
  it("rejects a tampered body", async () => {
    expect(await verifyWebhook(secret, "id1", ts, await sign("id1", ts, "{}"), "{\"x\":1}", now)).toBe(false);
  });
  it("rejects an old timestamp", async () => {
    const old = String(Math.floor(now / 1000) - 600);
    expect(await verifyWebhook(secret, "id1", old, await sign("id1", old, "{}"), "{}", now)).toBe(false);
  });
});

describe("accessFor", () => {
  it("maps events", () => {
    expect(accessFor("subscription.active")).toBe(true);
    expect(accessFor("subscription.cancelled")).toBe(false);
    expect(accessFor("subscription.on_hold")).toBe(false);
    expect(accessFor("subscription.updated", "active")).toBe(true);
    expect(accessFor("payment.succeeded")).toBeNull();
  });
});
