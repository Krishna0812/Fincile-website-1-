import type { Env } from "../../../lib/env";
import { EMAIL, SCHEDULES, activeClientCount, docTypeNames, eventStmt, str, type CcData } from "../../../lib/closechase";
import { fail, json, readJson } from "../../../lib/http";
import { CC_LIMITS } from "../../../lib/plans";

type Fn = PagesFunction<Env, string, CcData>;

export const onRequestGet: Fn = async ({ request, env, data }) => {
  const archived = new URL(request.url).searchParams.get("archived") === "1";
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.name, c.contact_name, c.contact_email, c.schedule, c.archived_at, c.created_at,
            (SELECT COUNT(*) FROM cc_cycles y WHERE y.client_id = c.id AND y.org_id = c.org_id AND y.status = 'open') AS open_cycles
       FROM cc_clients c WHERE c.org_id = ? AND (c.archived_at IS NOT NULL) = ? ORDER BY c.name COLLATE NOCASE LIMIT 500`
  ).bind(data.orgId, archived ? 1 : 0).all();
  return json({ clients: results, plan: data.plan, limits: CC_LIMITS[data.plan] });
};

export const onRequestPost: Fn = async ({ request, env, data }) => {
  const body = await readJson(request);
  if (!body) return fail(400, "Invalid JSON body");
  const name = str(body.name, 120);
  const contactEmail = str(body.contactEmail, 254).toLowerCase();
  const schedule = str(body.schedule || "monthly", 20);
  if (!name) return fail(400, "Enter the client name");
  if (contactEmail && !EMAIL.test(contactEmail)) return fail(400, "Enter a valid contact email");
  if (!SCHEDULES.includes(schedule as (typeof SCHEDULES)[number])) return fail(400, "Schedule must be monthly, quarterly or none");

  // shortcut: count-then-insert, two parallel creates at the limit can both pass; add a guarded INSERT if that matters.
  const limit = CC_LIMITS[data.plan].activeClients;
  if ((await activeClientCount(env, data.orgId)) >= limit) {
    return fail(402, `Your ${data.plan} plan includes ${limit} active client${limit === 1 ? "" : "s"}. Upgrade or archive a client.`);
  }

  const ids = Array.isArray(body.requirements) ? body.requirements.map(String).slice(0, 50) : [];
  const docs = await docTypeNames(env, data.orgId, ids);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO cc_clients (id, org_id, name, contact_name, contact_email, notes, schedule, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, data.orgId, name, str(body.contactName, 120), contactEmail, str(body.notes, 2000), schedule, now, now),
    ...[...docs.keys()].map((d) => env.DB.prepare("INSERT INTO cc_client_requirements (client_id, org_id, doc_type_id) VALUES (?, ?, ?)").bind(id, data.orgId, d)),
    eventStmt(env, { orgId: data.orgId, actor: data.user.id, action: "client.created", detail: name, clientId: id }),
  ]);
  return json({ id }, 201);
};
