import type { Env } from "../../../../lib/env";
import { effectiveStatus, type CcData, type RequestStatus } from "../../../../lib/closechase";
import { fail } from "../../../../lib/http";
import { CC_LIMITS } from "../../../../lib/plans";
import { csvResponse } from "../../../../lib/csvout";

// One collection as CSV: every document, its status, files and last change.
export const onRequestGet: PagesFunction<Env, "id", CcData> = async ({ env, data, params }) => {
  if (!CC_LIMITS[data.plan].exports) return fail(402, "CSV and PDF exports are not available on this account");
  const cycle = await env.DB.prepare(
    "SELECT y.id, y.period, y.due_at, c.name AS client FROM cc_cycles y JOIN cc_clients c ON c.id = y.client_id AND c.org_id = y.org_id WHERE y.id = ? AND y.org_id = ?"
  ).bind(String(params.id), data.orgId).first<{ id: string; period: string; due_at: string; client: string }>();
  if (!cycle) return fail(404, "Cycle not found");
  const { results } = await env.DB.prepare(
    `SELECT r.doc_name, r.status, r.note, r.updated_at, (SELECT COUNT(*) FROM cc_files f WHERE f.request_id = r.id) AS files
       FROM cc_requests r WHERE r.cycle_id = ? AND r.org_id = ? ORDER BY r.doc_name`
  ).bind(cycle.id, data.orgId).all<{ doc_name: string; status: RequestStatus; note: string; updated_at: string; files: number }>();
  return csvResponse(`${cycle.client}-${cycle.period}.csv`, [
    ["Client", "Period", "Due", "Document", "Status", "Files", "Note", "Last change"],
    ...results.map((r) => [cycle.client, cycle.period, cycle.due_at.slice(0, 10), r.doc_name, effectiveStatus(r.status, cycle.due_at), r.files, r.note, r.updated_at]),
  ]);
};
