import type { Env } from "../../lib/env";
import { PERIOD, effectiveStatus, type CcData, type RequestStatus } from "../../lib/closechase";
import { json } from "../../lib/http";
import { CC_LIMITS } from "../../lib/plans";

// Totals for cycles whose period is within ?from=YYYY-MM&to=YYYY-MM (both optional).
export const onRequestGet: PagesFunction<Env, string, CcData> = async ({ request, env, data }) => {
  const q = new URL(request.url).searchParams;
  const from = PERIOD.test(q.get("from") || "") ? q.get("from")! : "0000-01";
  const to = PERIOD.test(q.get("to") || "") ? q.get("to")! : "9999-12";

  const clients = await env.DB.prepare("SELECT COUNT(*) AS n FROM cc_clients WHERE org_id = ? AND archived_at IS NULL").bind(data.orgId).first<{ n: number }>();
  const cycles = await env.DB.prepare("SELECT COUNT(*) AS n FROM cc_cycles WHERE org_id = ? AND status = 'open' AND period BETWEEN ? AND ?")
    .bind(data.orgId, from, to).first<{ n: number }>();
  const reqs = await env.DB.prepare(
    "SELECT r.status, y.due_at FROM cc_requests r JOIN cc_cycles y ON y.id = r.cycle_id WHERE r.org_id = ? AND y.org_id = ? AND y.period BETWEEN ? AND ?"
  ).bind(data.orgId, data.orgId, from, to).all<{ status: RequestStatus; due_at: string }>();
  const activity = await env.DB.prepare(
    `SELECT e.action, e.detail, e.created_at, e.client_id, e.cycle_id, c.name AS client_name
       FROM cc_events e LEFT JOIN cc_clients c ON c.id = e.client_id AND c.org_id = e.org_id
      WHERE e.org_id = ? ORDER BY e.created_at DESC LIMIT 10`
  ).bind(data.orgId).all();

  const now = Date.now();
  const eff = reqs.results.map((r) => effectiveStatus(r.status, r.due_at, now));
  const count = (...s: string[]) => eff.filter((e) => s.includes(e)).length;
  const required = eff.filter((e) => e !== "not_requested").length;
  return json({
    plan: data.plan,
    limits: CC_LIMITS[data.plan],
    stats: {
      clients: clients?.n ?? 0,
      activeCycles: cycles?.n ?? 0,
      requested: required,
      received: count("received", "under_review", "accepted"),
      missing: count("requested", "rejected", "missing", "overdue"),
      overdue: count("overdue"),
      completionRate: required ? Math.round((count("accepted") / required) * 100) : 0,
    },
    activity: activity.results,
  });
};
