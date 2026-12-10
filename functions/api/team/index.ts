import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json, readJson } from "../../lib/http";
import { canManage, closechaseEnabled, getEntitlements, getMembership } from "../../lib/org";
import { CC_LIMITS } from "../../lib/plans";
import { EMAIL } from "../../lib/closechase";
import { randomId, signToken } from "../../lib/tokens";
import { sendEmail } from "../../lib/email";

async function ctx(request: Request, env: Env) {
  const user = await getSessionUser(request, env);
  if (!user) return null;
  const m = await getMembership(env, user);
  const plan = (await getEntitlements(env, m.orgId, user)).closechase;
  return { user, ...m, seats: CC_LIMITS[plan].seats };
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!closechaseEnabled(env)) return fail(404, "Not found");
  const c = await ctx(request, env);
  if (!c) return fail(401, "Sign in required");
  const [members, invites] = await env.DB.batch([
    env.DB.prepare("SELECT u.id, u.email, u.name, m.role FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? ORDER BY m.created_at").bind(c.orgId),
    env.DB.prepare("SELECT id, email, role, expires_at FROM team_invites WHERE org_id = ? AND accepted_at IS NULL AND expires_at > ? ORDER BY created_at DESC").bind(c.orgId, new Date().toISOString()),
  ]);
  return json({ members: members.results, invites: canManage(c.role) ? invites.results : [], seats: c.seats, role: c.role, me: c.user.id });
};

// Invite by email. Seats come from the CloseChase plan (Firm). Pending invites count as seats.
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!closechaseEnabled(env)) return fail(404, "Not found");
  const c = await ctx(request, env);
  if (!c) return fail(401, "Sign in required");
  if (!canManage(c.role)) return fail(403, "Only the account owner or an admin can invite people");
  if (!env.UPLOAD_LINK_SECRET || !env.WEBSITE_URL) return fail(503, "Invites are not configured");
  const body = await readJson(request);
  const email = String(body?.email || "").trim().toLowerCase();
  const role = body?.role === "admin" ? "admin" : "member";
  if (!EMAIL.test(email)) return fail(400, "Enter a valid email");
  const now = new Date().toISOString();
  const used = await env.DB.prepare(
    "SELECT (SELECT COUNT(*) FROM memberships WHERE org_id = ?1) + (SELECT COUNT(*) FROM team_invites WHERE org_id = ?1 AND accepted_at IS NULL AND expires_at > ?2) AS n"
  ).bind(c.orgId, now).first<{ n: number }>();
  if ((used?.n ?? 0) >= c.seats) return fail(402, c.seats > 1 ? `Your plan includes ${c.seats} people` : "Team members are on the CloseChase Firm plan");
  const member = await env.DB.prepare("SELECT 1 AS n FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = ? AND u.email = ?").bind(c.orgId, email).first();
  if (member) return fail(409, "This person is already on your team");

  const id = randomId();
  await env.DB.prepare("INSERT INTO team_invites (id, org_id, email, role, invited_by, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, c.orgId, email, role, c.user.id, new Date(Date.now() + 7 * 86_400_000).toISOString(), now).run();
  const url = `${env.WEBSITE_URL}/join?token=${await signToken(env.UPLOAD_LINK_SECRET, "invite", id)}`;
  try {
    await sendEmail(env, {
      to: email,
      replyTo: c.user.email,
      subject: `${c.user.name || c.user.email} invited you to Fincile CloseChase`,
      text: `${c.user.name || c.user.email} invited you to work on their CloseChase account.\n\nSign up or log in with this email address (${email}), then accept here within 7 days:\n${url}`,
    });
  } catch (error) {
    console.error("invite email failed", error);
    return json({ id, emailed: false, url }, 201);
  }
  return json({ id, emailed: true }, 201);
};
