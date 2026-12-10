import type { Env } from "./env";

/** Fixed-window counter in D1. Returns false once `limit` hits arrive in the current window. */
export async function allow(env: Env, key: string, limit: number, windowSeconds: number, now = Date.now()): Promise<boolean> {
  const windowStart = Math.floor(now / 1000 / windowSeconds) * windowSeconds;
  const row = await env.DB.prepare(
    "INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1) ON CONFLICT (key, window_start) DO UPDATE SET count = count + 1 RETURNING count"
  ).bind(key, windowStart).first<{ count: number }>();
  return (row?.count ?? 1) <= limit;
}

export function clientIp(request: Request): string {
  return request.headers.get("cf-connecting-ip") || "unknown";
}
