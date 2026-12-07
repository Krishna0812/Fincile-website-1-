export interface DodoEnv {
  DODO_API_KEY: string;
  DODO_WEBHOOK_KEY: string;
  DODO_ENV?: "live" | "test"; // defaults to live
  SITE_URL?: string; // defaults to https://www.getfincile.com
  PRODUCT_STARTER?: string;
  PRODUCT_GROWTH?: string;
  PRODUCT_SCALE?: string;
  SUBSCRIPTIONS: KVNamespace;
}

export const PLANS = ["starter", "growth", "scale"] as const;
export type Plan = (typeof PLANS)[number];

export const dodoBase = (env: DodoEnv) =>
  env.DODO_ENV === "test" ? "https://test.dodopayments.com" : "https://live.dodopayments.com";

export const productFor = (env: DodoEnv, plan: Plan) =>
  ({ starter: env.PRODUCT_STARTER, growth: env.PRODUCT_GROWTH, scale: env.PRODUCT_SCALE })[plan];

// Statuses that grant access. Everything else revokes it.
const ACTIVE = new Set(["subscription.active", "subscription.renewed", "subscription.plan_changed", "subscription.unpaused"]);
const INACTIVE = new Set([
  "subscription.on_hold", "subscription.past_due", "subscription.paused",
  "subscription.cancelled", "subscription.failed", "subscription.expired",
]);

// Returns true/false for access, or null when the event does not change access.
export function accessFor(type: string, dataStatus?: string): boolean | null {
  if (ACTIVE.has(type)) return true;
  if (INACTIVE.has(type)) return false;
  if (type === "subscription.updated") return dataStatus === "active";
  return null;
}

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// Standard Webhooks: HMAC-SHA256 over "{id}.{timestamp}.{body}", 5 min tolerance.
export async function verifyWebhook(secret: string, id: string, ts: string, sigHeader: string, body: string, now = Date.now()) {
  if (!id || !ts || !sigHeader) return false;
  if (Math.abs(now / 1000 - Number(ts)) > 300) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    b64(secret.startsWith("whsec_") ? secret.slice(6) : secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const data = new TextEncoder().encode(`${id}.${ts}.${body}`);
  for (const part of sigHeader.split(" ")) {
    const [v, sig] = part.split(",");
    if (v !== "v1" || !sig) continue;
    // subtle.verify compares in constant time
    if (await crypto.subtle.verify("HMAC", key, b64(sig), data)) return true;
  }
  return false;
}
