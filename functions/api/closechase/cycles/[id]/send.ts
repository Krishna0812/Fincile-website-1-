import type { Env } from "../../../../lib/env";
import { eventStmt, type CcData } from "../../../../lib/closechase";
import { fail, json } from "../../../../lib/http";
import { cycleContext, sendCycleEmail } from "../../../../lib/reminders";

const MESSAGES: Record<string, [number, string]> = {
  duplicate: [409, "The first request for this collection was already sent. Reminders follow automatically on paid plans."],
  suppressed: [409, "This client's email bounced or opted out of CloseChase emails"],
  no_contact: [400, "Add a contact email to this client first"],
  nothing_outstanding: [409, "No documents are outstanding"],
};

// Emails the client their upload link and list. Items not yet requested become "requested".
export const onRequestPost: PagesFunction<Env, "id", CcData> = async ({ env, data, params }) => {
  const ctx = await cycleContext(env, data.orgId, String(params.id));
  if (!ctx) return fail(404, "Cycle not found");
  if (!env.UPLOAD_LINK_SECRET || !env.WEBSITE_URL) return fail(503, "Upload links are not configured");
  let result: string;
  try {
    result = await sendCycleEmail(env, ctx, "request", 0);
  } catch (error) {
    console.error("request email failed", error);
    return fail(502, "The email could not be sent. Try again in a few minutes.");
  }
  if (result !== "sent") return fail(...(MESSAGES[result] ?? [500, "Could not send"]));
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("UPDATE cc_requests SET status = 'requested', updated_at = ? WHERE cycle_id = ? AND org_id = ? AND status = 'not_requested'").bind(now, ctx.cycleId, data.orgId),
    eventStmt(env, { orgId: data.orgId, actor: data.user.id, action: "email.request", detail: ctx.contactEmail, cycleId: ctx.cycleId }),
  ]);
  return json({ ok: true });
};
