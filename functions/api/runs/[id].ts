import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json } from "../../lib/http";

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  // Owner check in the query: another user's run id returns 404, not the data.
  const row = await env.DB.prepare("SELECT id, created_at, gateway, report_json, exceptions_json FROM runs WHERE id = ? AND user_id = ?")
    .bind(String(params.id), user.id)
    .first<{ id: string; created_at: string; gateway: string; report_json: string; exceptions_json: string }>();
  if (!row) return fail(404, "Run not found");
  return json({
    id: row.id,
    createdAt: row.created_at,
    gateway: row.gateway,
    report: JSON.parse(row.report_json),
    exceptions: JSON.parse(row.exceptions_json),
  });
};
