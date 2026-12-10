import type { Env } from "../../../lib/env";
import { effectiveStatus, eventStmt, type RequestStatus } from "../../../lib/closechase";
import { fail, json } from "../../../lib/http";
import { MAX_FILES_PER_UPLOAD, checkFile, sha256Hex } from "../../../lib/files";
import { allow, clientIp } from "../../../lib/ratelimit";
import { confirmationEmail, sendEmail } from "../../../lib/email";
import { outstandingDocs } from "../../../lib/reminders";
import { LINK_GONE, resolveLink } from "../../../lib/uploadlink";

type Fn = PagesFunction<Env, "token">;
// Clients may add files until the accountant accepts the document.
const UPLOADABLE = new Set(["not_requested", "requested", "rejected", "missing", "received", "under_review"]);
const MAX_REQUEST_BYTES = 100 * 1024 * 1024;

// Public: what the client sees on the upload page. No account; the signed token is the only key.
export const onRequestGet: Fn = async ({ request, env, params }) => {
  if (!(await allow(env, `upload-view:${clientIp(request)}`, 120, 3600))) return fail(429, "Too many requests. Try again later.");
  const link = await resolveLink(env, String(params.token));
  if (!link) return fail(404, LINK_GONE);
  const { results } = await env.DB.prepare(
    `SELECT r.id, r.doc_name, r.status, r.note, (SELECT COUNT(*) FROM cc_files f WHERE f.request_id = r.id) AS files
       FROM cc_requests r WHERE r.cycle_id = ? AND r.org_id = ? AND r.status != 'not_requested' ORDER BY r.doc_name`
  ).bind(link.cycleId, link.orgId).all<{ id: string; doc_name: string; status: RequestStatus; note: string; files: number }>();
  return json({
    orgName: link.orgName, clientName: link.clientName, period: link.period, dueAt: link.dueAt,
    // Rejection notes are shown so the client knows what to fix; nothing else internal is returned.
    requests: results.map((r) => ({
      id: r.id, name: r.doc_name, files: r.files, canUpload: UPLOADABLE.has(r.status),
      status: effectiveStatus(r.status, link.dueAt), note: r.status === "rejected" ? r.note : "",
    })),
  });
};

// Public: multipart upload. Fields: requestId, files (repeatable).
export const onRequestPost: Fn = async ({ request, env, params }) => {
  const ip = clientIp(request);
  if (!(await allow(env, `upload-ip:${ip}`, 60, 3600))) return fail(429, "Too many uploads. Try again in an hour.");
  const link = await resolveLink(env, String(params.token));
  if (!link) return fail(404, LINK_GONE);
  if (!(await allow(env, `upload-link:${link.linkId}`, 100, 3600))) return fail(429, "Too many uploads on this link. Try again in an hour.");
  if (!env.DOCS) return fail(503, "File storage is not configured");
  if (Number(request.headers.get("content-length") || 0) > MAX_REQUEST_BYTES) return fail(413, "Upload up to 100 MB at a time");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "Send the files as a form upload");
  }
  const files = form.getAll("files").filter((f): f is File => typeof f !== "string");
  if (!files.length) return fail(400, "Choose at least one file");
  if (files.length > MAX_FILES_PER_UPLOAD) return fail(400, `Upload up to ${MAX_FILES_PER_UPLOAD} files at a time`);
  const req = await env.DB.prepare("SELECT id, doc_name, status FROM cc_requests WHERE id = ? AND cycle_id = ? AND org_id = ?")
    .bind(String(form.get("requestId") || ""), link.cycleId, link.orgId).first<{ id: string; doc_name: string; status: string }>();
  if (!req || req.status === "not_requested") return fail(404, "That document is not on your list");
  if (!UPLOADABLE.has(req.status)) return fail(409, `${req.doc_name} is already accepted`);

  // Validate every file before storing any.
  const checked = [];
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const c = checkFile(f.name, bytes);
    if (!c.ok) return fail(422, c.error);
    checked.push({ ...c, bytes, sha: await sha256Hex(bytes) });
  }

  const { results: existing } = await env.DB.prepare("SELECT sha256, version FROM cc_files WHERE request_id = ? AND org_id = ?").bind(req.id, link.orgId).all<{ sha256: string; version: number }>();
  const seen = new Set(existing.map((e) => e.sha256));
  let version = Math.max(0, ...existing.map((e) => e.version));
  const stored: string[] = [];
  const duplicates: string[] = [];
  const now = new Date().toISOString();
  for (const c of checked) {
    if (seen.has(c.sha)) { duplicates.push(c.filename); continue; }
    seen.add(c.sha);
    const id = crypto.randomUUID();
    const key = `${link.orgId}/${link.cycleId}/${id}`;
    await env.DOCS.put(key, c.bytes, { httpMetadata: { contentType: c.contentType }, customMetadata: { sha256: c.sha, quarantine: "unscanned" } });
    try {
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO cc_files (id, org_id, cycle_id, request_id, r2_key, filename, content_type, size, sha256, version, source, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'client', ?)"
        ).bind(id, link.orgId, link.cycleId, req.id, key, c.filename, c.contentType, c.bytes.byteLength, c.sha, ++version, now),
        eventStmt(env, { orgId: link.orgId, actor: "client", action: "file.uploaded", detail: `${req.doc_name}: ${c.filename}`, cycleId: link.cycleId, requestId: req.id }),
      ]);
    } catch (error) {
      await env.DOCS.delete(key); // no orphan object if the row write fails
      throw error;
    }
    stored.push(c.filename);
  }

  if (stored.length) {
    await env.DB.prepare("UPDATE cc_requests SET status = 'received', updated_at = ? WHERE id = ? AND org_id = ? AND status != 'under_review'").bind(now, req.id, link.orgId).run();
    if (link.contactEmail && !(await env.DB.prepare("SELECT 1 AS n FROM cc_email_suppressions WHERE org_id = ? AND email = ?").bind(link.orgId, link.contactEmail.toLowerCase()).first())) {
      const outstanding = await outstandingDocs(env, link.orgId, link.cycleId);
      const { subject, text } = confirmationEmail({ ...link, outstanding, url: new URL(request.url).origin + `/upload/${params.token}` }, [req.doc_name]);
      await sendEmail(env, { to: link.contactEmail, subject, text }).catch((e) => console.error("confirmation email failed", e));
    }
  }
  return json({ stored, duplicates }, stored.length ? 201 : 200);
};
