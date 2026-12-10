import type { Env } from "../../../lib/env";
import { cycleProgress, eventStmt, isRequestStatus, str, type CcData, type RequestStatus } from "../../../lib/closechase";
import { fail, json, readJson } from "../../../lib/http";

type Fn = PagesFunction<Env, "id", CcData>;

// Accountant changes a document's status (accept, reject, mark missing...). The cycle completes only when every item is accepted.
export const onRequestPatch: Fn = async ({ request, env, data, params }) => {
  const body = await readJson(request);
  if (!body) return fail(400, "Invalid JSON body");
  if (!isRequestStatus(body.status)) return fail(400, "Unknown status");
  const req = await env.DB.prepare(
    "SELECT r.id, r.cycle_id, r.doc_name, r.status, r.note, y.client_id FROM cc_requests r JOIN cc_cycles y ON y.id = r.cycle_id WHERE r.id = ? AND r.org_id = ? AND y.org_id = ?"
  ).bind(String(params.id), data.orgId, data.orgId).first<{ id: string; cycle_id: string; doc_name: string; status: string; note: string; client_id: string }>();
  if (!req) return fail(404, "Request not found");

  const now = new Date().toISOString();
  const note = body.note === undefined ? req.note : str(body.note, 1000);
  await env.DB.batch([
    env.DB.prepare("UPDATE cc_requests SET status = ?, note = ?, updated_at = ? WHERE id = ? AND org_id = ?").bind(body.status, note, now, req.id, data.orgId),
    eventStmt(env, {
      orgId: data.orgId, actor: data.user.id, action: `request.${body.status}`, detail: req.doc_name,
      clientId: req.client_id, cycleId: req.cycle_id, requestId: req.id,
    }),
  ]);

  const all = await env.DB.prepare("SELECT status FROM cc_requests WHERE cycle_id = ? AND org_id = ?").bind(req.cycle_id, data.orgId).all<{ status: RequestStatus }>();
  const progress = cycleProgress(all.results.map((r) => r.status));
  await env.DB.prepare("UPDATE cc_cycles SET status = ?, completed_at = ? WHERE id = ? AND org_id = ?")
    .bind(progress.complete ? "complete" : "open", progress.complete ? now : null, req.cycle_id, data.orgId).run();
  return json({ ok: true, progress });
};
