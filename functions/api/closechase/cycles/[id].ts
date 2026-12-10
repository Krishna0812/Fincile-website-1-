import type { Env } from "../../../lib/env";
import { cycleProgress, effectiveStatus, type CcData, type RequestStatus } from "../../../lib/closechase";
import { fail, json } from "../../../lib/http";

type Fn = PagesFunction<Env, "id", CcData>;

export const onRequestGet: Fn = async ({ env, data, params }) => {
  const cycle = await env.DB.prepare(
    `SELECT y.id, y.period, y.due_at, y.status, y.created_at, y.completed_at, c.id AS client_id, c.name AS client_name
       FROM cc_cycles y JOIN cc_clients c ON c.id = y.client_id AND c.org_id = y.org_id WHERE y.id = ? AND y.org_id = ?`
  ).bind(String(params.id), data.orgId).first<{ id: string; due_at: string }>();
  if (!cycle) return fail(404, "Cycle not found");
  const reqs = await env.DB.prepare("SELECT id, doc_type_id, doc_name, status, note, updated_at FROM cc_requests WHERE cycle_id = ? AND org_id = ? ORDER BY doc_name")
    .bind(cycle.id, data.orgId).all<{ status: RequestStatus }>();
  const events = await env.DB.prepare("SELECT action, detail, created_at FROM cc_events WHERE cycle_id = ? AND org_id = ? ORDER BY created_at DESC LIMIT 50")
    .bind(cycle.id, data.orgId).all();
  return json({
    cycle,
    requests: reqs.results.map((r) => ({ ...r, effective_status: effectiveStatus(r.status, cycle.due_at) })),
    progress: cycleProgress(reqs.results.map((r) => r.status)),
    events: events.results,
  });
};
