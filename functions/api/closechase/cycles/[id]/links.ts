import type { Env } from "../../../../lib/env";
import { eventStmt, type CcData } from "../../../../lib/closechase";
import { fail, json } from "../../../../lib/http";
import { uploadUrl } from "../../../../lib/reminders";

// Returns the cycle's active upload link (creating one if needed). The URL is rebuilt from the link id, never stored.
export const onRequestPost: PagesFunction<Env, "id", CcData> = async ({ env, data, params }) => {
  if (!env.UPLOAD_LINK_SECRET || !env.WEBSITE_URL) return fail(503, "Upload links are not configured");
  const cycle = await env.DB.prepare("SELECT id, due_at, client_id FROM cc_cycles WHERE id = ? AND org_id = ?").bind(String(params.id), data.orgId)
    .first<{ id: string; due_at: string; client_id: string }>();
  if (!cycle) return fail(404, "Cycle not found");
  const url = await uploadUrl(env, data.orgId, cycle.id, cycle.due_at);
  // Sharing the link is a request too: otherwise the client would open a page with nothing to upload.
  await env.DB.batch([
    env.DB.prepare("UPDATE cc_requests SET status = 'requested', updated_at = ? WHERE cycle_id = ? AND org_id = ? AND status = 'not_requested'").bind(new Date().toISOString(), cycle.id, data.orgId),
    eventStmt(env, { orgId: data.orgId, actor: data.user.id, action: "link.viewed", clientId: cycle.client_id, cycleId: cycle.id }),
  ]);
  return json({ url });
};
