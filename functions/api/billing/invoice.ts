import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail } from "../../lib/http";
import { dodoBytes } from "../../lib/dodo";
import { canManage, getMembership } from "../../lib/org";

// Invoice PDF for one payment. Only payments stored for the caller's organization can be fetched.
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  const { orgId, role } = await getMembership(env, user);
  if (!canManage(role)) return fail(403, "Only the account owner or an admin can see invoices");
  const id = new URL(request.url).searchParams.get("id") || "";
  const row = await env.DB.prepare("SELECT id FROM billing_payments WHERE id = ? AND org_id = ? AND kind = 'payment' AND status = 'succeeded'")
    .bind(id, orgId).first<{ id: string }>();
  if (!row) return fail(404, "Invoice not found");
  try {
    const pdf = await dodoBytes(env, `/invoices/payments/${encodeURIComponent(row.id)}`);
    return new Response(pdf, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="fincile-invoice-${row.id.replace(/[^A-Za-z0-9_-]/g, "")}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("invoice download failed", error);
    return fail(503, "The invoice is not available right now. Try again or email support@getfincile.com.");
  }
};
