import type { Env } from "../../lib/env";
import { deleteSession, clearSessionCookie } from "../../lib/auth";
import { json } from "../../lib/http";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  await deleteSession(request, env);
  return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie() });
};
