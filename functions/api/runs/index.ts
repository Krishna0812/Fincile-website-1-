import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json, readJson } from "../../lib/http";
import { PLAN_LIMITS, maxRowsFor, monthStartIso } from "../../lib/plans";
import { countCsvRows, parseCsvHeaders } from "../../lib/csv";
import { detectGateway, validateGatewayCsvSchema } from "../../lib/gateway-adapters";
import { reconcileCsvs } from "../../lib/reconciliation";
import { getEntitlements, getOrgId } from "../../lib/org";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");
  const rows = await env.DB.prepare(
    "SELECT id, created_at, gateway, total_transactions, total_issues, total_loss_cents, health_score FROM runs WHERE user_id = ? ORDER BY created_at DESC LIMIT 100"
  )
    .bind(user.id)
    .all();
  return json({ runs: rows.results });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await getSessionUser(request, env);
  if (!user) return fail(401, "Sign in required");

  const body = await readJson(request);
  if (!body) return fail(400, "Invalid JSON body (max 5 MB)");
  const shopifyCsv = String(body.shopifyCsv || "");
  const gatewayCsv = String(body.gatewayCsv || "");
  const merchantName = String(body.merchantName || user.name || "My store").trim().slice(0, 120);
  if (!shopifyCsv.trim() || !gatewayCsv.trim()) return fail(400, "Upload both an orders CSV and a payment CSV");

  // Plan limits (server-side), from the Payments subscription.
  const plan = (await getEntitlements(env, await getOrgId(env, user), user)).payments;
  const { runsPerMonth } = PLAN_LIMITS[plan];
  if (Number.isFinite(runsPerMonth)) {
    const used = await env.DB.prepare("SELECT COUNT(*) AS n FROM runs WHERE user_id = ? AND created_at >= ?")
      .bind(user.id, monthStartIso())
      .first<{ n: number }>();
    if ((used?.n ?? 0) >= runsPerMonth) {
      return fail(402, `Your ${plan} plan includes ${runsPerMonth} run${runsPerMonth === 1 ? "" : "s"} per month. Upgrade to run more.`);
    }
  }
  const maxRows = maxRowsFor(plan);
  if (countCsvRows(shopifyCsv) > maxRows || countCsvRows(gatewayCsv) > maxRows) {
    return fail(413, `Your plan allows up to ${maxRows} rows per file`);
  }

  const gatewayType = detectGateway(parseCsvHeaders(gatewayCsv));
  const schema = validateGatewayCsvSchema({ gatewayType, csv: gatewayCsv });
  if (!schema.ok) return fail(422, schema.error);

  const runId = crypto.randomUUID();
  const { report, exceptions } = reconcileCsvs({
    merchantId: user.id,
    runId,
    merchantName,
    shopifyCsv,
    processorCsv: gatewayCsv,
    processorType: gatewayType,
    processorFileName: "upload.csv",
  });

  const createdAt = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO runs (id, user_id, created_at, gateway, total_transactions, total_issues, total_loss_cents, health_score, report_json, exceptions_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      runId,
      user.id,
      createdAt,
      gatewayType,
      report.totalTransactions,
      report.totalIssues,
      report.totalLossCents,
      report.healthScore,
      JSON.stringify(report),
      JSON.stringify(exceptions)
    )
    .run();

  return json({ id: runId, report }, 201);
};
