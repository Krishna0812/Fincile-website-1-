import type { Env } from "../../../../lib/env";
import { cycleProgress, effectiveStatus, type CcData, type RequestStatus } from "../../../../lib/closechase";
import { fail, json } from "../../../../lib/http";

type Fn = PagesFunction<Env, "id", CcData>;

export const onRequestGet: Fn = async ({ env, data, params }) => {
  const cycle = await env.DB.prepare(
    `SELECT y.id, y.period, y.due_at, y.status, y.created_at, y.completed_at, c.id AS client_id, c.name AS client_name, c.contact_email
       FROM cc_cycles y JOIN cc_clients c ON c.id = y.client_id AND c.org_id = y.org_id WHERE y.id = ? AND y.org_id = ?`
  ).bind(String(params.id), data.orgId).first<{ id: string; due_at: string }>();
  if (!cycle) return fail(404, "Cycle not found");
  const [reqs, files, links, emails, events] = await env.DB.batch([
    env.DB.prepare("SELECT id, doc_type_id, doc_name, status, note, updated_at FROM cc_requests WHERE cycle_id = ? AND org_id = ? ORDER BY doc_name").bind(cycle.id, data.orgId),
    env.DB.prepare("SELECT id, request_id, filename, size, version, source, uploaded_at FROM cc_files WHERE cycle_id = ? AND org_id = ? ORDER BY uploaded_at DESC").bind(cycle.id, data.orgId),
    env.DB.prepare("SELECT id, expires_at, revoked_at, created_at FROM cc_upload_links WHERE cycle_id = ? AND org_id = ? ORDER BY created_at DESC").bind(cycle.id, data.orgId),
    env.DB.prepare("SELECT kind, day, to_email, status, created_at FROM cc_email_log WHERE cycle_id = ? AND org_id = ? ORDER BY created_at DESC").bind(cycle.id, data.orgId),
    env.DB.prepare("SELECT action, detail, created_at FROM cc_events WHERE cycle_id = ? AND org_id = ? ORDER BY created_at DESC LIMIT 100").bind(cycle.id, data.orgId),
  ]);
  const requests = reqs.results as { status: RequestStatus }[];
  return json({
    cycle,
    requests: requests.map((r) => ({ ...r, effective_status: effectiveStatus(r.status, cycle.due_at) })),
    progress: cycleProgress(requests.map((r) => r.status)),
    files: files.results,
    links: links.results,
    emails: emails.results,
    events: events.results,
  });
};
