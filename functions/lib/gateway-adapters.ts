import { parseCsv } from "./csv";
import type { GatewayTransaction, GatewayType } from "./types";

type AdapterContext = {
  merchantId: string;
  runId: string;
  sourceName: string;
};

type RawRow = Record<string, string>;
type TransactionType = GatewayTransaction["transactionType"];

export type GatewayFieldMap = {
  orderRef?: string[];
  amount?: string[];
  fee?: string[];
  net?: string[];
  status?: string[];
  occurredAt?: string[];
  settlementAt?: string[];
  transactionId?: string[];
  currency?: string[];
  type?: string[];
};

type GatewayAdapter = {
  type: GatewayType;
  label: string;
  normalize(rows: RawRow[], context: AdapterContext): GatewayTransaction[];
};

const gatewayAliases: Record<string, GatewayType> = {
  "2checkout": "twocheckout",
  "2co": "twocheckout",
  "afterpay": "afterpay",
  "authorize.net": "authorize_net",
  "authorizenet": "authorize_net",
  "braintree": "braintree",
  "clearpay": "afterpay",
  "klarna": "klarna",
  "paypal": "paypal",
  "shopify": "shopify_payments",
  "shopify payments": "shopify_payments",
  "square": "square",
  "stripe": "stripe"
};

// BUG FIX (pre-submission audit, Track A): real gateway CSV exports commonly
// annotate a column name with a parenthetical or bracketed suffix - Stripe's
// real Dashboard Balance CSV export uses "Created (UTC)", Stripe's Sigma
// export uses bracket-notation metadata columns like "metadata[order_id]".
// Previously only spaces/hyphens were folded to underscores, so
// "Created (UTC)" normalized to "created_(utc)" - never equal to the field
// map's "created_utc" candidate - and "metadata[order_id]" normalized to
// itself, never equal to "metadata_order_id". Confirmed via this repo's own
// corpus fixtures (stripe/07_dashboard_csv_charge = finding F-1,
// stripe/08_sigma_bracket_metadata = finding F-2), both previously marked
// UNSUPPORTED rather than fixed. Stripping ()[] entirely (treating them as
// pure punctuation noise, not content) before word-separator normalization
// fixes both: "created (utc)" -> "created utc" -> "created_utc";
// "metadata[order_id]" -> "metadataorder_id"... - see below, this alone
// isn't quite enough for the bracket case (no space around the bracket), so
// brackets are folded to underscores like spaces/hyphens are, not stripped
// bare: "metadata[order_id]" -> "metadata_order_id_" -> collapsed/trimmed ->
// "metadata_order_id", matching the field map candidate exactly.
function normalizeKey(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[()[\]/]/g, "_")
    .replace(/[\s-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

function rowValue(record: RawRow, key: string) {
  if (record[key] !== undefined) return record[key];
  const normalized = normalizeKey(key);
  const found = Object.keys(record).find((candidate) => normalizeKey(candidate) === normalized);
  return found ? record[found] : undefined;
}

function pickFirst(record: RawRow, keys: string[], fallback = "") {
  for (const key of keys) {
    const value = rowValue(record, key);
    if (value !== undefined && value !== null && String(value).trim() !== "") return value;
  }
  return fallback;
}

// ISO 4217 currencies with no subunit (1 unit = 1 "cent")
const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF","CLP","DJF","GNF","ISK","JPY","KMF","KRW","MGA","PYG",
  "RWF","UGX","VND","VUV","XAF","XOF","XPF","TWD"
]);

// Absurd CSV values must not silently corrupt report-wide aggregates - see the
// matching bound and full explanation on lib/reconciliation.ts's Shopify-order
// side. moneyToCents() itself keeps its existing signature/behavior here
// (unlike reconciliation.ts's version) because its return value flows,
// unchanged, into GatewayTransaction.amountCents/feeAmountCents/netAmountCents
// across every direct-gateway adapter - baseNormalize() below is where the
// bound is actually enforced, once, after all three are computed.
const MAX_REASONABLE_AMOUNT_CENTS = 100_000_000_00;

function moneyToCents(raw: string, centsBased = false) {
  const normalized = (raw || "0").replace(/[^0-9.-]+/g, "");
  const value = Number.parseFloat(normalized || "0");
  if (Number.isNaN(value)) return 0;
  return centsBased ? Math.round(value) : Math.round(value * 100);
}

function normalizeDate(value: string) {
  const trimmed = (value || "").trim();
  if (!trimmed) return "";
  if (/^\d{9,11}$/.test(trimmed)) return new Date(Number(trimmed) * 1000).toISOString().slice(0, 10);
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return trimmed.slice(0, 10);
}

function normalizeOrderRef(value: string) {
  const cleaned = (value || "")
    .trim()
    .replace(/^order[_\-\s]?/i, "")
    .replace(/^ord[_\-\s]?/i, "")
    .replace(/^#/, "");
  return cleaned ? cleaned.toUpperCase().replace(/\s+/g, "") : "";
}

function inferOrderRef(row: RawRow, keys: string[]) {
  const direct = normalizeOrderRef(pickFirst(row, keys, ""));
  if (direct) return direct;
  const haystack = Object.values(row).join(" ");
  // Try the most specific pattern first. A single alternation like
  // /#\d+|order[...]+|ord[...]+/ has String.match() scan left-to-right and
  // stop at whichever alternative matches EARLIEST in the string - not
  // whichever is most specific. A free-text field like Stripe's
  // "Description: Shopify Order #1007" then matches the bare word "Order"
  // itself (ord + "er" satisfies [a-z0-9-]+) before the scan ever reaches
  // "#1007" a few characters later. normalizeOrderRef() then strips that
  // "order" prefix down to an empty string, silently discarding a
  // reference that was right there in the same text. Checking the
  // unambiguous "#1234" form as its own pass first - falling back to the
  // word-prefixed form (e.g. Square's "Order ORD-1001") only when no
  // "#digits" pattern exists at all - fixes the extraction without
  // touching what either pattern is allowed to match.
  const hashMatch = haystack.match(/#\d+/);
  if (hashMatch) return normalizeOrderRef(hashMatch[0]);
  // BUG FIX (pre-submission audit, Track A): every field's value is joined
  // with a single space, indistinguishable from a real space WITHIN a
  // field's own text - so a Description ending in a bare "order"/"ord" with
  // no number after it (e.g. "Payment for order", genuinely incomplete/
  // malformed data, not a hypothetical - reproduced live) let the greedy
  // [a-z0-9-]+ run straight across that field boundary into the START of
  // the NEXT column's value (a customer email in the reproduction:
  // "...order a@example.com" matched "order a" -> a false ref of "A").
  // Requiring at least one digit in the captured suffix closes this without
  // narrowing anything the two comments above already established this
  // pattern needs to match (Square's "Order ORD-1001" still matches - it
  // has a digit; a bare "order"/"ord" with no digit anywhere nearby now
  // correctly matches nothing rather than guessing).
  return normalizeOrderRef(haystack.match(/order[_\-\s]?[a-z0-9-]*\d[a-z0-9-]*|ord[_\-\s]?[a-z0-9-]*\d[a-z0-9-]*/i)?.[0] || "");
}

// BUG FIX (pre-submission audit, Track A): a gateway CSV whose ONLY
// success/status signal is a generic word like "succeeded" (Stripe's real,
// literal charge-status value - not a hypothetical) fell through every
// keyword check here to "unknown" - and an "unknown"-typed transaction is
// silently excluded from every matching tier in reconciliation.ts's
// buildTxnIndexes (byRef/fuzzyCharge/fuzzyRefund all skip anything that
// isn't exactly "charge" or "refund"), so it could NEVER match any order
// regardless of how well the amount/date/reference lined up. Live-reproduced
// with a synthetic Stripe balance-history-style CSV (id/Created/Amount/
// Currency/Fee/Status/Description columns, Status="succeeded", no separate
// type/reporting_category column) - every row came back transactionType:
// "unknown" and every order showed "Missing Payment" despite exact amount
// and reference matches. "succeeded"/"success" are now recognized charge
// keywords. signedRawAmountCents (passed by baseNormalize, using the SAME
// sign the row's amount column actually carries) is checked BEFORE those
// keywords specifically because a completed REFUND's status is very
// commonly the exact same generic word ("succeeded", "completed") as a
// completed charge's status when there's no separate type column to
// disambiguate - Stripe, Square, and Adyen's real export formats all use a
// negative amount to mean "this row is a refund," so that sign is a more
// reliable signal than a generic success word ever is on its own.
function inferTxnType(row: RawRow, fieldMap?: GatewayFieldMap, signedRawAmountCents?: number): TransactionType {
  const status = pickFirst(row, fieldMap?.status || ["Status", "State", "Result"], "").toLowerCase().trim();
  const explicit = pickFirst(row, fieldMap?.type || ["Transaction Type", "Type", "Kind", "Reporting Category", "Event Type"], "").toLowerCase().trim();
  const value = `${explicit} ${status}`;
  // Before refund/reversal: "dispute_reversal" and "Chargeback Reversal" are
  // dispute events, not refunds. Stripe also records disputes as
  // type=adjustment whose source is the Dispute object (du_ / older dp_ IDs).
  if (value.includes("dispute") || value.includes("chargeback")) return "dispute";
  if (explicit === "adjustment" && /^(du|dp)_/i.test(pickFirst(row, ["source", "Source", "Source ID", "source_id"], "").trim())) return "dispute";
  if (value.includes("refund") || value.includes("reversal") || value.includes("return") || value.includes("credit")) return "refund";
  if (value.includes("payout") || value.includes("withdrawal") || value.includes("transfer")) return "payout";
  if (value.includes("fee") || value.includes("commission")) return "fee";
  if (value.includes("adjustment")) return "adjustment";
  if (typeof signedRawAmountCents === "number" && signedRawAmountCents < 0) return "refund";
  if (value.includes("charge") || value.includes("payment") || value.includes("sale") || value.includes("capture") || value.includes("debit") || value.includes("paid") || value.includes("completed") || value.includes("settled") || value.includes("succeeded") || value.includes("success")) {
    return "charge";
  }
  return "unknown";
}

export function detectGateway(headers: string[]): GatewayType {
  const normalized = new Set(headers.map(normalizeKey));

  // Checked in order from the rarest/most gateway-specific column name to
  // the most generic, since several gateways export near-identical generic
  // column sets (id/type/source/amount/fee/net/currency) and only one or two
  // columns actually tell them apart. Every check matches a whole normalized
  // column name, never a substring of the header row, so an unrelated column
  // that merely contains these letters can't trigger a match. Each check was
  // verified against every corpus fixture for its gateway (see
  // lib/gateway-detection.test.ts). The previous version of this function
  // (substring checks for things like "trans_id" or the gateway's own name,
  // which real exports don't contain) mismatched 39 of the 60 corpus
  // fixtures. It did run on real uploads: the "Other / CSV Upload" choice
  // (generic_csv) uses it to guess the gateway before falling back to generic
  // column matching.
  const has = (...names: string[]) => names.some((name) => normalized.has(name));
  if (has("psp_reference")) return "adyen";
  if (has("vpa", "acquirer_data")) return "razorpay";
  if (has("aba_routing", "authorized_amount")) return "authorize_net";
  if (has("cash_app", "dinein_table_number", "device_nickname", "pan_suffix")) return "square";
  if (has("from_email_address", "reference_txn_id")) return "paypal";
  if (has("consumer_email", "net_settlement_amount")) return "afterpay";
  if (has("merchant_account_id", "processor_auth_code")) return "braintree";
  if (has("captured_amount") && has("order_id")) return "klarna";
  if (has("sale_id", "vendor_order_id")) return "twocheckout";
  if (has("created_utc", "metadata_order_id", "customer_facing_amount", "automatic_payout_effective_at")) return "stripe";
  // Shopify Payments' own CSV export shares its generic column names
  // (id/type/source/amount/fee/net/currency/available_on) with Stripe's -
  // the one reliable tell is a bare "Order" column (Stripe's equivalent is
  // always "metadata[order_id]", already matched above).
  if (has("available_on") && has("order")) return "shopify_payments";
  return "unknown";
}

function detectGatewayFromRows(rows: RawRow[]) {
  return rows[0] ? detectGateway(Object.keys(rows[0])) : "unknown";
}

function compactRowMetadata(row: RawRow, gatewayType: GatewayType, context: AdapterContext, transactionType: TransactionType) {
  return {
    sourceName: context.sourceName,
    detectedGateway: gatewayType,
    transactionType,
    sourceColumns: Object.keys(row).map(normalizeKey).sort(),
    retainedRawFinancialData: false
  };
}

function baseNormalize(rows: RawRow[], gatewayType: GatewayType, context: AdapterContext, fieldMap: GatewayFieldMap = {}, options: { centsBased?: boolean } = {}) {
  const now = new Date().toISOString();
  return rows.map((row) => {
    // Currency/amount computed before transactionType so inferTxnType can use
    // the amount's own sign as a refund-vs-charge tiebreaker (see its own
    // comment) - this does not change amountCents itself, which is still
    // Math.abs'd immediately below exactly as before.
    const currency = pickFirst(row, fieldMap.currency || ["Currency", "Currency Code"], "USD").toUpperCase();
    const centsBased = options.centsBased || ZERO_DECIMAL_CURRENCIES.has(currency);
    const netMultiplier = centsBased ? 1 : 100;
    const rawAmount = pickFirst(row, fieldMap.amount || ["Gross Amount", "Amount", "Gross", "Total", "Value", "Captured Amount"], "0");
    const signedRawAmountCents = moneyToCents(rawAmount, centsBased);
    const transactionType = inferTxnType(row, fieldMap, signedRawAmountCents);
    const amountCents = Math.abs(signedRawAmountCents);
    const feeAmountCents = Math.abs(moneyToCents(pickFirst(row, fieldMap.fee || ["Fee", "Fees", "Fee Amount", "Processing Fee"], "0"), centsBased));
    const netFallback = transactionType === "refund" ? amountCents : amountCents - feeAmountCents;
    const signedNetCents = moneyToCents(pickFirst(row, fieldMap.net || ["Net Amount", "Net", "Settled", "Settlement Amount"], String(netFallback / netMultiplier)), centsBased);
    const netAmountCents = Math.abs(signedNetCents);
    // Disputes keep their direction (negative = funds withdrawn, positive =
    // reinstated) so reconciliation can net them per order. Some exports put
    // the direction only on Net (gross shown unsigned).
    const disputeAmountCents = signedRawAmountCents < 0 || signedNetCents < 0 ? -amountCents : amountCents;

    // A magnitude this far beyond any real single-transaction amount, or an
    // amount column with no numeric content at all (moneyToCents silently
    // resolves that to 0 the same way a genuinely-blank cell does), almost
    // always means the wrong column, currency, or unit was used - reject the
    // file rather than let it silently produce a corrupted ghost-transaction
    // total or an invisible $0 charge.
    const rawAmountTrimmed = rawAmount.trim();
    if (rawAmountTrimmed !== "" && !/\d/.test(rawAmountTrimmed)) {
      throw new GatewaySchemaValidationError(
        `A row's amount value ("${rawAmount}") has no numeric content and could not be parsed. Check that the correct amount column was mapped.`
      );
    }
    if (amountCents > MAX_REASONABLE_AMOUNT_CENTS || feeAmountCents > MAX_REASONABLE_AMOUNT_CENTS || netAmountCents > MAX_REASONABLE_AMOUNT_CENTS) {
      throw new GatewaySchemaValidationError(
        `A row's amount, fee, or net value is beyond a reasonable $100M bound. Check that the correct column, currency, and unit were used.`
      );
    }

    return {
      id: crypto.randomUUID(),
      runId: context.runId,
      merchantId: context.merchantId,
      gatewayType,
      externalTransactionId: pickFirst(row, fieldMap.transactionId || ["Transaction ID", "ID", "Txn ID", "Reference", "Trans ID"], ""),
      externalOrderReference: inferOrderRef(row, fieldMap.orderRef || ["Order ID", "Order", "Order Number", "Reference", "Invoice", "Invoice ID"]),
      transactionType,
      status: pickFirst(row, fieldMap.status || ["Status", "State", "Result"], "").toLowerCase().trim() || "unknown",
      amountCents: transactionType === "dispute" ? disputeAmountCents : amountCents,
      currency,
      occurredAt: normalizeDate(pickFirst(row, fieldMap.occurredAt || ["Created", "Date", "Timestamp", "Created At"], "")),
      settlementAt: normalizeDate(pickFirst(row, fieldMap.settlementAt || ["Settlement Date", "Settled At", "Payout Date", "Created", "Date"], "")),
      feeAmountCents,
      netAmountCents,
      rawPayloadJson: JSON.stringify(compactRowMetadata(row, gatewayType, context, transactionType)),
      createdAt: now
    } satisfies GatewayTransaction;
  });
}

// Field maps are hoisted to named constants (rather than inlined into each
// adapter's normalize()) so the schema validator below can check a gateway's
// *expected* column names against a file's *actual* headers using the exact
// same candidate lists baseNormalize()/pickFirst() use — one source of
// truth, no risk of the validator and the normalizer silently drifting apart.
// "Description"/"Statement Descriptor" are deliberately NOT direct orderRef
// candidates here: a Stripe charge description is free text (e.g. "Payment
// for order ORD-1001"), and pickFirst() would return the whole string as-is.
// normalizeOrderRef() only strips a leading order/ord prefix, so a full
// sentence comes out as garbage ("PAYMENTFORORDERORD-1001") that never
// matches Shopify's order id. inferOrderRef()'s haystack-regex fallback
// (used automatically whenever no direct candidate matches - see below)
// already scans every column, including Description, and correctly extracts
// an embedded reference either way - same mechanism Square relies on.
const stripeFieldMap: GatewayFieldMap = {
  orderRef: ["metadata_order_id", "metadata_order_name", "Order ID"],
  amount: ["amount", "Gross", "Gross Amount"],
  fee: ["fee", "Fees", "Fee Amount"],
  net: ["net", "Net", "Net Amount"],
  status: ["status", "Status"],
  occurredAt: ["created", "Created", "created_utc"],
  settlementAt: ["available_on", "Created", "created_utc"],
  transactionId: ["id", "charge_id", "balance_transaction_id", "Balance Transaction ID"],
  currency: ["currency", "Currency"],
  type: ["reporting_category", "type", "Transaction Type"]
};

const paypalFieldMap: GatewayFieldMap = {
  orderRef: ["Invoice Number", "Invoice ID", "Custom Number", "Order ID", "Reference"],
  amount: ["Gross", "Amount", "Gross Amount", "transaction_amount"],
  fee: ["Fee", "Fee Amount"],
  net: ["Net", "Net Amount"],
  status: ["Status", "transaction_status"],
  occurredAt: ["Date", "Transaction Date", "transaction_initiation_date"],
  settlementAt: ["Date", "Transaction Date", "transaction_updated_date"],
  transactionId: ["Transaction ID", "transaction_id", "ID"],
  currency: ["Currency", "currency_code"],
  type: ["Type", "transaction_type", "transaction_event_code"]
};

const shopifyPaymentsFieldMap: GatewayFieldMap = {
  orderRef: ["Order", "Order ID", "source_id", "Source ID", "Reference"],
  amount: ["Amount", "Gross Amount", "gross"],
  fee: ["Fee", "Fee Amount"],
  net: ["Net", "Net Amount"],
  status: ["Status"],
  // "Created at" (lowercase 'a') confirmed as a real Shopify Payments Payouts
  // export column variant (finding F-5, previously documented as an
  // unfixed degraded-date-matching case in corpus/shopify_payments/04_created_at_lowercase).
  occurredAt: ["Transaction Date", "transaction_date", "Date", "Processed At", "Created at", "created_at"],
  settlementAt: ["Available On", "Payout Date", "payout_date", "Date"],
  transactionId: ["Transaction ID", "transaction_id", "Payout ID", "payout_id", "ID"],
  currency: ["Currency", "currency"],
  type: ["Type", "transaction_type"]
};

const squareFieldMap: GatewayFieldMap = {
  orderRef: ["Order ID", "Reference ID", "Receipt Number"],
  amount: ["Total Collected", "Gross Sales", "Amount", "Net Sales"],
  fee: ["Fees", "Processing Fee"],
  net: ["Net Total", "Net Sales", "Net Amount"],
  transactionId: ["Transaction ID", "Payment ID", "Tender ID", "tender_id"],
  occurredAt: ["Date", "Transaction Date", "Created At"],
  settlementAt: ["Deposit Date", "Settlement Date", "Date"],
  type: ["sq_type", "Type", "Transaction Type", "Description"]
};

const authorizeNetFieldMap: GatewayFieldMap = {
  orderRef: ["Invoice Number", "Invoice Num", "Order ID", "Description", "Reference"],
  amount: ["Total Amount", "Settlement Amount", "Settle Amount", "Amount", "Gross Amount"],
  transactionId: ["Trans ID", "Transaction ID", "trans_id"],
  occurredAt: ["Submit Date/Time", "Submit Time", "Date"],
  // "Settlement Date/Time" (with slash and time component) confirmed as a
  // real Authorize.net export variant (finding F-3, previously documented
  // as an unfixed degraded-date-matching case in
  // corpus/authorize_net/04_settlement_date_column).
  settlementAt: ["Settlement Date", "Settle Date", "Date", "Settlement Date/Time"],
  type: ["Transaction Type", "Transaction Status", "Type", "Description"]
};

const braintreeFieldMap: GatewayFieldMap = {
  orderRef: ["Order ID", "order_id", "Reference"],
  // "Settlement Amount" confirmed as Braintree's real column name via
  // Braintree's own GitHub SDK test fixture (transaction-level interchange
  // fee report) - the previous candidate list never matched a real export.
  amount: ["Settlement Amount", "Amount", "Disbursement Amount", "Gross Amount"],
  fee: ["Service Fee", "Fee"],
  net: ["Net Amount", "Disbursement Amount"],
  currency: ["Settlement Currency ISO Code", "Currency Code", "Currency"],
  transactionId: ["Transaction ID", "transaction_id", "ID"],
  occurredAt: ["Create Time", "Created At", "Created", "Date"],
  settlementAt: ["Settlement Time", "Disbursement Date", "Settlement Date", "Date"],
  type: ["Type", "Transaction Type"]
};

const twocheckoutFieldMap: GatewayFieldMap = {
  orderRef: ["Vendor Order Number", "Vendor Order ID", "merchant_order_id", "Order ID", "Reference"],
  amount: ["Sale Amount", "Gross", "Amount"],
  fee: ["Commission", "Fee"],
  net: ["Net Amount", "Net"],
  currency: ["Sale Currency", "Currency"],
  transactionId: ["Sale ID", "Transaction ID", "sale_id"],
  // "Sale Date/Time" (with slash and time component) confirmed as a real
  // 2Checkout export variant (finding F-4, previously documented as an
  // unfixed degraded-date-matching case in
  // corpus/twocheckout/05_sale_date_slash_column).
  occurredAt: ["Sale Date", "Date", "Created", "Sale Date/Time"],
  settlementAt: ["Sale Date", "Payment Date", "Settlement Date", "Date", "Sale Date/Time"],
  type: ["tco_type", "Transaction Type", "Type", "Order Status"]
};

const razorpayFieldMap: GatewayFieldMap = {
  orderRef: ["receipt", "Reference"],
  amount: ["amount", "Amount"],
  fee: ["fee", "Fee"],
  net: ["settled_amount", "Net Amount", "Net"],
  transactionId: ["id", "payment_id", "Transaction ID"],
  occurredAt: ["created_at", "Created At", "Date"],
  settlementAt: ["settled_at", "Settlement Date", "created_at", "Date"],
  type: ["type", "entity", "method", "Transaction Type"]
};

// klarna_gross/ap_type are synthetic columns the adapters below inject onto
// each row before calling baseNormalize() — they never appear as real CSV
// headers, so including them here is harmless: header-based validation just
// falls through to the real candidate names alongside them.
const klarnaFieldMap: GatewayFieldMap = {
  orderRef: ["merchant_reference1", "Merchant Reference"],
  amount: ["klarna_gross", "captured_amount", "Capture Amount", "Amount", "Gross Amount"],
  fee: ["fee", "Fee"],
  net: ["settlement_amount", "Net Amount", "Net"],
  transactionId: ["capture_id", "Transaction ID", "payment_reference"],
  occurredAt: ["capture_date", "Created At", "Date"],
  settlementAt: ["settlement_date", "Payout Date", "Date"],
  type: ["type", "event_type", "Transaction Type"]
};

const afterpayFieldMap: GatewayFieldMap = {
  orderRef: ["Merchant Order ID", "Order ID", "Merchant Reference", "order_id", "Reference"],
  // "Order Amount" confirmed as Afterpay's real column name via Afterpay's
  // official developer settlement-report documentation - the previous
  // candidate list never matched a real export.
  amount: ["Order Amount", "Payment Amount", "Gross Amount", "Amount", "Transaction Amount"],
  fee: ["Fee", "Merchant Fee"],
  net: ["Net Settlement Amount", "Net Settlement", "Net Amount", "Settlement Amount"],
  transactionId: ["Transaction ID", "Payment ID", "ID"],
  currency: ["Payment Currency", "Currency", "Settlement Currency"],
  occurredAt: ["Payment Date", "Transaction Date", "Date", "Created At"],
  settlementAt: ["Settlement Date", "Payout Date", "Payment Date", "Date"],
  type: ["ap_type", "Transaction Type", "Type"]
};

// Razorpay's internal order_id (e.g. "order_ABC123") is not a Shopify order
// number. inferOrderRef()'s haystack scans all row values, so leaving
// order_id populated would cause it to extract the stripped suffix
// ("ABC123") as a false ref. The authoritative Shopify reference is always
// in the "receipt" field. Named and hoisted out of the adapter (rather than
// inlined in normalize()) so validateGatewayCsvSchema() can apply the exact
// same transformation before deciding whether a usable reference exists -
// otherwise the validator can see (and pass) a reference in the raw
// order_id column that the real normalizer is then going to deliberately
// erase, which is exactly the validator/normalizer mismatch this fixes.
function blankRazorpayInternalOrderId(row: RawRow): RawRow {
  const receipt = row["receipt"] || row["Receipt"] || "";
  if (receipt) return row;
  return { ...row, order_id: "", Order_ID: "" };
}

// Gateway-specific row preprocessing some adapters apply before normalizing.
// validateGatewayCsvSchema() must run the same preprocessing before its
// orderRef haystack check, or it can validate against data the real
// normalizer never actually sees.
const rowPreprocessors: Partial<Record<GatewayType, (row: RawRow) => RawRow>> = {
  razorpay: blankRazorpayInternalOrderId
};

const adapters: Record<GatewayType, GatewayAdapter> = {
  stripe: {
    type: "stripe",
    label: "Stripe",
    normalize(rows, context) {
      return baseNormalize(rows, "stripe", context, stripeFieldMap);
    }
  },
  paypal: {
    type: "paypal",
    label: "PayPal",
    normalize(rows, context) {
      return baseNormalize(rows, "paypal", context, paypalFieldMap);
    }
  },
  shopify_payments: {
    type: "shopify_payments",
    label: "Shopify Payments",
    normalize(rows, context) {
      return baseNormalize(rows, "shopify_payments", context, shopifyPaymentsFieldMap);
    }
  },
  square: {
    type: "square",
    label: "Square",
    normalize(rows, context) {
      // Square Transaction CSV has two "Category" columns (col 3: transaction type,
      // col 24: item category). CSV parsers use last-wins, so col 24 (empty) overwrites
      // col 3 ("Sale"/"Refund"). Use Amount sign + Transaction Status instead.
      //
      // Read the amount via the same candidate list squareFieldMap.amount itself
      // uses ("Total Collected", "Gross Sales", "Amount", "Net Sales"), not a
      // hardcoded two-name check - a real Square export using "Total Collected" or
      // "Net Sales" as its amount column (both legitimate, documented Square export
      // options) made every refund row's negative sign invisible to this check, so
      // it fell through to txStatus === "completed" (true for refund rows in real
      // Square exports too) and silently classified every refund as a charge -
      // inflating revenue and hiding real refund exceptions. Confirmed via a live
      // 11-gateway reconciliation-accuracy test: renaming only the amount column to
      // "Amount" (byte-identical otherwise) produced the correct result.
      const processedRows = rows.map((row) => {
        const rawAmt = String(pickFirst(row, squareFieldMap.amount || [], "0")).replace(/[^0-9.-]/g, "");
        const amt = Number.parseFloat(rawAmt || "0");
        const txStatus = (row["Transaction Status"] || "").toLowerCase();
        const sq_type = amt < 0 ? "refund"
          : (txStatus === "completed" || txStatus === "success") ? "completed"
          : amt > 0 ? "completed"
          : "";
        return { ...row, sq_type };
      });
      return baseNormalize(processedRows, "square", context, squareFieldMap);
    }
  },
  adyen: {
    type: "adyen",
    label: "Adyen",
    normalize(rows, context) {
      const now = new Date().toISOString();
      return rows.map((row) => {
        const adyenTypeRaw = (row["Record Type"] || row["Type"] || "").toLowerCase().trim();
        const adyenTypeMap: Partial<Record<string, TransactionType>> = {
          settled: "charge",
          refunded: "refund",
          chargebackreceived: "dispute",
          chargebackaccepted: "dispute",
          chargebackrejected: "dispute",
          merchantpayout: "payout"
        };
        // Currency/amount computed before transactionType so the inferTxnType
        // FALLBACK below (only reached when adyenTypeMap has no entry for this
        // row's Record Type) can use Adyen's debit/credit direction as a
        // refund-vs-charge tiebreaker - parity with baseNormalize's
        // signedRawAmountCents behaviour for every other gateway. Extract
        // currency first so ZERO_DECIMAL_CURRENCIES applies correctly.
        const adyenCurrency = (row["Currency"] || row["Currency (GC)"] || row["currency"] || "USD").toUpperCase();
        const centsBased = ZERO_DECIMAL_CURRENCIES.has(adyenCurrency);
        // Adyen uses separate Debit/Credit columns — pick whichever is non-zero
        const debit = Math.abs(moneyToCents(row["Gross Debit (GC)"] || row["Main Debit (MC)"] || "0", centsBased));
        const credit = Math.abs(moneyToCents(row["Gross Credit (GC)"] || row["Main Credit (MC)"] || "0", centsBased));
        const amountCents = debit > 0 ? debit : credit;
        // Adyen has no single signed amount column: a non-zero Gross Debit with
        // no offsetting credit means money flowed OUT of the merchant
        // (refund/payout) - the same signal a negative amount carries for
        // Stripe/Square/Adyen's own balance exports.
        const signedRawAmountCents = credit > 0 ? credit : (debit > 0 ? -debit : 0);
        const transactionType: TransactionType = adyenTypeMap[adyenTypeRaw] ?? inferTxnType(row, { type: ["Record Type", "Type"] }, signedRawAmountCents);
        const feeDebit = Math.abs(moneyToCents(row["Commission (NC)"] || "0", centsBased))
          + Math.abs(moneyToCents(row["Markup (NC)"] || "0", centsBased))
          + Math.abs(moneyToCents(row["Scheme Fees (NC)"] || "0", centsBased));
        const netCredit = Math.abs(moneyToCents(row["Net Credit (NC)"] || row["Net Debit (NC)"] || "0", centsBased));
        return {
          id: crypto.randomUUID(),
          runId: context.runId,
          merchantId: context.merchantId,
          gatewayType: "adyen" as GatewayType,
          externalTransactionId: pickFirst(row, ["Psp Reference", "psp_reference", "Transaction ID"], ""),
          externalOrderReference: inferOrderRef(row, ["Merchant Reference", "merchant_reference", "Order ID", "Reference"]),
          transactionType,
          status: (row["Record Type"] || row["Type"] || "").toLowerCase().trim() || "unknown",
          amountCents: transactionType === "dispute" ? signedRawAmountCents : amountCents,
          currency: adyenCurrency,
          occurredAt: normalizeDate(row["Batch Date"] || row["Creation Date"] || row["Booking Date"] || row["Date"] || ""),
          settlementAt: normalizeDate(row["SentForSettle Date"] || row["Booking Date"] || row["Settlement Date"] || row["Date"] || row["Creation Date"] || ""),
          feeAmountCents: feeDebit,
          netAmountCents: netCredit,
          rawPayloadJson: JSON.stringify(compactRowMetadata(row, "adyen", context, transactionType)),
          createdAt: now
        } satisfies GatewayTransaction;
      });
    }
  },
  authorize_net: {
    type: "authorize_net",
    label: "Authorize.net",
    normalize(rows, context) {
      return baseNormalize(rows, "authorize_net", context, authorizeNetFieldMap);
    }
  },
  braintree: {
    type: "braintree",
    label: "Braintree",
    normalize(rows, context) {
      return baseNormalize(rows, "braintree", context, braintreeFieldMap);
    }
  },
  twocheckout: {
    type: "twocheckout",
    label: "2Checkout",
    normalize(rows, context) {
      // 2Checkout Order Status uses "COMPLETE" (not "COMPLETED") for paid orders
      // and "REFUND" for refunds. Map to standard keywords before inferTxnType runs.
      //
      // 2Checkout's export format puts a refund's dollar value in a SEPARATE
      // "Refund Amount" column - a REFUND row's own "Sale Amount" column is
      // always "0.00". Without this override, baseNormalize()'s amount field
      // map (["Sale Amount", "Gross", "Amount"]) reads that 0.00 as the
      // refund's value, so a real, fully-refunded order is reported as a $0
      // refund against the original charge - a false "Refund Amount
      // Mismatch" for the full order amount. Confirmed against a real
      // 2Checkout export sample (corpus/twocheckout/02_refund).
      const processedRows = rows.map((row) => {
        const rawStatus = (row["Order Status"] || "").toUpperCase();
        const mapped = rawStatus === "COMPLETE" ? "completed"
          : rawStatus === "REFUND" ? "refund"
          : rawStatus === "PENDING" ? "pending"
          : rawStatus.toLowerCase();
        const withType = mapped ? { ...row, tco_type: mapped } : row;
        if (mapped === "refund" && row["Refund Amount"]) {
          return { ...withType, "Sale Amount": row["Refund Amount"] };
        }
        return withType;
      });
      return baseNormalize(processedRows, "twocheckout", context, twocheckoutFieldMap);
    }
  },
  razorpay: {
    type: "razorpay",
    label: "Razorpay",
    normalize(rows, context) {
      // Razorpay's raw API/webhook payloads report amounts in paise (smallest
      // unit, an integer with no decimal point). The Razorpay Dashboard's
      // merchant-facing Settlement/Payout CSV export -- what a merchant
      // actually downloads and uploads here -- reports amounts as a plain
      // decimal rupee value instead (e.g. "210.96"), not paise. Applying the
      // paise assumption to that CSV format silently divides every amount by
      // ~100, which makes nearly every genuinely-matching order look like a
      // massive "Amount Mismatch". Detect which format we actually received
      // by checking whether the amount values contain a decimal point.
      const sampleAmount = rows.find((row) => pickFirst(row, ["amount", "Amount"], "").trim() !== "");
      const rawAmount = sampleAmount ? pickFirst(sampleAmount, ["amount", "Amount"], "") : "";
      const isPaiseInteger = /^-?\d+$/.test(rawAmount.trim());
      const processedRows = rows.map(blankRazorpayInternalOrderId);
      return baseNormalize(processedRows, "razorpay", context, razorpayFieldMap, { centsBased: isPaiseInteger });
    }
  },
  klarna: {
    type: "klarna",
    label: "Klarna",
    normalize(rows, context) {
      // Klarna uses separate captured_amount (charges) and refunded_amount (refunds).
      // For refund rows captured_amount=0.00 and refunded_amount=<actual>.
      // Inject a synthetic field so baseNormalize can pick the correct value first.
      const processedRows = rows.map((row) => {
        const klarnaType = (row["type"] || row["event_type"] || "").toLowerCase();
        const refundedAmt = row["refunded_amount"] || row["Refunded Amount"] || "";
        const capturedAmt = row["captured_amount"] || row["Capture Amount"] || "";
        // "RETURN" is Klarna's export term for a refund; also handle "return" from API.
        const isRefund = klarnaType === "refund" || klarnaType === "return";
        const klarna_gross = isRefund ? (refundedAmt || capturedAmt) : (capturedAmt || refundedAmt);
        // Blank internal order_id when merchant_reference1 is present to prevent
        // haystack from extracting the Klarna-internal ID (e.g. "KP_ORD_K504") as an
        // order ref — same class of fix as Razorpay BUG-06.
        const merchantRef = row["merchant_reference1"] || row["Merchant Reference"] || "";
        const cleanedRow = merchantRef ? row : { ...row, order_id: "", Order_ID: "" };
        return { ...cleanedRow, klarna_gross };
      });
      return baseNormalize(processedRows, "klarna", context, klarnaFieldMap);
    }
  },
  afterpay: {
    type: "afterpay",
    label: "Afterpay / Clearpay",
    normalize(rows, context) {
      // Afterpay Settlement CSV has no Type column — determine type from Payment Amount sign.
      // Positive = charge, Negative = refund.
      const processedRows = rows.map((row) => {
        const rawAmt = (row["Payment Amount"] || row["Gross Amount"] || row["Amount"] || "0").replace(/[^0-9.-]/g, "");
        const amt = Number.parseFloat(rawAmt || "0");
        const ap_type = amt < 0 ? "refund" : amt > 0 ? "completed" : "";
        return { ...row, ap_type };
      });
      return baseNormalize(processedRows, "afterpay", context, afterpayFieldMap);
    }
  },
  generic_csv: {
    type: "generic_csv",
    label: "Auto-detect / Generic CSV",
    normalize(rows, context) {
      const detectedGateway = detectGatewayFromRows(rows);
      if (detectedGateway !== "unknown" && detectedGateway !== "generic_csv") {
        return adapters[detectedGateway].normalize(rows, context);
      }
      return baseNormalize(rows, "generic_csv", context);
    }
  },
  unknown: {
    type: "unknown",
    label: "Unknown gateway",
    normalize(rows, context) {
      return baseNormalize(rows, "unknown", context);
    }
  }
};

// ── Gateway CSV schema validation ─────────────────────────────────────────────
// A gateway file whose columns don't match the selected gateway's expected
// format must be rejected before it ever reaches normalization or the
// reconciliation engine. Without this gate, baseNormalize() silently falls
// back to amountCents=0 / externalOrderReference="" for every row, and the
// matching engine then reports every real Shopify order as "Missing
// Payment" — a 100%-issue-rate result that is indistinguishable from a
// genuine total-payment-failure. This check runs on the file's HEADERS
// only (not on how many rows happened to parse), so it is deterministic
// regardless of file size or row count.

export class GatewaySchemaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GatewaySchemaValidationError";
  }
}

const gatewayFieldMaps: Partial<Record<GatewayType, GatewayFieldMap>> = {
  stripe: stripeFieldMap,
  paypal: paypalFieldMap,
  shopify_payments: shopifyPaymentsFieldMap,
  square: squareFieldMap,
  authorize_net: authorizeNetFieldMap,
  braintree: braintreeFieldMap,
  twocheckout: twocheckoutFieldMap,
  razorpay: razorpayFieldMap,
  klarna: klarnaFieldMap,
  afterpay: afterpayFieldMap
};

// Every direct-gateway adapter above depends on these two fields to do
// anything useful: `amount` feeds every matching tier, `orderRef` feeds the
// O(1) direct-match tier. If neither can be mapped to a real header, the
// file cannot be reconciled regardless of how many rows it has.
// adyen/generic_csv/unknown are intentionally excluded: adyen uses a bespoke
// column model (not the shared fieldMap shape) and generic_csv/unknown are
// explicitly best-effort auto-detect modes with no fixed expected schema.
const requiredFieldsByGateway: Partial<Record<GatewayType, Array<{ field: keyof GatewayFieldMap; label: string }>>> = {
  stripe: [{ field: "amount", label: "amount" }, { field: "orderRef", label: "order reference" }],
  paypal: [{ field: "amount", label: "amount" }, { field: "orderRef", label: "order reference" }],
  shopify_payments: [{ field: "amount", label: "amount" }, { field: "orderRef", label: "order reference" }],
  square: [{ field: "amount", label: "amount" }, { field: "orderRef", label: "order reference" }],
  authorize_net: [{ field: "amount", label: "amount" }, { field: "orderRef", label: "order reference" }],
  braintree: [{ field: "amount", label: "amount" }, { field: "orderRef", label: "order reference" }],
  twocheckout: [{ field: "amount", label: "amount" }, { field: "orderRef", label: "order reference" }],
  razorpay: [{ field: "amount", label: "amount" }, { field: "orderRef", label: "order reference" }],
  klarna: [{ field: "amount", label: "amount" }, { field: "orderRef", label: "order reference" }],
  afterpay: [{ field: "amount", label: "amount" }, { field: "orderRef", label: "order reference" }]
};

function headerMatchesAny(headers: string[], candidates: string[]): boolean {
  const normalizedHeaders = new Set(headers.map(normalizeKey));
  return candidates.some((candidate) => normalizedHeaders.has(normalizeKey(candidate)));
}

export type GatewaySchemaValidationResult = { ok: true } | { ok: false; error: string };

export function validateGatewayCsvSchema(input: { gatewayType: GatewayType; csv: string; fieldMap?: GatewayFieldMap }): GatewaySchemaValidationResult {
  // A caller-supplied manual field map is an explicit override of column
  // detection — there is nothing to validate against.
  if (input.fieldMap) return { ok: true };

  const required = requiredFieldsByGateway[input.gatewayType];
  if (!required) return { ok: true };

  const rows = parseCsv(input.csv);
  if (rows.length === 0) return { ok: true }; // handled separately as an empty-file case, not a schema mismatch

  const headers = Object.keys(rows[0]);
  const fieldMap = gatewayFieldMaps[input.gatewayType] || {};
  // Apply the same gateway-specific row preprocessing the real normalizer
  // applies before checking whether a usable orderRef exists - otherwise
  // the haystack check below can pass a file whose reference the real
  // adapter is then going to deliberately strip out (Razorpay's own
  // order_id blanking, see rowPreprocessors above).
  const preprocess = rowPreprocessors[input.gatewayType];
  const rowsForRefCheck = preprocess ? rows.map(preprocess) : rows;
  const missing = required.filter(({ field }) => {
    const candidates = fieldMap[field] || [];
    if (headerMatchesAny(headers, candidates)) return false;
    // orderRef has a second, legitimate path: inferOrderRef()'s haystack-
    // regex fallback, which the real normalizer already relies on for files
    // that embed the reference in free text (e.g. Square's Description
    // column: "Order ORD-1001") instead of a dedicated named column.
    // Rejecting a file here just because it lacks a named column - when the
    // real normalizer would have extracted the reference just fine - is a
    // false-positive rejection of a file that would have reconciled
    // correctly. Run the exact same extraction every row would go through,
    // not a fraction/heuristic: every row must yield a non-empty reference.
    if (field === "orderRef" && rowsForRefCheck.every((row) => Boolean(inferOrderRef(row, candidates)))) return false;
    return true;
  });
  if (missing.length === 0) return { ok: true };

  const gatewayLabel = adapters[input.gatewayType]?.label || input.gatewayType;
  const missingDescription = missing.length === required.length
    ? "an amount and order reference column"
    : `a ${missing[0].label} column`;
  return {
    ok: false,
    error: `We couldn't match your file's columns to ${gatewayLabel}'s expected format. Check that you selected the correct gateway and that your export includes ${missingDescription}.`
  };
}

// Gateways with a fixed expected schema (the same set requiredFieldsByGateway
// covers) get a second, empirical check below: even when validateGatewayCsvSchema's
// header-name check passes, a file from a genuinely different gateway can still slip
// through it, because candidate column names like "amount" and "Order ID" are shared
// across multiple gateways' field maps (they're common financial-CSV vocabulary, not
// gateway-specific signatures) - confirmed live: selecting "stripe" and uploading a
// real Square export passes validateGatewayCsvSchema outright (Square's CSV literally
// has columns named "Amount" and "Order ID", both listed stripeFieldMap candidates),
// then silently normalizes into a transaction with externalTransactionId="" and
// transactionType="unknown" - exactly the misleading-financial-data failure mode this
// gate exists to prevent. generic_csv/unknown/adyen are excluded, same as
// requiredFieldsByGateway - they're explicitly best-effort auto-detect modes with no
// fixed schema to hold rows to.
const gatewaysWithFixedSchema = new Set<GatewayType>(Object.keys(requiredFieldsByGateway) as GatewayType[]);

function assertTransactionsResolvedFields(gatewayType: GatewayType, transactions: GatewayTransaction[]): void {
  if (!gatewaysWithFixedSchema.has(gatewayType) || transactions.length === 0) return;
  const unresolved = transactions.filter((t) => !t.externalTransactionId && t.transactionType === "unknown");
  if (unresolved.length / transactions.length >= 0.9) {
    const gatewayLabel = adapters[gatewayType]?.label || gatewayType;
    throw new GatewaySchemaValidationError(
      `This file's columns matched ${gatewayLabel}'s expected format, but almost none of its rows produced a usable transaction ID or type - it's very likely the wrong gateway was selected. Check that you selected the correct gateway for this export.`
    );
  }
}

export function normalizeGatewayTransactions(input: {
  gatewayType: GatewayType;
  csv: string;
  merchantId: string;
  runId: string;
  sourceName: string;
  fieldMap?: GatewayFieldMap;
}) {
  const requestedType = gatewayAliases[input.gatewayType] || input.gatewayType;
  const validation = validateGatewayCsvSchema({ gatewayType: requestedType, csv: input.csv, fieldMap: input.fieldMap });
  if (!validation.ok) throw new GatewaySchemaValidationError(validation.error);

  const rows = parseCsv(input.csv);
  if (input.fieldMap) {
    const transactions = baseNormalize(rows, requestedType, {
      merchantId: input.merchantId,
      runId: input.runId,
      sourceName: input.sourceName
    }, input.fieldMap);
    assertTransactionsResolvedFields(requestedType, transactions);
    return transactions;
  }
  const transactions = adapters[requestedType]?.normalize(rows, {
    merchantId: input.merchantId,
    runId: input.runId,
    sourceName: input.sourceName
  }) || adapters.generic_csv.normalize(rows, {
    merchantId: input.merchantId,
    runId: input.runId,
    sourceName: input.sourceName
  });
  assertTransactionsResolvedFields(requestedType, transactions);
  return transactions;
}

export function analyzeGatewayCsv(csv: string, requestedGateway: GatewayType = "generic_csv") {
  const rows = parseCsv(csv);
  const headers = rows[0] ? Object.keys(rows[0]) : [];
  const detectedGateway = detectGateway(headers);
  const normalizedHeaders = headers.map(normalizeKey);
  const hasAny = (keys: string[]) => keys.some((key) => normalizedHeaders.includes(normalizeKey(key)));
  const checks = [
    { name: "order reference", ok: hasAny(["Order ID", "Order", "Order Number", "Reference", "Invoice", "Invoice ID"]) },
    { name: "amount", ok: hasAny(["Gross Amount", "Amount", "Gross", "Total", "Value", "Captured Amount"]) },
    { name: "transaction id", ok: hasAny(["Transaction ID", "ID", "Txn ID", "Reference", "Trans ID"]) },
    { name: "currency", ok: hasAny(["Currency", "Currency Code"]) },
    { name: "date", ok: hasAny(["Created", "Date", "Timestamp", "Created At", "Settlement Date", "Transaction Date"]) }
  ];
  const missing = checks.filter((check) => !check.ok).map((check) => check.name);
  return {
    requestedGateway,
    detectedGateway,
    rowCount: rows.length,
    headers,
    missing,
    confidence: missing.length === 0 ? "high" : missing.length <= 2 ? "medium" : "needs_mapping",
    supportsFieldMapping: true
  };
}

export function listSupportedGatewayOptions() {
  return [
    adapters.generic_csv,
    adapters.stripe,
    adapters.paypal,
    adapters.shopify_payments,
    adapters.square,
    adapters.klarna,
    adapters.afterpay,
    adapters.authorize_net,
    adapters.braintree,
    adapters.twocheckout,
    adapters.adyen,
    adapters.razorpay
  ].map((adapter) => ({
    value: adapter.type,
    label: adapter.label
  }));
}
