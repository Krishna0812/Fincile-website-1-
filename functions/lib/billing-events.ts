// Decides what a Dodo subscription webhook does to a stored subscription row.
// Pure so it can be unit tested; the webhook handler only reads and writes D1.
import { GRACE_DAYS } from "./org";

export const SUBSCRIPTION_EVENTS = new Set([
  "subscription.active",
  "subscription.renewed",
  "subscription.plan_changed",
  "subscription.unpaused",
  "subscription.updated",
  "subscription.past_due",
  "subscription.on_hold",
  "subscription.cancelled",
  "subscription.expired",
  "subscription.failed",
  "subscription.paused",
]);

const GRANT = new Set(["subscription.active", "subscription.renewed", "subscription.plan_changed", "subscription.unpaused"]);
const END_NOW = new Set(["subscription.expired", "subscription.failed", "subscription.paused"]);

export type SubscriptionData = {
  subscription_id?: string;
  status?: string;
  cancel_at_next_billing_date?: boolean;
  next_billing_date?: string;
  past_due_ends_at?: string;
};

export type StoredSubscription = {
  status: string;
  dodo_subscription_id: string | null;
  last_event_at: string | null;
} | null;

export type RowChange = { status: "active" | "past_due" | "cancelled"; graceUntil: string | null; cancelAtPeriodEnd: boolean };

const future = (iso: string | undefined, now: number) => (iso && Date.parse(iso) > now ? new Date(Date.parse(iso)).toISOString() : null);
const graceFrom = (now: number) => new Date(now + GRACE_DAYS * 86_400_000).toISOString();

/** Maps a Dodo status (from subscription.updated) to an event we already handle. */
function eventForStatus(status: string | undefined): string | null {
  switch (status) {
    case "active": return "subscription.active";
    case "past_due": return "subscription.past_due";
    case "on_hold": return "subscription.on_hold";
    case "cancelled": return "subscription.cancelled";
    case "expired": return "subscription.expired";
    case "failed": return "subscription.failed";
    case "paused": return "subscription.paused";
    default: return null;
  }
}

/**
 * Returns the new row state, or null when the event must not change anything:
 * an older event arriving late, or an event about a previous subscription that
 * would otherwise switch off the customer's current one.
 */
export function decideSubscriptionChange(
  type: string,
  data: SubscriptionData,
  existing: StoredSubscription,
  eventAt: string | undefined,
  now = Date.now()
): RowChange | null {
  if (!SUBSCRIPTION_EVENTS.has(type)) return null;

  // Dodo does not promise delivery order. Ignore anything older than the last event applied.
  if (eventAt && existing?.last_event_at && Date.parse(eventAt) < Date.parse(existing.last_event_at)) return null;

  const isGrant = GRANT.has(type) || (type === "subscription.updated" && data.status === "active");
  // A cancel or failure on an old subscription must not end a newer one that is running.
  const otherSub = !!(existing?.dodo_subscription_id && data.subscription_id && existing.dodo_subscription_id !== data.subscription_id);
  if (otherSub && !isGrant && existing?.status !== "cancelled") return null;

  const effective = type === "subscription.updated" ? eventForStatus(data.status) : type;
  if (!effective) return null;
  const cancelAtPeriodEnd = !!data.cancel_at_next_billing_date;

  if (GRANT.has(effective)) return { status: "active", graceUntil: null, cancelAtPeriodEnd };
  // Payment failed. Dodo says access may continue until past_due_ends_at; otherwise give GRACE_DAYS.
  if (effective === "subscription.past_due") return { status: "past_due", graceUntil: future(data.past_due_ends_at, now) ?? graceFrom(now), cancelAtPeriodEnd };
  if (effective === "subscription.on_hold") return { status: "past_due", graceUntil: graceFrom(now), cancelAtPeriodEnd };
  // A cancelled plan keeps its paid time: access lasts until the period already paid for ends.
  if (effective === "subscription.cancelled") return { status: "cancelled", graceUntil: future(data.next_billing_date, now), cancelAtPeriodEnd: false };
  if (END_NOW.has(effective)) return { status: "cancelled", graceUntil: null, cancelAtPeriodEnd: false };
  return null;
}
