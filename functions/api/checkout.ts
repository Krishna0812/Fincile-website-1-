import { PLANS, dodoBase, productFor, type DodoEnv, type Plan } from "../_lib/dodo";

export const onRequestPost: PagesFunction<DodoEnv> = async ({ request, env }) => {
  const json = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

  const { plan, email } = (await request.json().catch(() => ({}))) as { plan?: string; email?: string };
  if (!PLANS.includes(plan as Plan)) return json({ error: "Unknown plan." }, 400);
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Enter a valid email." }, 400);

  const productId = productFor(env, plan as Plan);
  if (!env.DODO_API_KEY || !productId) return json({ error: "Checkout is not configured." }, 500);

  const site = env.SITE_URL ?? "https://www.getfincile.com";
  const res = await fetch(`${dodoBase(env)}/checkouts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.DODO_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      product_cart: [{ product_id: productId, quantity: 1 }],
      customer: { email },
      return_url: `${site}/checkout/success`,
      cancel_url: `${site}/pricing`,
      metadata: { plan, email: email.toLowerCase() },
    }),
  });
  const out = (await res.json().catch(() => null)) as { checkout_url?: string } | null;
  if (!res.ok || !out?.checkout_url) {
    console.error("dodo checkout failed", res.status, JSON.stringify(out));
    return json({ error: "Could not start checkout. Try again." }, 502);
  }
  return json({ url: out.checkout_url });
};
