import type { Env } from "./env";
import { requestEmail, sendEmail } from "./email";
import { signToken } from "./tokens";
import { effectivePlan, type SubscriptionRow } from "./org";
import { CC_LIMITS, DEFAULT_REMINDER_DAYS, type CcPlan } from "./plans";

const DAY = 86_400_000;

/**
 * Pure: which email (if any) a cycle should get now. Reminders count days from the first request.
 * At most one email per run; an older reminder is never sent after a newer one. Overdue goes once, then nothing more.
 */
export function nextEmail(
  c: { requestSentAt: string | null; dueAt: string; days: number[]; paused: boolean; outstanding: number; sent: Set<string> },
  now = Date.now()
): { kind: "reminder" | "overdue"; day: number } | null {
  if (!c.requestSentAt || c.paused || c.outstanding === 0 || c.sent.has("overdue:0")) return null;
  if (now > Date.parse(c.dueAt)) return { kind: "overdue", day: 0 };
  const elapsed = Math.floor((now - Date.parse(c.requestSentAt)) / DAY);
  const lastSent = Math.max(0, ...c.days.filter((d) => c.sent.has(`reminder:${d}`)));
  const due = c.days.filter((d) => d <= elapsed && d > lastSent);
  return due.length ? { kind: "reminder", day: Math.max(...due) } : null;
}

export function parseDays(value: unknown): number[] | null {
  const raw = Array.isArray(value) ? value : String(value ?? "").split(",");
  const days = [...new Set(raw.map((d) => Number(String(d).trim())))].sort((a, b) => a - b);
  return days.length >= 1 && days.length <= 6 && days.every((d) => Number.isInteger(d) && d >= 1 && d <= 60) ? days : null;
}

/** Active link for a cycle, creating one if needed. Returns the full upload URL. */
export async function uploadUrl(env: Env, orgId: string, cycleId: string, dueAt: string): Promise<string> {
  const now = new Date().toISOString();
  let link = await env.DB.prepare(
    "SELECT id FROM cc_upload_links WHERE org_id = ? AND cycle_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC LIMIT 1"
  ).bind(orgId, cycleId, now).first<{ id: string }>();
  if (!link) {
    const id = crypto.randomUUID().replace(/-/g, "");
    const expires = new Date(Math.max(Date.parse(dueAt), Date.now()) + 30 * DAY).toISOString();
    await env.DB.prepare("INSERT INTO cc_upload_links (id, org_id, cycle_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, orgId, cycleId, expires, now).run();
    link = { id };
  }
  return `${env.WEBSITE_URL}/upload/${await signToken(env.UPLOAD_LINK_SECRET || "", "upload", link.id)}`;
}

type CycleCtx = {
  orgId: string; cycleId: string; period: string; dueAt: string; clientName: string; contactName: string; contactEmail: string;
  orgName: string; replyTo: string;
};

export async function cycleContext(env: Env, orgId: string, cycleId: string): Promise<CycleCtx | null> {
  return env.DB.prepare(
    `SELECT y.org_id AS orgId, y.id AS cycleId, y.period, y.due_at AS dueAt, c.name AS clientName, c.contact_name AS contactName,
            c.contact_email AS contactEmail, COALESCE(NULLIF(o.name, ''), u.name, u.email) AS orgName, u.email AS replyTo
       FROM cc_cycles y JOIN cc_clients c ON c.id = y.client_id AND c.org_id = y.org_id
       JOIN organizations o ON o.id = y.org_id JOIN users u ON u.id = o.owner_user_id
      WHERE y.id = ? AND y.org_id = ?`
  ).bind(cycleId, orgId).first<CycleCtx>();
}

export async function outstandingDocs(env: Env, orgId: string, cycleId: string): Promise<string[]> {
  const { results } = await env.DB.prepare(
    "SELECT doc_name FROM cc_requests WHERE org_id = ? AND cycle_id = ? AND status IN ('not_requested', 'requested', 'rejected', 'missing') ORDER BY doc_name"
  ).bind(orgId, cycleId).all<{ doc_name: string }>();
  return results.map((r) => r.doc_name);
}

/**
 * Claims the (cycle, kind, day) slot, then sends. A second call for the same slot returns "duplicate" without sending.
 * If sending fails the claim is removed so the next run can retry.
 */
export async function sendCycleEmail(env: Env, ctx: CycleCtx, kind: "request" | "reminder" | "overdue", day: number): Promise<"sent" | "duplicate" | "suppressed" | "no_contact" | "nothing_outstanding"> {
  if (!ctx.contactEmail) return "no_contact";
  const email = ctx.contactEmail.toLowerCase();
  const suppressed = await env.DB.prepare("SELECT 1 AS n FROM cc_email_suppressions WHERE org_id = ? AND email = ?").bind(ctx.orgId, email).first();
  if (suppressed) return "suppressed";
  const outstanding = await outstandingDocs(env, ctx.orgId, ctx.cycleId);
  if (!outstanding.length) return "nothing_outstanding";

  const logId = crypto.randomUUID();
  const claim = await env.DB.prepare(
    "INSERT OR IGNORE INTO cc_email_log (id, org_id, cycle_id, kind, day, to_email, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'sending', ?)"
  ).bind(logId, ctx.orgId, ctx.cycleId, kind, day, email, new Date().toISOString()).run();
  if (!claim.meta.changes) return "duplicate";

  try {
    const url = await uploadUrl(env, ctx.orgId, ctx.cycleId, ctx.dueAt);
    const due = new Date(ctx.dueAt).toISOString().slice(0, 10);
    const { subject, text } = requestEmail({ ...ctx, dueDate: due, outstanding, url }, kind);
    const providerId = await sendEmail(env, { to: email, subject, text, replyTo: ctx.replyTo, unsubscribeUrl: url.replace("/upload/", "/api/upload/") + "/unsubscribe" });
    await env.DB.prepare("UPDATE cc_email_log SET status = 'sent', provider_id = ? WHERE id = ?").bind(providerId, logId).run();
    return "sent";
  } catch (error) {
    await env.DB.prepare("DELETE FROM cc_email_log WHERE id = ?").bind(logId).run();
    throw error;
  }
}

/** Cron entry point: send due reminders and overdue notices for every open cycle whose first request went out. */
export async function runReminders(env: Env, now = Date.now()): Promise<{ checked: number; sent: number; failed: number }> {
  const { results: cycles } = await env.DB.prepare(
    `SELECT y.id, y.org_id, y.due_at, y.client_id, l.created_at AS request_sent_at, s.days, s.paused
       FROM cc_cycles y
       JOIN cc_email_log l ON l.cycle_id = y.id AND l.kind = 'request' AND l.day = 0 AND l.status != 'sending'
       JOIN cc_clients c ON c.id = y.client_id AND c.archived_at IS NULL
       LEFT JOIN cc_reminder_settings s ON s.client_id = y.client_id
      WHERE y.status = 'open' LIMIT 2000`
  ).all<{ id: string; org_id: string; due_at: string; request_sent_at: string; days: string | null; paused: number | null }>();

  const plans = new Map<string, CcPlan>();
  let sent = 0;
  let failed = 0;
  for (const y of cycles) {
    if (!plans.has(y.org_id)) {
      const sub = await env.DB.prepare("SELECT product, plan, status, grace_until FROM subscriptions WHERE org_id = ? AND product = 'closechase'").bind(y.org_id).first<SubscriptionRow>();
      plans.set(y.org_id, effectivePlan("closechase", sub, now) as CcPlan);
    }
    const limits = CC_LIMITS[plans.get(y.org_id)!];
    if (!limits.reminders) continue;
    const { results: log } = await env.DB.prepare("SELECT kind, day FROM cc_email_log WHERE cycle_id = ?").bind(y.id).all<{ kind: string; day: number }>();
    const outstanding = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM cc_requests WHERE cycle_id = ? AND status IN ('requested', 'rejected', 'missing')"
    ).bind(y.id).first<{ n: number }>();
    const next = nextEmail({
      requestSentAt: y.request_sent_at,
      dueAt: y.due_at,
      // Plans without custom reminders always use the default schedule.
      days: (limits.customReminders && parseDays(y.days)) || DEFAULT_REMINDER_DAYS,
      paused: limits.customReminders && !!y.paused,
      outstanding: outstanding?.n ?? 0,
      sent: new Set(log.map((l) => `${l.kind}:${l.day}`)),
    }, now);
    if (!next) continue;
    const ctx = await cycleContext(env, y.org_id, y.id);
    if (!ctx) continue;
    try {
      if ((await sendCycleEmail(env, ctx, next.kind, next.day)) === "sent") sent++;
    } catch (error) {
      failed++;
      console.error("reminder failed", y.id, error);
    }
  }
  return { checked: cycles.length, sent, failed };
}
