import { safeNext } from "./email-check";

export const STATE_COOKIE = "fincile_google_state";

/** Redirect URI registered in Google Cloud: <site origin>/api/auth/google/callback. */
export const redirectUri = (request: Request) => `${new URL(request.url).origin}/api/auth/google/callback`;

export function readState(request: Request): { state: string; next: string } | null {
  const m = (request.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${STATE_COOKIE}=([^;]+)`));
  if (!m) return null;
  const [state, next] = decodeURIComponent(m[1]).split("|");
  return state ? { state, next: safeNext(next) } : null;
}

export type GoogleIdentity = { sub: string; email: string; name: string };

/**
 * Reads the id_token Google returned from its token endpoint over TLS. Per Google's docs, a token taken
 * straight from that endpoint need not have its signature checked; we still check issuer, audience and expiry.
 */
export function parseIdToken(idToken: string, clientId: string): GoogleIdentity | null {
  try {
    const part = idToken.split(".")[1];
    const claims = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((part.length + 3) % 4)));
    if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") return null;
    if (claims.aud !== clientId || typeof claims.exp !== "number" || claims.exp * 1000 < Date.now()) return null;
    if (claims.email_verified !== true || typeof claims.email !== "string" || typeof claims.sub !== "string") return null;
    return { sub: claims.sub, email: claims.email.toLowerCase(), name: String(claims.name || "").slice(0, 120) };
  } catch {
    return null;
  }
}
