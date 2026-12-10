import type { Env } from "./env";
import type { WebUser } from "./auth";
import type { CcPlan } from "./plans";
import type { Role } from "./org";

// Set by functions/api/closechase/_middleware.ts for every CloseChase route.
export type CcData = { user: WebUser; orgId: string; role: Role; plan: CcPlan };

export const BUILTIN_DOC_TYPES = [
  { id: "bank_statements", name: "Bank statements" },
  { id: "credit_card_statements", name: "Credit card statements" },
  { id: "sales_invoices", name: "Sales invoices" },
  { id: "purchase_invoices", name: "Purchase invoices" },
  { id: "expense_receipts", name: "Expense receipts" },
  { id: "payroll_reports", name: "Payroll reports" },
  { id: "loan_statements", name: "Loan statements" },
  { id: "tax_documents", name: "Tax documents" },
  { id: "other", name: "Other supporting documents" },
] as const;

// Stored statuses. "overdue" is never stored: it is derived from the due date.
export const REQUEST_STATUSES = ["not_requested", "requested", "received", "under_review", "accepted", "rejected", "missing"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export type EffectiveStatus = RequestStatus | "overdue";
export const isRequestStatus = (s: unknown): s is RequestStatus => REQUEST_STATUSES.includes(s as RequestStatus);

// Still waiting on the client.
const OUTSTANDING: ReadonlySet<string> = new Set(["requested", "rejected", "missing"]);

export function effectiveStatus(status: RequestStatus, dueAt: string, now = Date.now()): EffectiveStatus {
  return OUTSTANDING.has(status) && Date.parse(dueAt) < now ? "overdue" : status;
}

// Completion counts accepted documents only. An upload alone never completes a cycle.
export function cycleProgress(statuses: RequestStatus[]): { total: number; accepted: number; percent: number; complete: boolean } {
  const total = statuses.filter((s) => s !== "not_requested").length;
  const accepted = statuses.filter((s) => s === "accepted").length;
  return { total, accepted, percent: total ? Math.round((accepted / total) * 100) : 0, complete: total > 0 && accepted === total };
}

export const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
export const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
export const SCHEDULES = ["monthly", "quarterly", "none"] as const;

export function str(value: unknown, max: number): string {
  return String(value ?? "").trim().slice(0, max);
}

// Resolves built-in and the org's custom types. Unknown ids are dropped.
export async function docTypeNames(env: Env, orgId: string, ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>(BUILTIN_DOC_TYPES.map((t) => [t.id, t.name]));
  const { results } = await env.DB.prepare("SELECT id, name FROM cc_document_types WHERE org_id = ?").bind(orgId).all<{ id: string; name: string }>();
  for (const r of results) names.set(r.id, r.name);
  return new Map(ids.filter((id) => names.has(id)).map((id) => [id, names.get(id)!]));
}

export function eventStmt(
  env: Env,
  e: { orgId: string; actor: string; action: string; detail?: string; clientId?: string | null; cycleId?: string | null; requestId?: string | null }
): D1PreparedStatement {
  return env.DB.prepare(
    "INSERT INTO cc_events (id, org_id, client_id, cycle_id, request_id, actor_user_id, action, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(crypto.randomUUID(), e.orgId, e.clientId ?? null, e.cycleId ?? null, e.requestId ?? null, e.actor, e.action, e.detail ?? "", new Date().toISOString());
}

export async function activeClientCount(env: Env, orgId: string): Promise<number> {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM cc_clients WHERE org_id = ? AND archived_at IS NULL").bind(orgId).first<{ n: number }>();
  return row?.n ?? 0;
}
