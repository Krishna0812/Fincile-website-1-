// @vitest-environment node
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./auth";
import { verifyWebhookSignature } from "./webhook-signature";
import { maxRowsFor, monthStartIso, isPaidPlan } from "./plans";

describe("password hashing", () => {
  it("verifies the right password and rejects a wrong one", async () => {
    const stored = await hashPassword("correct-horse-battery");
    expect(stored.startsWith("pbkdf2_sha256$100000$")).toBe(true);
    expect(await verifyPassword("correct-horse-battery", stored)).toBe(true);
    expect(await verifyPassword("wrong-password-1", stored)).toBe(false);
  });

  it("uses a fresh salt per hash", async () => {
    const a = await hashPassword("same-password-123");
    const b = await hashPassword("same-password-123");
    expect(a).not.toBe(b);
  });

  it("rejects malformed stored hashes", async () => {
    expect(await verifyPassword("x", "not-a-hash")).toBe(false);
  });
});

async function sign(secretB64: string, id: string, ts: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(atob(secretB64), (c) => c.charCodeAt(0)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`));
  return btoa(String.fromCharCode(...new Uint8Array(mac)));
}

describe("webhook signature", () => {
  const secretRaw = btoa("super-secret-key-bytes-0123456789");
  const secret = `whsec_${secretRaw}`;
  const body = JSON.stringify({ type: "payment.succeeded", data: {} });

  it("accepts a valid v1 signature", async () => {
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = await sign(secretRaw, "msg_1", ts, body);
    expect(await verifyWebhookSignature(secret, body, { id: "msg_1", timestamp: ts, signature: `v1,${sig}` })).toBe(true);
  });

  it("rejects a tampered body", async () => {
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = await sign(secretRaw, "msg_1", ts, body);
    expect(await verifyWebhookSignature(secret, body + " ", { id: "msg_1", timestamp: ts, signature: `v1,${sig}` })).toBe(false);
  });

  it("rejects a stale timestamp", async () => {
    const ts = String(Math.floor(Date.now() / 1000) - 3600);
    const sig = await sign(secretRaw, "msg_1", ts, body);
    expect(await verifyWebhookSignature(secret, body, { id: "msg_1", timestamp: ts, signature: `v1,${sig}` })).toBe(false);
  });

  it("rejects missing headers and empty secret", async () => {
    expect(await verifyWebhookSignature(secret, body, { id: "", timestamp: "", signature: "" })).toBe(false);
    expect(await verifyWebhookSignature("", body, { id: "a", timestamp: "1", signature: "v1,x" })).toBe(false);
  });
});

describe("plan rules", () => {
  it("caps rows per plan", () => {
    expect(maxRowsFor("free")).toBe(100);
    expect(maxRowsFor("starter")).toBe(500);
    expect(maxRowsFor("growth")).toBe(2_000);
    expect(maxRowsFor("scale")).toBe(8_000);
  });

  it("only accepts known paid plans", () => {
    expect(isPaidPlan("growth")).toBe(true);
    expect(isPaidPlan("free")).toBe(false);
    expect(isPaidPlan("paid")).toBe(false);
  });

  it("month start is the first day at 00:00 UTC", () => {
    expect(monthStartIso(new Date("2026-12-15T10:00:00Z"))).toBe("2026-12-01T00:00:00.000Z");
  });
});
