import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_ACCOUNTS, summarizePayouts, toJournalCsv } from "./accounting-export";
import { reconcileCsvs } from "./reconciliation";
import type { GatewayTransaction } from "./types";

const tx = (p: Partial<GatewayTransaction>): GatewayTransaction => ({
  id: "x", runId: "r", merchantId: "m", gatewayType: "stripe", transactionType: "charge", status: "available",
  amountCents: 0, currency: "USD", feeAmountCents: 0, netAmountCents: 0, rawPayloadJson: "{}", createdAt: "", ...p,
});

describe("summarizePayouts", () => {
  it("groups by settlement date and currency and balances", () => {
    const s = summarizePayouts([
      tx({ amountCents: 10000, feeAmountCents: 320, settlementAt: "2026-11-05" }),
      tx({ amountCents: 5000, feeAmountCents: 175, settlementAt: "2026-11-05" }),
      tx({ transactionType: "refund", amountCents: 2000, settlementAt: "2026-11-05" }),
      tx({ transactionType: "dispute", amountCents: -3000, feeAmountCents: 1500, settlementAt: "2026-11-05" }),
      tx({ transactionType: "payout", amountCents: 99999, settlementAt: "2026-11-05" }),
      tx({ amountCents: 700, currency: "EUR", settlementAt: "2026-11-05" }),
    ]);
    expect(s).toHaveLength(2);
    const usd = s.find((x) => x.currency === "USD")!;
    expect(usd).toMatchObject({ salesCents: 15000, refundsCents: 2000, feesCents: 1995, chargebacksCents: 3000, netCents: 8005, transactions: 4 });
  });

  it("builds from the real e2e fixtures", () => {
    const { gatewayTransactions } = reconcileCsvs({
      merchantId: "m", runId: "r", merchantName: "t", processorType: "stripe", processorFileName: "s.csv",
      shopifyCsv: readFileSync("e2e/fixtures/orders.csv", "utf8"), processorCsv: readFileSync("e2e/fixtures/stripe.csv", "utf8"),
    });
    const s = summarizePayouts(gatewayTransactions);
    expect(s.length).toBeGreaterThan(0);
    for (const x of s) expect(x.netCents).toBe(x.salesCents - x.refundsCents - x.feesCents - x.chargebacksCents);
  });
});

describe("toJournalCsv", () => {
  const s = summarizePayouts([
    tx({ amountCents: 10000, feeAmountCents: 320, settlementAt: "2026-11-05" }),
    tx({ transactionType: "refund", amountCents: 2000, settlementAt: "2026-11-05" }),
  ]);

  it("writes balanced QuickBooks journals", () => {
    const csv = toJournalCsv(s, { format: "quickbooks", accounts: DEFAULT_ACCOUNTS.quickbooks });
    const lines = csv.split("\n");
    expect(lines[0]).toBe("Journal No,Journal Date,Currency,Account Name,Debits,Credits,Description");
    expect(lines[1]).toContain("11/05/2026");
    const cols = lines.slice(1).map((l) => l.split(","));
    const debits = cols.reduce((n, c) => n + Number(c[4] || 0), 0);
    const credits = cols.reduce((n, c) => n + Number(c[5] || 0), 0);
    expect(debits.toFixed(2)).toBe(credits.toFixed(2));
    expect(credits).toBe(100);
  });

  it("writes Xero journals that sum to zero, debits positive", () => {
    const csv = toJournalCsv(s, { format: "xero", accounts: DEFAULT_ACCOUNTS.xero, taxRate: "No VAT" });
    const lines = csv.split("\n");
    expect(lines[0]).toBe("*Narration,*Date,Description,*AccountCode,*TaxRate,*Amount");
    expect(lines[1]).toContain("05/11/2026");
    expect(lines[1]).toContain('"No VAT"');
    const sum = lines.slice(1).reduce((n, l) => n + Number(l.split(",").at(-1)), 0);
    expect(Math.abs(sum)).toBeLessThan(0.001);
  });

  it("neutralises spreadsheet formulas in account names", () => {
    const csv = toJournalCsv(s, { format: "quickbooks", accounts: { ...DEFAULT_ACCOUNTS.quickbooks, sales: "=HYPERLINK(1)" } });
    expect(csv).toContain(`"'=HYPERLINK(1)"`);
  });
});
