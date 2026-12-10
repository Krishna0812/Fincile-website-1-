import type { Env } from "../../../lib/env";
import { eventStmt } from "../../../lib/closechase";
import { fail, json } from "../../../lib/http";
import { LINK_GONE, resolveLink } from "../../../lib/uploadlink";

// One-click unsubscribe (RFC 8058) and the "stop these emails" button on the upload page.
export const onRequestPost: PagesFunction<Env, "token"> = async ({ env, params }) => {
  const link = await resolveLink(env, String(params.token));
  if (!link) return fail(404, LINK_GONE);
  if (link.contactEmail) {
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO cc_email_suppressions (org_id, email, reason, created_at) VALUES (?, ?, 'unsubscribed', ?)")
        .bind(link.orgId, link.contactEmail.toLowerCase(), new Date().toISOString()),
      eventStmt(env, { orgId: link.orgId, actor: "client", action: "email.unsubscribed", detail: link.contactEmail, cycleId: link.cycleId }),
    ]);
  }
  return json({ ok: true });
};
