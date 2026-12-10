import type { Env } from "./env";
import { verifyToken } from "./tokens";
import { closechaseEnabled } from "./org";

export type LinkCtx = { linkId: string; orgId: string; cycleId: string; period: string; dueAt: string; cycleStatus: string; clientName: string; contactName: string; contactEmail: string; orgName: string };

/** Resolves a client upload token. Null for a bad signature, unknown, revoked or expired link, or when CloseChase is off. */
export async function resolveLink(env: Env, token: string): Promise<LinkCtx | null> {
  if (!closechaseEnabled(env)) return null;
  const id = await verifyToken(env.UPLOAD_LINK_SECRET, "upload", token);
  if (!id) return null;
  return env.DB.prepare(
    `SELECT l.id AS linkId, l.org_id AS orgId, y.id AS cycleId, y.period, y.due_at AS dueAt, y.status AS cycleStatus,
            c.name AS clientName, c.contact_name AS contactName, c.contact_email AS contactEmail,
            COALESCE(NULLIF(o.name, ''), u.name, u.email) AS orgName
       FROM cc_upload_links l JOIN cc_cycles y ON y.id = l.cycle_id AND y.org_id = l.org_id
       JOIN cc_clients c ON c.id = y.client_id AND c.org_id = y.org_id AND c.archived_at IS NULL
       JOIN organizations o ON o.id = l.org_id JOIN users u ON u.id = o.owner_user_id
      WHERE l.id = ? AND l.revoked_at IS NULL AND l.expires_at > ?`
  ).bind(id, new Date().toISOString()).first<LinkCtx>();
}

// Generic message for every bad link, so the response never tells which part failed.
export const LINK_GONE = "This upload link is not valid. It may have expired or been replaced. Ask your accountant for a new one.";
