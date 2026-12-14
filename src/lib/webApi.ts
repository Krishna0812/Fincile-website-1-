// Website API client. Calls only /api/* routes served by this website (functions/). Never calls the Shopify app.
export type WebUser = { id: string; email: string; name: string; role: "user" | "admin"; plan: "free" | "starter" | "growth" | "scale"; plan_status: string };

export type Entitlements = { payments: WebUser['plan']; closechase: 'free' | 'solo' | 'pro' | 'firm' };
export type Me = { user: WebUser; entitlements: Entitlements; features: { closechase: boolean } };

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(status: number, message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: { "Content-Type": "application/json", ...(init.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error || `Request failed (${res.status})`, data as Record<string, unknown>);
  return data as T;
}

export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
