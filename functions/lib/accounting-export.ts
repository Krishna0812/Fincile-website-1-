import type { GatewayTransaction } from "./types";

// Payout summaries for QuickBooks Online and Xero journal import.
// One balanced journal per settlement date and currency:
//   Dr Clearing (net), Dr Fees, Dr Refunds, Dr Chargebacks, Cr Sales.

export type PayoutSummary = {
  date: string; // YYYY-MM-DD
  currency: string;
  salesCents: number;
  refundsCents: number;
  feesCents: number;
  chargebacksCents: number; // withdrawn minus reinstated
  netCents: number; // sales - refunds - fees - chargebacks
  transactions: number;
};

export type ExportAccounts = { clearing: string; sales: string; refunds: string; fees: string; chargebacks: string };
export type ExportOptions = { format: "quickbooks" | "xero"; accounts: ExportAccounts; taxRate?: string; dateOrder?: "dmy" | "mdy" };

export const DEFAULT_ACCOUNTS: Record<ExportOptions["format"], ExportAccounts> = {
  // QuickBooks matches on account name.
  quickbooks: { clearing: "Payment Clearing", sales: "Sales", refunds: "Refunds", fees: "Merchant Fees", chargebacks: "Chargebacks" },
  // Xero matches on account code. These are placeholders; users set their own chart codes.
  xero: { clearing: "610", sales: "200", refunds: "210", fees: "404", chargebacks: "405" },
};

export function summarizePayouts(transactions: GatewayTransaction[]): PayoutSummary[] {
  const byKey = new Map<string, PayoutSummary>();
  for (const t of transactions) {
    // Payout rows are transfers to the bank, not income; unknown/adjustment rows have no reliable direction.
    if (!["charge", "refund", "dispute", "fee"].includes(t.transactionType)) continue;
    const date = (t.settlementAt || t.occurredAt || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const key = `${date}|${t.currency}`;
    const s = byKey.get(key) ?? { date, currency: t.currency, salesCents: 0, refundsCents: 0, feesCents: 0, chargebacksCents: 0, netCents: 0, transactions: 0 };
    if (t.transactionType === "charge") s.salesCents += t.amountCents;
    if (t.transactionType === "refund") s.refundsCents += t.amountCents;
    // Dispute amountCents is signed: negative = funds withdrawn.
    if (t.transactionType === "dispute") s.chargebacksCents -= t.amountCents;
    s.feesCents += t.transactionType === "fee" ? t.amountCents : t.feeAmountCents;
    s.transactions += 1;
    byKey.set(key, s);
  }
  return [...byKey.values()]
    .map((s) => ({ ...s, netCents: s.salesCents - s.refundsCents - s.feesCents - s.chargebacksCents }))
    .sort((a, b) => (a.date === b.date ? a.currency.localeCompare(b.currency) : a.date.localeCompare(b.date)));
}

// Lines with a signed amount: positive = debit, negative = credit. Sums to zero.
function journalLines(s: PayoutSummary, a: ExportAccounts): Array<{ account: string; description: string; cents: number }> {
  return [
    { account: a.clearing, description: "Net payout", cents: s.netCents },
    { account: a.fees, description: "Payment fees", cents: s.feesCents },
    { account: a.refunds, description: "Refunds", cents: s.refundsCents },
    { account: a.chargebacks, description: "Chargebacks", cents: s.chargebacksCents },
    { account: a.sales, description: "Gross sales", cents: -s.salesCents },
  ].filter((l) => l.cents !== 0);
}

const amount = (cents: number) => (cents / 100).toFixed(2);
// Leading = + - @ would run as formulas in a spreadsheet; numbers are written unquoted and never reach here.
const text = (v: string) => `"${v.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;

function formatDate(iso: string, order: "dmy" | "mdy"): string {
  const [y, m, d] = iso.split("-");
  return order === "dmy" ? `${d}/${m}/${y}` : `${m}/${d}/${y}`;
}

// shortcut: one file for all journals; QuickBooks imports up to 1,000 rows per file, split the export by date range if users hit that.
export function toJournalCsv(summaries: PayoutSummary[], opts: ExportOptions): string {
  const order = opts.dateOrder ?? (opts.format === "xero" ? "dmy" : "mdy");
  const rows: string[] = [];
  if (opts.format === "quickbooks") {
    rows.push("Journal No,Journal Date,Currency,Account Name,Debits,Credits,Description");
    summaries.forEach((s, i) => {
      const no = `FIN-${s.date.replace(/-/g, "")}-${s.currency}-${i + 1}`;
      for (const l of journalLines(s, opts.accounts)) {
        const debit = l.cents > 0 ? amount(l.cents) : "";
        const credit = l.cents < 0 ? amount(-l.cents) : "";
        rows.push([text(no), formatDate(s.date, order), s.currency, text(l.account), debit, credit, text(`Fincile payout ${s.date}: ${l.description}`)].join(","));
      }
    });
  } else {
    rows.push("*Narration,*Date,Description,*AccountCode,*TaxRate,*Amount");
    const tax = opts.taxRate || "Tax Exempt";
    for (const s of summaries) {
      for (const l of journalLines(s, opts.accounts)) {
        rows.push([text(`Fincile payout ${s.date} ${s.currency}`), formatDate(s.date, order), text(l.description), text(l.account), text(tax), amount(l.cents)].join(","));
      }
    }
  }
  return rows.join("\n");
}
