import type { Env } from "../../../lib/env";
import { PERIOD, cycleProgress, effectiveStatus, type CcData, type RequestStatus } from "../../../lib/closechase";
import { fail, json } from "../../../lib/http";
import { CC_LIMITS } from "../../../lib/plans";
import { csvResponse } from "../../../lib/csvout";

// Monthly completion summary: one row per client collection in a period. ?format=csv needs a plan with exports.
export const onRequestGet: PagesFunction<Env, string, CcData> = async ({ request, env, data }) => {
  const q = new URL(request.url).searchParams;
  const period = q.get("period") || "";
  if (!PERIOD.test(period)) return fail(400, "Period must look like 2026-11");
  if (data.plan === "free") return fail(402, "Completion reports are not available on this account");
  const { results } = await env.DB.prepare(
    `SELECT y.id, y.due_at, y.status AS cycle_status, c.name AS client, r.doc_name, r.status
       FROM cc_cycles y JOIN cc_clients c ON c.id = y.client_id AND c.org_id = y.org_id
       JOIN cc_requests r ON r.cycle_id = y.id AND r.org_id = y.org_id
      WHERE y.org_id = ? AND y.period = ? ORDER BY c.name COLLATE NOCASE, r.doc_name`
  ).bind(data.orgId, period).all<{ id: string; due_at: string; cycle_status: string; client: string; doc_name: string; status: RequestStatus }>();

  const byCycle = new Map<string, typeof results>();
  for (const r of results) byCycle.set(r.id, [...(byCycle.get(r.id) ?? []), r]);
  const rows = [...byCycle.entries()].map(([id, items]) => {
    const p = cycleProgress(items.map((i) => i.status));
    const eff = items.map((i) => ({ name: i.doc_name, status: effectiveStatus(i.status, i.due_at) }));
    return {
      cycleId: id, client: items[0].client, dueAt: items[0].due_at, complete: p.complete, accepted: p.accepted, required: p.total, percent: p.percent,
      outstanding: eff.filter((e) => ["requested", "rejected", "missing", "overdue"].includes(e.status)).map((e) => e.name),
      overdue: eff.filter((e) => e.status === "overdue").map((e) => e.name),
    };
  });

  if (q.get("format") === "csv") {
    if (!CC_LIMITS[data.plan].exports) return fail(402, "CSV and PDF exports are not available on this account");
    return csvResponse(`closechase-${period}.csv`, [
      ["Client", "Period", "Due", "Accepted", "Required", "Percent", "Complete", "Outstanding", "Overdue"],
      ...rows.map((r) => [r.client, period, r.dueAt.slice(0, 10), r.accepted, r.required, r.percent, r.complete ? "yes" : "no", r.outstanding.join("; "), r.overdue.join("; ")]),
    ]);
  }
  const accepted = rows.reduce((n, r) => n + r.accepted, 0);
  const required = rows.reduce((n, r) => n + r.required, 0);
  return json({ period, rows, totals: { collections: rows.length, complete: rows.filter((r) => r.complete).length, accepted, required, percent: required ? Math.round((accepted / required) * 100) : 0 }, canExport: CC_LIMITS[data.plan].exports });
};
