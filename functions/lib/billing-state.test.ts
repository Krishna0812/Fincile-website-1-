import { describe, expect, it } from "vitest";
import { billingSummary, periodFrom, trialEndFrom } from "./billing-state";

const NOW = Date.parse("2026-12-15T00:00:00Z");
const day = 86_400_000;
const at = (d: number) => new Date(NOW + d * day).toISOString();
const sub = (extra: Record<string, unknown> = {}) => ({ plan: "growth", status: "active", cancel_at_period_end: 0, grace_until: null, ...extra });

describe("billing state", () => {
  it("trial end is created_at plus trial days", () => {
    expect(trialEndFrom({ created_at: "2026-12-01T00:00:00Z", trial_period_days: 14 })).toBe("2026-12-15T00:00:00.000Z");
    expect(trialEndFrom({ created_at: "2026-12-01T00:00:00Z", trial_period_days: 0 })).toBeNull();
    expect(trialEndFrom({ trial_period_days: 14 })).toBeNull();
  });
  it("period end comes from next_billing_date", () => {
    expect(periodFrom({ next_billing_date: "2027-01-15T00:00:00Z" }).currentPeriodEnd).toBe("2027-01-15T00:00:00.000Z");
    expect(periodFrom({}).currentPeriodEnd).toBeNull();
  });
  it("covers every state", () => {
    expect(billingSummary(null, null, "free", NOW)).toEqual({ state: "free", plan: "free", date: null });
    expect(billingSummary(sub(), { trial_ends_at: at(5), current_period_end: at(5) }, "growth", NOW)).toEqual({ state: "trialing", plan: "growth", date: at(5) });
    expect(billingSummary(sub(), { trial_ends_at: at(-5), current_period_end: at(25) }, "growth", NOW)).toEqual({ state: "active", plan: "growth", date: at(25) });
    expect(billingSummary(sub({ cancel_at_period_end: 1 }), { trial_ends_at: null, current_period_end: at(10) }, "growth", NOW).state).toBe("cancelling");
    expect(billingSummary(sub({ status: "cancelled", grace_until: at(3) }), null, "growth", NOW)).toEqual({ state: "cancelling", plan: "growth", date: at(3) });
    expect(billingSummary(sub({ status: "past_due", grace_until: at(7) }), null, "growth", NOW)).toEqual({ state: "past_due", plan: "growth", date: at(7) });
    expect(billingSummary(sub({ status: "cancelled" }), null, "free", NOW)).toEqual({ state: "cancelled", plan: "free", date: null });
  });
});
