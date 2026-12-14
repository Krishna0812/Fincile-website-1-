import type { Env } from "../../../lib/env";
import { fail } from "../../../lib/http";
import { randomId } from "../../../lib/tokens";
import { safeNext } from "../../../lib/email-check";
import { STATE_COOKIE, redirectUri } from "../../../lib/google";

// Sends the browser to Google's sign-in page. A random state in a short cookie stops forged callbacks.
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return fail(404, "Google sign-in is not set up");
  const state = randomId();
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(request),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  }).toString();
  return new Response(null, {
    status: 302,
    headers: {
      Location: url.toString(),
      "Cache-Control": "no-store",
      "Set-Cookie": `${STATE_COOKIE}=${encodeURIComponent(`${state}|${next}`)}; Path=/api/auth/google; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
    },
  });
};
