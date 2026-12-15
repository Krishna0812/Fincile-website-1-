import type { Env } from "../../../lib/env";
import { BUILTIN_DOC_TYPES, str, type CcData } from "../../../lib/closechase";
import { fail, json, readJson } from "../../../lib/http";
import { CC_LIMITS } from "../../../lib/plans";

type Fn = PagesFunction<Env, string, CcData>;

export const onRequestGet: Fn = async ({ env, data }) => {
  const { results } = await env.DB.prepare("SELECT id, name FROM cc_document_types WHERE org_id = ? ORDER BY name COLLATE NOCASE").bind(data.orgId).all();
  return json({
    docTypes: [...BUILTIN_DOC_TYPES.map((t) => ({ ...t, custom: false })), ...results.map((r) => ({ ...r, custom: true }))],
    canAddCustom: CC_LIMITS[data.plan].customDocTypes,
  });
};

export const onRequestPost: Fn = async ({ request, env, data }) => {
  if (!CC_LIMITS[data.plan].customDocTypes) return fail(402, "Custom document types are not available on this account");
  const name = str((await readJson(request))?.name, 80);
  if (!name) return fail(400, "Enter a document type name");
  const id = `custom_${crypto.randomUUID()}`;
  try {
    await env.DB.prepare("INSERT INTO cc_document_types (id, org_id, name, created_at) VALUES (?, ?, ?, ?)").bind(id, data.orgId, name, new Date().toISOString()).run();
  } catch (error) {
    if (error instanceof Error && /UNIQUE/i.test(error.message)) return fail(409, "You already have a document type with this name");
    throw error;
  }
  return json({ id, name }, 201);
};
