import type { Env } from "../../lib/env";
import { json } from "../../lib/http";

// Which sign-in buttons to show. Public: reveals only whether Google sign-in is set up.
export const onRequestGet: PagesFunction<Env> = async ({ env }) => json({ google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) });
