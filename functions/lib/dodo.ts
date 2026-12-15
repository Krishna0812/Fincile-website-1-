import type { Env } from "./env";
import type { CcPaidPlan, PaidPlan, Product } from "./plans";

// Dodo Payments REST (website only). Credentials come from env; nothing is hardcoded.
export function dodoBaseUrl(env: Env): string {
  return env.DODO_PAYMENTS_ENVIRONMENT === "live_mode" ? "https://live.dodopayments.com" : "https://test.dodopayments.com";
}

export function dodoProductId(env: Env, product: Product, plan: PaidPlan | CcPaidPlan): string | undefined {
  const ids: Record<string, string | undefined> = product === "payments"
    ? { starter: env.DODO_PRODUCT_STARTER, growth: env.DODO_PRODUCT_GROWTH, scale: env.DODO_PRODUCT_SCALE }
    : { solo: env.DODO_PRODUCT_CC_SOLO, pro: env.DODO_PRODUCT_CC_PRO, firm: env.DODO_PRODUCT_CC_FIRM };
  return ids[plan];
}

/** Reverse of dodoProductId: which product and plan a Dodo product id sells. */
export function planForProductId(env: Env, productId: string | undefined): { product: Product; plan: string } | null {
  if (!productId) return null;
  const all: [Product, string][] = [["payments", "starter"], ["payments", "growth"], ["payments", "scale"], ["closechase", "solo"], ["closechase", "pro"], ["closechase", "firm"]];
  const hit = all.find(([product, plan]) => dodoProductId(env, product, plan as PaidPlan | CcPaidPlan) === productId);
  return hit ? { product: hit[0], plan: hit[1] } : null;
}

/** A failed Dodo call. code and detail come from Dodo's JSON error body when it has one. */
export class DodoError extends Error {
  constructor(readonly status: number, readonly code: string | null, readonly detail: string | null, label: string) {
    super(`Dodo ${label} failed: ${status}${code ? ` ${code}` : ""}`);
  }
}

async function dodoError(res: Response, label: string): Promise<DodoError> {
  const body = (await res.json().catch(() => null)) as { code?: unknown; message?: unknown } | null;
  const code = typeof body?.code === "string" ? body.code.slice(0, 80) : null;
  const detail = typeof body?.message === "string" ? body.message.slice(0, 200) : null;
  return new DodoError(res.status, code, detail, label);
}

/** Authenticated Dodo API call. Throws a DodoError with the status (and Dodo's code) on failure. */
export async function dodo<T>(env: Env, method: string, path: string, body?: unknown): Promise<T> {
  if (!env.DODO_PAYMENTS_API_KEY) throw new Error("Billing is not configured");
  const res = await fetch(`${dodoBaseUrl(env)}${path}`, {
    method,
    headers: { Authorization: `Bearer ${env.DODO_PAYMENTS_API_KEY}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw await dodoError(res, `${method} ${path.split("/")[1]}`);
  return (await res.json().catch(() => ({}))) as T;
}

/** Authenticated Dodo call that returns raw bytes, for PDFs. */
export async function dodoBytes(env: Env, path: string): Promise<ArrayBuffer> {
  if (!env.DODO_PAYMENTS_API_KEY) throw new Error("Billing is not configured");
  const res = await fetch(`${dodoBaseUrl(env)}${path}`, { headers: { Authorization: `Bearer ${env.DODO_PAYMENTS_API_KEY}` } });
  if (!res.ok) throw new Error(`Dodo GET ${path.split("/")[1]} failed: ${res.status}`);
  return res.arrayBuffer();
}

export async function createCheckoutUrl(
  env: Env,
  input: { userId: string; orgId: string; email: string; name: string; product: Product; plan: PaidPlan | CcPaidPlan }
): Promise<string> {
  const productId = dodoProductId(env, input.product, input.plan);
  if (!env.DODO_PAYMENTS_API_KEY || !productId || !env.WEBSITE_URL) {
    throw new Error("Billing is not configured");
  }
  const res = await fetch(`${dodoBaseUrl(env)}/checkouts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.DODO_PAYMENTS_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      product_cart: [{ product_id: productId, quantity: 1 }],
      customer: { email: input.email, name: input.name || input.email },
      // Back to the billing page, which reads the new subscription from Dodo at once (see /api/billing/sync).
      return_url: `${env.WEBSITE_URL}/app/billing?billing=return`,
      cancel_url: `${env.WEBSITE_URL}/pricing`,
      // The site promises a 14-day trial on paid plans; set it here so it holds whatever the product says.
      subscription_data: { trial_period_days: 14 },
      metadata: { website_user_id: input.userId, org_id: input.orgId, product: input.product, plan: input.plan },
    }),
  });
  if (!res.ok) throw new Error(`Dodo checkout failed: ${res.status}`);
  const body = (await res.json()) as { checkout_url?: string };
  if (!body.checkout_url) throw new Error("Dodo checkout returned no checkout_url");
  return body.checkout_url;
}

function base64ToBytes(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

// Standard Webhooks signature check (Dodo signs with this scheme).
// signed content = `${webhook-id}.${webhook-timestamp}.${rawBody}`; header `webhook-signature: v1,<base64 hmac>`.
export async function verifyDodoWebhook(secret: string, rawBody: string, headers: { id: string; timestamp: string; signature: string }): Promise<boolean> {
  if (!secret || !headers.id || !headers.timestamp || !headers.signature) return false;
  const ts = Number(headers.timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const keyB64 = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const key = await crypto.subtle.importKey("raw", base64ToBytes(keyB64), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${headers.id}.${headers.timestamp}.${rawBody}`));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));
  return headers.signature.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    if (version !== "v1" || !sig || sig.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
    return diff === 0;
  });
}
