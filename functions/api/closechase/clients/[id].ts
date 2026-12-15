import type { Env } from "../../../lib/env";
import { EMAIL, SCHEDULES, activeClientCount, cycleProgress, docTypeNames, eventStmt, str, type CcData, type RequestStatus } from "../../../lib/closechase";
import { fail, json, readJson } from "../../../lib/http";
import { CC_LIMITS, DEFAULT_REMINDER_DAYS } from "../../../lib/plans";
import { parseDays } from "../../../lib/reminders";
import { canManage } from "../../../lib/org";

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
  const reminders = await env.DB.prepare("SELECT days, paused FROM cc_reminder_settings WHERE client_id = ? AND org_id = ?").bind(client.id, data.orgId).first<{ days: string; paused: number }>();
  return json({
    client,
    reminders: { days: parseDays(reminders?.days) ?? DEFAULT_REMINDER_DAYS, paused: !!reminders?.paused, canCustomize: CC_LIMITS[data.plan].customReminders },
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
  if (body.reminderDays !== undefined || body.remindersPaused !== undefined) {
    if (!CC_LIMITS[data.plan].customReminders) return fail(402, "Custom reminder schedules are on the Growth and Scale plans");
    const days = body.reminderDays === undefined ? DEFAULT_REMINDER_DAYS : parseDays(body.reminderDays);
    if (!days) return fail(400, "Reminder days must be 1 to 6 whole numbers between 1 and 60");
    stmts.push(env.DB.prepare(
      "INSERT INTO cc_reminder_settings (client_id, org_id, days, paused) VALUES (?, ?, ?, ?) ON CONFLICT (client_id) DO UPDATE SET days = excluded.days, paused = excluded.paused"
    ).bind(client.id, data.orgId, days.join(","), body.remindersPaused ? 1 : 0));
  }
  const action = archivedAt !== client.archived_at ? (archivedAt ? "client.archived" : "client.restored") : "client.updated";
  stmts.push(eventStmt(env, { orgId: data.orgId, actor: data.user.id, action, detail: name, clientId: client.id }));
  await env.DB.batch(stmts);
  return json({ ok: true });
};

// Permanent deletion of an archived client: files in storage first, then every row about the client.
export const onRequestDelete: Fn = async ({ env, data, params }) => {
  if (!canManage(data.role)) return fail(403, "Only the account owner or an admin can delete clients");
  const client = await load(env, data.orgId, String(params.id));
  if (!client) return fail(404, "Client not found");
  if (!client.archived_at) return fail(409, "Archive the client before deleting it");
  const { results: files } = await env.DB.prepare(
    "SELECT f.r2_key FROM cc_files f JOIN cc_cycles y ON y.id = f.cycle_id WHERE y.client_id = ? AND f.org_id = ?"
  ).bind(client.id, data.orgId).all<{ r2_key: string }>();
  for (let i = 0; i < files.length; i += 1000) await env.DOCS?.delete(files.slice(i, i + 1000).map((f) => f.r2_key));
  const cycles = "SELECT id FROM cc_cycles WHERE client_id = ?1 AND org_id = ?2";
  await env.DB.batch([
    ...["cc_files", "cc_requests", "cc_upload_links", "cc_email_log"].map((t) =>
      env.DB.prepare(`DELETE FROM ${t} WHERE org_id = ?2 AND cycle_id IN (${cycles})`).bind(client.id, data.orgId)),
    env.DB.prepare("DELETE FROM cc_events WHERE org_id = ?2 AND client_id = ?1").bind(client.id, data.orgId),
    env.DB.prepare("DELETE FROM cc_cycles WHERE client_id = ?1 AND org_id = ?2").bind(client.id, data.orgId),
    env.DB.prepare("DELETE FROM cc_reminder_settings WHERE client_id = ?1 AND org_id = ?2").bind(client.id, data.orgId),
    env.DB.prepare("DELETE FROM cc_client_requirements WHERE client_id = ?1 AND org_id = ?2").bind(client.id, data.orgId),
    env.DB.prepare("DELETE FROM cc_clients WHERE id = ?1 AND org_id = ?2").bind(client.id, data.orgId),
    eventStmt(env, { orgId: data.orgId, actor: data.user.id, action: "client.deleted", detail: client.name }),
  ]);
  return json({ ok: true });
};
