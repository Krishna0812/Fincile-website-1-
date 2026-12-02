// Website plan rules. Free: 1 reconciliation run per calendar month, 100 rows per file.
// Paid: unlimited runs, 10,000 rows per file. Enforced server-side only.
export const FREE_RUNS_PER_MONTH = 1;
export const FREE_MAX_ROWS = 100;
export const PAID_MAX_ROWS = 10_000;

export function maxRowsFor(plan: "free" | "paid"): number {
  return plan === "paid" ? PAID_MAX_ROWS : FREE_MAX_ROWS;
}

export function monthStartIso(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}
