// Signed tokens for upload links and team invites: `<id>.<HMAC-SHA256(secret, purpose:id)>`, base64url.
// Nothing secret is stored; the server rebuilds the token from the row id when it needs to email it again.
const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomId(bytes = 16): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return b64url(b);
}

async function mac(secret: string, purpose: string, id: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${purpose}:${id}`))));
}

export async function signToken(secret: string, purpose: string, id: string): Promise<string> {
  if (!secret || secret.length < 32) throw new Error("UPLOAD_LINK_SECRET must be at least 32 characters");
  return `${id}.${await mac(secret, purpose, id)}`;
}

/** Returns the id when the signature matches, else null. Constant-time compare. */
export async function verifyToken(secret: string | undefined, purpose: string, token: string): Promise<string | null> {
  if (!secret || secret.length < 32 || token.length > 200) return null;
  const [id, sig, extra] = token.split(".");
  if (!id || !sig || extra !== undefined || !/^[A-Za-z0-9_-]+$/.test(id)) return null;
  const expected = await mac(secret, purpose, id);
  if (sig.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0 ? id : null;
}
