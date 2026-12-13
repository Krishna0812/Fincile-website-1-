import { countCsvRows, parseCsvHeaders } from "./csv";
import { detectGateway, validateGatewayCsvSchema } from "./gateway-adapters";
import type { GatewayType } from "./types";

// One audit can check a Shopify orders file against several payment files at once
// (for example Shopify Payments, PayPal and Klarna). The engine already merges sources.
export const MAX_PAYOUT_FILES = 5;

export type PayoutFile = { csv: string; processorType: GatewayType; processorFileName: string };
export type PayoutFilesResult = { ok: true; files: PayoutFile[] } | { ok: false; status: number; error: string };

const bad = (status: number, error: string): PayoutFilesResult => ({ ok: false, status, error });

// Accepts `gatewayCsvs: [{ csv, name }]` (new) or `gatewayCsv: "..."` (old clients).
export function readPayoutFiles(body: Record<string, unknown>, maxRows: number): PayoutFilesResult {
  const raw: Array<{ csv: string; name: string }> = [];
  if (Array.isArray(body.gatewayCsvs)) {
    body.gatewayCsvs.forEach((item, i) => {
      const obj = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
      const csv = typeof item === "string" ? item : String(obj?.csv ?? "");
      const name = typeof obj?.name === "string" && obj.name.trim() ? obj.name.trim().slice(0, 120) : `Payment file ${i + 1}`;
      raw.push({ csv, name });
    });
  } else if (body.gatewayCsv !== undefined) {
    raw.push({ csv: String(body.gatewayCsv ?? ""), name: "Payment file" });
  }

  if (raw.length === 0) return bad(400, "Upload both an orders CSV and at least one payment CSV");
  if (raw.length > MAX_PAYOUT_FILES) return bad(400, `Upload up to ${MAX_PAYOUT_FILES} payment files per audit`);

  const files: PayoutFile[] = [];
  for (const f of raw) {
    if (!f.csv.trim()) return bad(400, `${f.name} is empty`);
    if (countCsvRows(f.csv) > maxRows) return bad(413, `Your plan allows up to ${maxRows} rows per file. ${f.name} has more.`);
    const processorType = detectGateway(parseCsvHeaders(f.csv));
    const schema = validateGatewayCsvSchema({ gatewayType: processorType, csv: f.csv });
    if (!schema.ok) return bad(422, `${f.name}: ${schema.error}`);
    files.push({ csv: f.csv, processorType, processorFileName: f.name });
  }
  return { ok: true, files };
}

// Stored in runs.gateway and shown on the dashboard, e.g. "shopify_payments, paypal".
export function gatewaysLabel(files: PayoutFile[]): string {
  return Array.from(new Set(files.map((f) => f.processorType))).join(", ");
}
