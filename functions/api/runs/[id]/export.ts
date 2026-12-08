import type { Env } from "../../../lib/env";
import { getSessionUser } from "../../../lib/auth";
import { fail } from "../../../lib/http";
import { DEFAULT_ACCOUNTS, toJournalCsv, type ExportAccounts, type PayoutSummary } from "../../../lib/accounting-export";

// GET /api/runs/:id/export?format=quickbooks|xero&clearing=&sales=&refunds=&fees=&chargebacks=&taxRate=&dateOrder=dmy|mdy
export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  if (!user.accounting_export) return fail(402, "The QuickBooks and Xero export is an add-on. Add it from this page.");

  const q = new URL(request.url).searchParams;
  const format = q.get("format");
  if (format !== "quickbooks" && format !== "xero") return fail(400, "format must be quickbooks or xero");
  const dateOrder = q.get("dateOrder");
  if (dateOrder && dateOrder !== "dmy" && dateOrder !== "mdy") return fail(400, "dateOrder must be dmy or mdy");

  const accounts = { ...DEFAULT_ACCOUNTS[format] };
  for (const key of Object.keys(accounts) as Array<keyof ExportAccounts>) {
    const v = q.get(key)?.trim();
    if (v) accounts[key] = v.slice(0, 100);
  }

  // Owner check in the query: another user's run id returns 404.
  const row = await env.DB.prepare("SELECT payouts_json FROM runs WHERE id = ? AND user_id = ?")
    .bind(String(params.id), user.id)
    .first<{ payouts_json: string | null }>();
  if (!row) return fail(404, "Run not found");
  if (!row.payouts_json) return fail(409, "This audit ran before export existed. Run it again to export it.");
  const summaries = JSON.parse(row.payouts_json) as PayoutSummary[];
  if (summaries.length === 0) return fail(422, "No settled charges, refunds or fees in this audit to export.");

  const csv = toJournalCsv(summaries, { format, accounts, taxRate: q.get("taxRate")?.slice(0, 60) || undefined, dateOrder: (dateOrder || undefined) as "dmy" | "mdy" | undefined });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fincile-${format}-journals-${String(params.id).slice(0, 8)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
};
