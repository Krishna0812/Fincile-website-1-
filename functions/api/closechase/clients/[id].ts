import type { Env } from "../../../lib/env";
import { EMAIL, SCHEDULES, activeClientCount, cycleProgress, docTypeNames, eventStmt, str, type CcData, type RequestStatus } from "../../../lib/closechase";
import { fail, json, readJson } from "../../../lib/http";
import { CC_LIMITS } from "../../../lib/plans";

type Fn = PagesFunction<Env, "id", CcData>;
type Client = { id: string; name: string; contact_name: string; contact_email: string; notes: string; schedule: string; archived_at: string | null; created_at: string };

async function load(env: Env, orgId: string, id: string): Promise<Client | null> {
  return env.DB.prepare(
    "SELECT id, name, contact_name, contact_email, notes, schedule, archived_at, created_at FROM cc_clients WHERE id = ? AND org_id = ?"
  ).bind(id, orgId).first<Client>();
}

export const onRequestGet: Fn = async ({ env, data, params }) => {
  const client = await load(env, data.orgId, String(params.id));
  if (!client) return fail(404, "Client not found");
  const reqs = await env.DB.prepare("SELECT doc_type_id FROM cc_client_requirements WHERE client_id = ? AND org_id = ?").bind(client.id, data.orgId).all<{ doc_type_id: string }>();
  const names = await docTypeNames(env, data.orgId, reqs.results.map((r) => r.doc_type_id));
  const cycles = await env.DB.prepare("SELECT id, period, due_at, status, created_at FROM cc_cycles WHERE client_id = ? AND org_id = ? ORDER BY period DESC LIMIT 60")
    .bind(client.id, data.orgId).all<{ id: string; period: string; due_at: string; status: string }>();
  const statuses = await env.DB.prepare(
    "SELECT r.cycle_id, r.status FROM cc_requests r JOIN cc_cycles y ON y.id = r.cycle_id WHERE y.client_id = ? AND r.org_id = ?"
  ).bind(client.id, data.orgId).all<{ cycle_id: string; status: RequestStatus }>();
  return json({
    client,
    requirements: [...names].map(([id, name]) => ({ id, name })),
    cycles: cycles.results.map((c) => ({ ...c, progress: cycleProgress(statuses.results.filter((s) => s.cycle_id === c.id).map((s) => s.status)) })),
  });
};

export const onRequestPatch: Fn = async ({ request, env, data, params }) => {
  const client = await load(env, data.orgId, String(params.id));
  if (!client) return fail(404, "Client not found");
  const body = await readJson(request);
  if (!body) return fail(400, "Invalid JSON body");

  const name = body.name === undefined ? client.name : str(body.name, 120);
  const contactEmail = body.contactEmail === undefined ? client.contact_email : str(body.contactEmail, 254).toLowerCase();
  const schedule = body.schedule === undefined ? client.schedule : str(body.schedule, 20);
  if (!name) return fail(400, "Enter the client name");
  if (contactEmail && !EMAIL.test(contactEmail)) return fail(400, "Enter a valid contact email");
  if (!SCHEDULES.includes(schedule as (typeof SCHEDULES)[number])) return fail(400, "Schedule must be monthly, quarterly or none");

  let archivedAt = client.archived_at;
  if (body.archived === true && !archivedAt) archivedAt = new Date().toISOString();
  if (body.archived === false && archivedAt) {
    const limit = CC_LIMITS[data.plan].activeClients;
    if ((await activeClientCount(env, data.orgId)) >= limit) return fail(402, `Your ${data.plan} plan includes ${limit} active clients. Upgrade or archive another client.`);
    archivedAt = null;
  }

  const now = new Date().toISOString();
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      "UPDATE cc_clients SET name = ?, contact_name = ?, contact_email = ?, notes = ?, schedule = ?, archived_at = ?, updated_at = ? WHERE id = ? AND org_id = ?"
    ).bind(
      name,
      body.contactName === undefined ? client.contact_name : str(body.contactName, 120),
      contactEmail,
      body.notes === undefined ? client.notes : str(body.notes, 2000),
      schedule, archivedAt, now, client.id, data.orgId
    ),
  ];
  if (Array.isArray(body.requirements)) {
    const docs = await docTypeNames(env, data.orgId, body.requirements.map(String).slice(0, 50));
    stmts.push(env.DB.prepare("DELETE FROM cc_client_requirements WHERE client_id = ? AND org_id = ?").bind(client.id, data.orgId));
    for (const d of docs.keys()) stmts.push(env.DB.prepare("INSERT INTO cc_client_requirements (client_id, org_id, doc_type_id) VALUES (?, ?, ?)").bind(client.id, data.orgId, d));
  }
  const action = archivedAt !== client.archived_at ? (archivedAt ? "client.archived" : "client.restored") : "client.updated";
  stmts.push(eventStmt(env, { orgId: data.orgId, actor: data.user.id, action, detail: name, clientId: client.id }));
  await env.DB.batch(stmts);
  return json({ ok: true });
};
