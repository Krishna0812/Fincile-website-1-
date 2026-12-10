import type { Env } from "../../../lib/env";
import { eventStmt, type CcData } from "../../../lib/closechase";
import { fail } from "../../../lib/http";

// Authenticated download. Always an attachment with a generic type, so a file never renders in the app's origin.
export const onRequestGet: PagesFunction<Env, "id", CcData> = async ({ env, data, params }) => {
  const file = await env.DB.prepare("SELECT id, r2_key, filename, cycle_id FROM cc_files WHERE id = ? AND org_id = ?")
    .bind(String(params.id), data.orgId).first<{ id: string; r2_key: string; filename: string; cycle_id: string }>();
  if (!file || !env.DOCS) return fail(404, "File not found");
  const obj = await env.DOCS.get(file.r2_key);
  if (!obj) return fail(404, "File not found");
  await eventStmt(env, { orgId: data.orgId, actor: data.user.id, action: "file.downloaded", detail: file.filename, cycleId: file.cycle_id }).run();
  return new Response(obj.body, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${file.filename.replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
};
