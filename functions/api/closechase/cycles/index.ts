import type { Env } from "../../../lib/env";
import { DATE, PERIOD, docTypeNames, eventStmt, str, type CcData } from "../../../lib/closechase";
import { fail, json, readJson } from "../../../lib/http";
import { CC_LIMITS, monthStartIso } from "../../../lib/plans";

type Fn = PagesFunction<Env, string, CcData>;

// Starts a collection cycle for one client and period, with one request per checklist item.
export const onRequestPost: Fn = async ({ request, env, data }) => {
  const body = await readJson(request);
  if (!body) return fail(400, "Invalid JSON body");
  const period = str(body.period, 7);
  const dueAt = str(body.dueAt, 10);
  if (!PERIOD.test(period)) return fail(400, "Period must look like 2026-11");
  if (!DATE.test(dueAt) || Number.isNaN(Date.parse(dueAt))) return fail(400, "Due date must look like 2026-12-10");

  const client = await env.DB.prepare("SELECT id, name, archived_at FROM cc_clients WHERE id = ? AND org_id = ?")
    .bind(str(body.clientId, 64), data.orgId).first<{ id: string; name: string; archived_at: string | null }>();
  if (!client) return fail(404, "Client not found");
  if (client.archived_at) return fail(409, "Restore this client before starting a cycle");

  // Duplicate first: a clearer answer than the plan limit when the period already exists.
  const dup = await env.DB.prepare("SELECT 1 FROM cc_cycles WHERE client_id = ? AND period = ? AND org_id = ?").bind(client.id, period, data.orgId).first();
  if (dup) return fail(409, `A cycle for ${period} already exists for this client`);

  const perMonth = CC_LIMITS[data.plan].cyclesPerMonth;
  if (Number.isFinite(perMonth)) {
    const used = await env.DB.prepare("SELECT COUNT(*) AS n FROM cc_cycles WHERE org_id = ? AND created_at >= ?").bind(data.orgId, monthStartIso()).first<{ n: number }>();
    if ((used?.n ?? 0) >= perMonth) return fail(402, `Your ${data.plan} plan includes ${perMonth} collection a month. Upgrade to start more.`);
  }

  const reqs = await env.DB.prepare("SELECT doc_type_id FROM cc_client_requirements WHERE client_id = ? AND org_id = ?").bind(client.id, data.orgId).all<{ doc_type_id: string }>();
  const docs = await docTypeNames(env, data.orgId, reqs.results.map((r) => r.doc_type_id));
  if (!docs.size) return fail(400, "Add at least one required document to this client's checklist first");

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  // End of the due day, UTC.
  const dueIso = `${dueAt}T23:59:59.000Z`;
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO cc_cycles (id, org_id, client_id, period, due_at, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, data.orgId, client.id, period, dueIso, now),
      ...[...docs].map(([docId, docName]) =>
        env.DB.prepare("INSERT INTO cc_requests (id, org_id, cycle_id, doc_type_id, doc_name, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(crypto.randomUUID(), data.orgId, id, docId, docName, now)
      ),
      eventStmt(env, { orgId: data.orgId, actor: data.user.id, action: "cycle.created", detail: `${client.name} ${period}`, clientId: client.id, cycleId: id }),
    ]);
  } catch (error) {
    if (error instanceof Error && /UNIQUE/i.test(error.message)) return fail(409, `A cycle for ${period} already exists for this client`);
    throw error;
  }
  return json({ id }, 201);
};
