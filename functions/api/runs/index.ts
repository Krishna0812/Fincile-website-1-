import type { Env } from "../../lib/env";
import { getSessionUser } from "../../lib/auth";
import { fail, json, readJson } from "../../lib/http";
import { PLAN_LIMITS, maxRowsFor, monthStartIso } from "../../lib/plans";
import { countCsvRows } from "../../lib/csv";
import { gatewaysLabel, readPayoutFiles } from "../../lib/payout-files";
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
  const merchantName = String(body.merchantName || user.name || "My store").trim().slice(0, 120);
  if (!shopifyCsv.trim()) return fail(400, "Upload both an orders CSV and at least one payment CSV");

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
  if (countCsvRows(shopifyCsv) > maxRows) {
    return fail(413, `Your plan allows up to ${maxRows} rows per file`);
  }

  const payouts = readPayoutFiles(body, maxRows);
  if (!payouts.ok) return fail(payouts.status, payouts.error);
  const gatewayType = payouts.files[0].processorType;

  const runId = crypto.randomUUID();
  const { report, exceptions } = reconcileCsvs({
    merchantId: user.id,
    runId,
    merchantName,
    shopifyCsv,
    processorCsvs: payouts.files,
    processorType: gatewayType,
    processorFileName: payouts.files[0].processorFileName,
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
      gatewaysLabel(payouts.files),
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
