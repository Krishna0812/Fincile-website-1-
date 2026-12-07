import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json } from "../../lib/http";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  if (user.role !== "admin") return fail(403, "Admins only");
  const rows = await env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.role, u.plan, u.plan_status, u.created_at,
            (SELECT COUNT(*) FROM runs r WHERE r.user_id = u.id) AS run_count
       FROM users u ORDER BY u.created_at DESC LIMIT 500`
  ).all();
  return json({ users: rows.results });
};
