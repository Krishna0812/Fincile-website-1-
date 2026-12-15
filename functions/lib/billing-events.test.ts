// @vitest-environment node
import { describe, expect, it } from "vitest";
import { decideSubscriptionChange as decide } from "./billing-events";
import { effectivePlan } from "./org";

const now = Date.parse("2026-12-14T00:00:00Z");
const row = (status: string, sub = "sub_1", last: string | null = "2026-12-10T00:00:00Z") => ({ status, dodo_subscription_id: sub, last_event_at: last });
const at = "2026-12-13T00:00:00Z";

describe("Dodo subscription webhooks", () => {
  it("turns access on for a new subscription, renewal, plan change and unpause", () => {
    for (const t of ["subscription.active", "subscription.renewed", "subscription.plan_changed", "subscription.unpaused"]) {
      expect(decide(t, { subscription_id: "sub_1" }, null, at, now)?.status).toBe("active");
    }
  });

  it("keeps access through a failed payment, until Dodo's past-due end or 7 days", () => {
    expect(decide("subscription.past_due", { subscription_id: "sub_1", past_due_ends_at: "2026-12-20T00:00:00Z" }, row("active"), at, now))
      .toEqual({ status: "past_due", graceUntil: "2026-12-20T00:00:00.000Z", cancelAtPeriodEnd: false });
    expect(decide("subscription.on_hold", { subscription_id: "sub_1" }, row("active"), at, now)?.graceUntil).toBe("2026-12-21T00:00:00.000Z");
  });

  it("lets a cancelled customer keep the time already paid for, then ends it", () => {
    const c = decide("subscription.cancelled", { subscription_id: "sub_1", next_billing_date: "2026-12-30T00:00:00Z" }, row("active"), at, now)!;
    expect(c.status).toBe("cancelled");
    const stored = { product: "payments" as const, plan: "growth", status: c.status, grace_until: c.graceUntil };
    expect(effectivePlan("payments", stored, now)).toBe("growth");
    expect(effectivePlan("payments", stored, Date.parse("2026-12-31T00:00:00Z"))).toBe("free");
    // Cancelled at the end of the period: nothing left to keep.
    const end = decide("subscription.cancelled", { subscription_id: "sub_1", next_billing_date: "2026-12-13T00:00:00Z" }, row("active"), at, now)!;
    expect(effectivePlan("payments", { product: "payments", plan: "growth", status: end.status, grace_until: end.graceUntil }, now)).toBe("free");
  });

  it("ends access at once on expired, failed and paused", () => {
    for (const t of ["subscription.expired", "subscription.failed", "subscription.paused"]) {
      expect(decide(t, { subscription_id: "sub_1" }, row("active"), at, now)).toEqual({ status: "cancelled", graceUntil: null, cancelAtPeriodEnd: false });
    }
  });

  it("records a cancel-at-period-end set in Dodo's portal without ending access", () => {
    expect(decide("subscription.updated", { subscription_id: "sub_1", status: "active", cancel_at_next_billing_date: true }, row("active"), at, now))
      .toEqual({ status: "active", graceUntil: null, cancelAtPeriodEnd: true });
  });

  it("ignores a late event that is older than the last one applied", () => {
    expect(decide("subscription.active", { subscription_id: "sub_1" }, row("cancelled", "sub_1", "2026-12-13T12:00:00Z"), at, now)).toBeNull();
  });

  it("does not let an old subscription's cancel switch off a newer one", () => {
    expect(decide("subscription.expired", { subscription_id: "sub_old" }, row("active", "sub_new"), at, now)).toBeNull();
    expect(decide("subscription.active", { subscription_id: "sub_new" }, row("cancelled", "sub_old"), at, now)?.status).toBe("active");
  });

  it("ignores events it does not know", () => {
    expect(decide("subscription.update_payment_method", { subscription_id: "sub_1" }, row("active"), at, now)).toBeNull();
    expect(decide("subscription.updated", { subscription_id: "sub_1", status: "pending" }, row("active"), at, now)).toBeNull();
  });
});
