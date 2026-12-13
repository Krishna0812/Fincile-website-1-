import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { MAX_PAYOUT_FILES, gatewaysLabel, readPayoutFiles } from "./payout-files";
import { reconcileCsvs } from "./reconciliation";

const stripe = readFileSync(path.resolve("e2e/fixtures/stripe.csv"), "utf8");
const paypal = readFileSync(path.resolve("e2e/fixtures/paypal.csv"), "utf8");
const orders = readFileSync(path.resolve("e2e/fixtures/orders-multi.csv"), "utf8");

describe("payment files per audit", () => {
  it("still accepts the old single gatewayCsv field", () => {
    const r = readPayoutFiles({ gatewayCsv: stripe }, 100);
    expect(r.ok && r.files.map((f) => f.processorType)).toEqual(["stripe"]);
  });

  it("accepts several payment files and detects each gateway", () => {
    const r = readPayoutFiles({ gatewayCsvs: [{ csv: stripe, name: "stripe.csv" }, { csv: paypal, name: "paypal.csv" }] }, 100);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.files.map((f) => f.processorType)).toEqual(["stripe", "paypal"]);
    expect(gatewaysLabel(r.files)).toBe("stripe, paypal");
  });

  it("rejects no files, an empty file and too many files", () => {
    expect(readPayoutFiles({}, 100)).toMatchObject({ ok: false, status: 400 });
    expect(readPayoutFiles({ gatewayCsvs: [{ csv: " ", name: "blank.csv" }] }, 100)).toMatchObject({ ok: false, error: "blank.csv is empty" });
    const many = Array.from({ length: MAX_PAYOUT_FILES + 1 }, () => ({ csv: stripe }));
    expect(readPayoutFiles({ gatewayCsvs: many }, 100)).toMatchObject({ ok: false, status: 400 });
  });

  it("applies the plan row limit to each file", () => {
    expect(readPayoutFiles({ gatewayCsvs: [{ csv: stripe, name: "stripe.csv" }] }, 1)).toMatchObject({ ok: false, status: 413 });
  });
});

describe("one audit across Stripe and PayPal", () => {
  const run = (sources: Array<{ csv: string; processorType: "stripe" | "paypal"; processorFileName: string }>) =>
    reconcileCsvs({ merchantId: "m1", runId: "r1", merchantName: "Test store", shopifyCsv: orders, processorCsvs: sources, processorType: sources[0].processorType, processorFileName: sources[0].processorFileName });

  it("with only the Stripe file, PayPal orders can't be checked", () => {
    const { exceptions } = run([{ csv: stripe, processorType: "stripe", processorFileName: "stripe.csv" }]);
    const paypalRows = exceptions.filter((e) => e.gateway === "paypal").map((e) => [e.orderId, e.issueType]);
    expect(paypalRows).toEqual([["1004", "Missing Gateway Export"], ["1005", "Missing Gateway Export"]]);
  });

  it("with both files, PayPal orders are checked too", () => {
    const { report, exceptions } = run([
      { csv: stripe, processorType: "stripe", processorFileName: "stripe.csv" },
      { csv: paypal, processorType: "paypal", processorFileName: "paypal.csv" },
    ]);
    const issues = exceptions.filter((e) => e.category === "Issue").map((e) => [e.orderId, e.issueType]);
    expect(issues).toEqual([["1002", "Duplicate Charge"], ["1003", "Missing Payment"], ["1005", "Missing Payment"]]);
    expect(exceptions.some((e) => e.issueType === "Missing Gateway Export")).toBe(false);
    expect(report.totalTransactions).toBe(5);
  });
});
