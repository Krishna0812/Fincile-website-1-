import { accessFor, verifyWebhook, type DodoEnv } from "../_lib/dodo";

interface Event {
  type: string;
  timestamp: string;
  data: {
    subscription_id?: string;
    status?: string;
    next_billing_date?: string;
    metadata?: { plan?: string; email?: string };
    customer?: { email?: string; customer_id?: string };
  };
}

export const onRequestPost: PagesFunction<DodoEnv> = async ({ request, env }) => {
  const body = await request.text(); // raw body: the signature covers it exactly
  const id = request.headers.get("webhook-id") ?? "";
  const ok = await verifyWebhook(
    env.DODO_WEBHOOK_KEY ?? "",
    id,
    request.headers.get("webhook-timestamp") ?? "",
    request.headers.get("webhook-signature") ?? "",
    body,
  );
  if (!ok) return new Response("bad signature", { status: 401 });

  const evt = JSON.parse(body) as Event;
  const access = accessFor(evt.type, evt.data?.status);
  if (access === null) return new Response("ignored", { status: 200 });

  const email = (evt.data.customer?.email ?? evt.data.metadata?.email ?? "").toLowerCase();
  if (!email) return new Response("no email", { status: 200 }); // 2xx so Dodo does not retry forever

  // Dodo retries and may reorder: skip repeats and anything older than what is stored.
  if (await env.SUBSCRIPTIONS.get(`evt:${id}`)) return new Response("duplicate", { status: 200 });
  const key = `sub:${email}`;
  const prev = (await env.SUBSCRIPTIONS.get(key, "json")) as { eventAt: string; plan?: string } | null;
  if (prev && prev.eventAt > evt.timestamp) return new Response("stale", { status: 200 });

  await env.SUBSCRIPTIONS.put(
    key,
    JSON.stringify({
      access,
      plan: evt.data.metadata?.plan ?? prev?.plan,
      subscriptionId: evt.data.subscription_id,
      customerId: evt.data.customer?.customer_id,
      nextBillingDate: evt.data.next_billing_date,
      lastEvent: evt.type,
      eventAt: evt.timestamp,
    }),
  );
  await env.SUBSCRIPTIONS.put(`evt:${id}`, "1", { expirationTtl: 60 * 60 * 24 * 7 });
  return new Response("ok", { status: 200 });
};
