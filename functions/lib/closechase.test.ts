// @vitest-environment node
import { describe, expect, it } from "vitest";
import { cycleProgress, effectiveStatus } from "./closechase";
import { effectivePlan } from "./org";
import { CC_LIMITS } from "./plans";

const now = Date.parse("2026-12-11T00:00:00Z");

describe("CloseChase completion", () => {
  it("counts only accepted documents; uploads alone never complete a cycle", () => {
    expect(cycleProgress(["received", "under_review", "accepted"])).toEqual({ total: 3, accepted: 1, percent: 33, complete: false });
    expect(cycleProgress(["accepted", "accepted", "not_requested"])).toEqual({ total: 2, accepted: 2, percent: 100, complete: true });
  });
  it("is never complete with nothing required", () => {
    expect(cycleProgress([]).complete).toBe(false);
    expect(cycleProgress(["not_requested"]).complete).toBe(false);
  });
});

describe("overdue status", () => {
  it("marks outstanding items past the due date as overdue", () => {
    for (const s of ["requested", "rejected", "missing"] as const) expect(effectiveStatus(s, "2026-12-10T23:59:59Z", now)).toBe("overdue");
  });
  it("leaves received, accepted and future items alone", () => {
    expect(effectiveStatus("received", "2026-12-01T00:00:00Z", now)).toBe("received");
    expect(effectiveStatus("accepted", "2026-12-01T00:00:00Z", now)).toBe("accepted");
    expect(effectiveStatus("requested", "2026-12-20T00:00:00Z", now)).toBe("requested");
  });
});

describe("entitlements", () => {
  const row = (status: string, grace_until: string | null = null) => ({ product: "closechase" as const, plan: "pro", status, grace_until });
  it("grants an active plan", () => expect(effectivePlan("closechase", row("active"), now)).toBe("pro"));
  it("keeps the plan during the grace period, then drops to free", () => {
    expect(effectivePlan("closechase", row("past_due", "2026-12-15T00:00:00Z"), now)).toBe("pro");
    expect(effectivePlan("closechase", row("past_due", "2026-12-01T00:00:00Z"), now)).toBe("free");
  });
  it("drops cancelled and unknown plans to free", () => {
    expect(effectivePlan("closechase", row("cancelled"), now)).toBe("free");
    expect(effectivePlan("closechase", { ...row("active"), plan: "starter" }, now)).toBe("free");
    expect(effectivePlan("closechase", null, now)).toBe("free");
  });
  it("matches the published client limits", () => {
    expect([CC_LIMITS.free, CC_LIMITS.solo, CC_LIMITS.pro, CC_LIMITS.firm].map((l) => l.activeClients)).toEqual([1, 10, 30, 75]);
  });
});
