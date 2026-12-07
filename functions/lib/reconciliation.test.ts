import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseCsvHeaders } from "./csv";
import { detectGateway } from "./gateway-adapters";
import { reconcileCsvs } from "./reconciliation";

// The website owns this engine; these checks pin its behaviour on a known file pair.
const orders = readFileSync(path.resolve("e2e/fixtures/orders.csv"), "utf8");
const stripe = readFileSync(path.resolve("e2e/fixtures/stripe.csv"), "utf8");

describe("reconciliation engine", () => {
  it("detects a Stripe export from its headers", () => {
    expect(detectGateway(parseCsvHeaders(stripe))).toBe("stripe");
  });

  it("flags the duplicate charge and the missing payment, and nothing else", () => {
    const { report, exceptions } = reconcileCsvs({
      merchantId: "m1", runId: "r1", merchantName: "Test store",
      shopifyCsv: orders, processorCsv: stripe, processorType: "stripe", processorFileName: "stripe.csv",
    });
    expect(report.totalTransactions).toBe(3);
    expect(report.totalIssues).toBe(2);
    expect(report.totalLossCents).toBe(12_550); // $80.50 charged twice + $45.00 never charged
    const issues = exceptions.filter((e) => e.category === "Issue").map((e) => [e.orderId, e.issueType, e.varianceCents]);
    expect(issues).toEqual([["1002", "Duplicate Charge", 8050], ["1003", "Missing Payment", 4500]]);
  });
});
