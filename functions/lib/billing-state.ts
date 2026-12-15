// What a customer's billing looks like right now. Pure, so it can be unit tested.
// "state" drives the billing page, the app-wide banner and where the user is sent.

export type BillingState = "free" | "trialing" | "active" | "cancelling" | "past_due" | "cancelled";

export type PeriodRow = { current_period_end: string | null; trial_ends_at: string | null } | null | undefined;
export type SubRow = { plan: string; status: string; cancel_at_period_end: number | boolean; grace_until: string | null } | null | undefined;

export type BillingSummary = {
  state: BillingState;
  plan: string;
  /** Trial end, next renewal, end of access, or end of the grace period, depending on state. */
  date: string | null;
};

/** Trial end from a Dodo subscription: created_at + trial_period_days, if any. */
export function trialEndFrom(data: { created_at?: string; trial_period_days?: number }): string | null {
  const days = Number(data.trial_period_days || 0);
  const start = data.created_at ? Date.parse(data.created_at) : NaN;
  if (!(days > 0) || !Number.isFinite(start)) return null;
  return new Date(start + days * 86_400_000).toISOString();
}

const iso = (s: string | undefined | null) => (s && Number.isFinite(Date.parse(s)) ? new Date(Date.parse(s)).toISOString() : null);

/** The period dates to store for a Dodo subscription object. */
export function periodFrom(data: { created_at?: string; trial_period_days?: number; next_billing_date?: string }) {
  return { currentPeriodEnd: iso(data.next_billing_date), trialEndsAt: trialEndFrom(data) };
}

export function billingSummary(sub: SubRow, period: PeriodRow, effectivePlan: string, now = Date.now()): BillingSummary {
  const future = (s: string | null | undefined) => (s && Date.parse(s) > now ? s : null);
  if (!sub || effectivePlan === "free") {
    // Access has ended, or never started.
    return { state: sub && sub.status !== "active" ? "cancelled" : "free", plan: "free", date: null };
  }
  if (sub.status === "past_due") return { state: "past_due", plan: sub.plan, date: sub.grace_until };
  if (sub.status === "cancelled") return { state: "cancelling", plan: sub.plan, date: future(sub.grace_until) };
  if (sub.cancel_at_period_end) return { state: "cancelling", plan: sub.plan, date: future(period?.current_period_end) };
  const trialEnd = future(period?.trial_ends_at);
  if (trialEnd) return { state: "trialing", plan: sub.plan, date: trialEnd };
  return { state: "active", plan: sub.plan, date: future(period?.current_period_end) };
}
