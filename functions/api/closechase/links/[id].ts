import type { Env } from "../../../lib/env";
import { eventStmt, type CcData } from "../../../lib/closechase";
import { fail, json } from "../../../lib/http";

// Revokes an upload link at once. A new one is created the next time a link is needed.
export const onRequestDelete: PagesFunction<Env, "id", CcData> = async ({ env, data, params }) => {
  const link = await env.DB.prepare("SELECT id, cycle_id FROM cc_upload_links WHERE id = ? AND org_id = ? AND revoked_at IS NULL")
    .bind(String(params.id), data.orgId).first<{ id: string; cycle_id: string }>();
  if (!link) return fail(404, "Link not found");
  await env.DB.batch([
    env.DB.prepare("UPDATE cc_upload_links SET revoked_at = ? WHERE id = ? AND org_id = ?").bind(new Date().toISOString(), link.id, data.orgId),
    eventStmt(env, { orgId: data.orgId, actor: data.user.id, action: "link.revoked", cycleId: link.cycle_id }),
  ]);
  return json({ ok: true });
};
