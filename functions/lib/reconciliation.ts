import { parseCsv } from "./csv";
import { normalizeGatewayTransactions, type GatewayFieldMap } from "./gateway-adapters";
import type { GatewayTransaction, GatewayType, ReconciliationException, ReportPayload, ReviewBreakdown } from "./types";

type ShopifyOrder = {
  id: string;
  customer: string;
  amountCents: number;
  refundAmountCents: number;
  gateway: string;
  status: string;
  date: string;
  currency: string;
  // Per-field parse problems found at ingest (unparseable/out-of-bounds Total
  // or Refund Amount, unparseable Order Date). Present (non-empty) means this
  // row's amountCents/refundAmountCents are placeholder 0s, not real data -
  // reconcileTransactions() excludes it from matching and report totals.
  warnings?: string[];
  // What the customer paid, when it was a different currency from the shop
  // (auto-sync presentment columns). Absent for same-currency orders.
  presentment?: { amountCents: number; refundAmountCents: number; currency: string };
};

function pickFirst(record: Record<string, string>, keys: string[], fallback = "") {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return fallback;
}

const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF","CLP","DJF","GNF","ISK","JPY","KMF","KRW","MGA","PYG",
  "RWF","UGX","VND","VUV","XAF","XOF","XPF","TWD"
]);

// Absurd CSV values (e.g. a stray "-99999999999999.99") must not silently
// corrupt report-wide aggregates. $100M is far above any real single-order
// amount this product's merchants would see.
export const MAX_REASONABLE_AMOUNT_CENTS = 100_000_000_00;

// Returns null (not 0) when raw is non-blank but genuinely unparseable (no
// digits at all, e.g. "not_a_number") or parses to a magnitude beyond
// MAX_REASONABLE_AMOUNT_CENTS - callers must treat null as "this value could
// not be trusted," distinct from a legitimately blank/absent amount (which is
// 0, same as before).
function moneyToCents(raw: string, centsBased = false): number | null {
  const trimmedRaw = (raw || "").trim();
  if (trimmedRaw === "") return 0;
  if (!/\d/.test(trimmedRaw)) return null;
  const normalized = trimmedRaw.replace(/[^0-9.-]+/g, "");
  const value = Number.parseFloat(normalized || "0");
  if (Number.isNaN(value)) return null;
  const cents = centsBased ? Math.round(value) : Math.round(value * 100);
  if (Math.abs(cents) > MAX_REASONABLE_AMOUNT_CENTS) return null;
  return cents;
}

function normalizeDate(value: string) {
  return (value || "").trim().slice(0, 10);
}

function normalizeOrderId(value: string) {
  return (value || "")
    .trim()
    .replace(/^#/, "")
    .replace(/^order[_\-\s]?/i, "")
    .replace(/^ord[_\-\s]?/i, "")
    .toUpperCase()
    .replace(/\s+/g, "");
}

function parseDate(value: string) {
  if (!value) return null;
  const date = new Date(`${normalizeDate(value)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dateToMs(value: string): number | null {
  if (!value) return null;
  const d = new Date(`${normalizeDate(value)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

const MS_PER_DAY = 86_400_000;

function daysBetween(a: string, b: string) {
  const left = parseDate(a);
  const right = parseDate(b);
  if (!left || !right) return null;
  return Math.round(Math.abs(left.getTime() - right.getTime()) / MS_PER_DAY);
}

function bucketKey(gateway: string, date: string, amountCents: number, currency = "USD") {
  return `${gateway}|${normalizeDate(date) || "no_date"}|${amountCents}|${currency.toUpperCase()}`;
}

// A real gateway transaction ID is unique per transaction by construction
// (Stripe charge IDs, PayPal txn IDs, etc. are never reused for a different
// transaction). A CSV export containing the exact same ID twice - with the
// same amount, type, and currency - is a duplicated ROW (export pagination
// overlap, a retried export, a merchant uploading overlapping date-range
// files), not two real charges. Without this, both rows independently enter
// the matching pipeline and get summed against one Shopify order, producing
// a false "Duplicate Charge" exception for a merchant who was only ever
// charged once. Deliberately conservative: only collapses an EXACT repeat
// of the first-seen row for that ID. A later row sharing the same ID but
// disagreeing on amount/type/currency is left alone rather than silently
// dropped - that is a genuine data anomaly worth surfacing, not something
// to guess about.
function dedupeGatewayTransactions(txns: GatewayTransaction[]): GatewayTransaction[] {
  const firstSeen = new Map<string, GatewayTransaction>();
  const result: GatewayTransaction[] = [];
  for (const txn of txns) {
    if (!txn.externalTransactionId) {
      result.push(txn);
      continue;
    }
    const key = `${txn.gatewayType}|${txn.externalTransactionId}`;
    const prior = firstSeen.get(key);
    if (!prior) {
      firstSeen.set(key, txn);
      result.push(txn);
      continue;
    }
    const isExactDuplicateRow =
      prior.amountCents === txn.amountCents &&
      prior.transactionType === txn.transactionType &&
      (prior.currency || "") === (txn.currency || "");
    if (!isExactDuplicateRow) result.push(txn);
  }
  return result;
}

// ── Index structures that replace the three O(N²) scan paths ─────────────────

type IndexedTxn = GatewayTransaction & { _dateMs?: number; _insertionIdx?: number };

type TxnIndexes = {
  // Path A: direct order-ref lookup. Key = "gatewayType|orderId|type"
  byRef: Map<string, IndexedTxn[]>;
  // Path B: fuzzy charge lookup. Key = "gatewayType|amountCents|currency"
  //   Value array is sorted ascending by settlement/occurred date (ms).
  fuzzyCharge: Map<string, IndexedTxn[]>;
  // Path C: fuzzy refund lookup. Key = "gatewayType|amountCents"
  //   Value array is sorted ascending by settlement/occurred date (ms).
  fuzzyRefund: Map<string, IndexedTxn[]>;
};

function buildTxnIndexes(txns: GatewayTransaction[]): TxnIndexes {
  const byRef = new Map<string, IndexedTxn[]>();
  const fuzzyCharge = new Map<string, IndexedTxn[]>();
  const fuzzyRefund = new Map<string, IndexedTxn[]>();

  let insertionIdx = 0;
  for (const txn of txns as IndexedTxn[]) {
    const type = txn.transactionType;
    if (type !== "charge" && type !== "refund") continue;

    // Path A index — only useful when externalOrderReference is populated
    if (txn.externalOrderReference) {
      const key = `${txn.gatewayType}|${txn.externalOrderReference}|${type}|${(txn.currency ?? "").toLowerCase()}`;
      const arr = byRef.get(key) ?? [];
      arr.push(txn);
      byRef.set(key, arr);
    }

    // Precompute date in ms once (amortised over all lookups). The charge date,
    // not the payout date: orders are compared to when the customer paid, and
    // a payout can land days later than the fuzzy window allows.
    txn._dateMs = dateToMs(txn.occurredAt || txn.settlementAt || "") ?? 0;
    txn._insertionIdx = insertionIdx++;

    if (type === "charge") {
      const key = `${txn.gatewayType}|${txn.amountCents}|${txn.currency}`;
      const arr = fuzzyCharge.get(key) ?? [];
      arr.push(txn);
      fuzzyCharge.set(key, arr);
    } else {
      const key = `${txn.gatewayType}|${txn.amountCents}|${txn.currency}`;
      const arr = fuzzyRefund.get(key) ?? [];
      arr.push(txn);
      fuzzyRefund.set(key, arr);
    }
  }

  // fuzzyCharge: keep in input insertion order so Tier 3 visits txns in the same
  // sequence as the original engine iterates chargeBuckets.values(). This ensures
  // that when two orders compete for the same (gateway, amount, currency) txn via
  // the fuzzy path, both engines make the identical greedy choice.
  // fuzzyRefund: sort by date so early-termination works over the wide [−7d, +180d] window.
  for (const arr of fuzzyRefund.values()) arr.sort((a, b) => (a._dateMs ?? 0) - (b._dateMs ?? 0));

  return { byRef, fuzzyCharge, fuzzyRefund };
}

// Binary search: first index where _dateMs >= loMs
function bsearchLo(arr: IndexedTxn[], loMs: number): number {
  let lo = 0, hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((arr[mid]._dateMs ?? 0) < loMs) lo = mid + 1; else hi = mid;
  }
  return lo;
}

// splice returns the removed element but shifts the array — capture before splice
function spliceAndReturn(arr: IndexedTxn[], i: number): IndexedTxn {
  return arr.splice(i, 1)[0];
}

// fuzzyCharge is kept in input insertion order (not date-sorted), so we cannot
// use bsearchLo here — a full linear scan with an explicit date-window check is
// required. fuzzyRefund IS date-sorted; its callers pass the same function but
// the linear scan is still correct (just slightly less cache-friendly than a
// binary search start — acceptable given refund array sizes in practice).
function findAndConsumeInWindow(
  arr: IndexedTxn[],
  loMs: number,
  hiMs: number,
  consumed: Set<string>,
  forOrderId?: string,
  processedOrderIds?: Set<string>
): IndexedTxn | null {
  for (let i = 0; i < arr.length; i++) {
    const t = arr[i];
    const dateMs = t._dateMs ?? 0;
    if (dateMs < loMs || dateMs > hiMs) continue;
    if (consumed.has(t.id)) continue;
    // Skip a ref-linked txn only if its owner order has not yet been processed.
    // If the owner was already processed (and matched a different txn), the
    // ref-linked txn is orphaned and available for fuzzy matching.
    if (
      forOrderId !== undefined &&
      t.externalOrderReference &&
      t.externalOrderReference !== forOrderId &&
      !processedOrderIds?.has(t.externalOrderReference)
    ) continue;
    return spliceAndReturn(arr, i);
  }
  return null;
}

// Settlement lag varies by gateway: domestic card networks 1-3 days, PayPal/Shopify 2-5,
// Adyen/Square 3-7, international gateways (Razorpay, 2Checkout) up to 14 days.
const gatewayFuzzyDays: Record<string, number> = {
  stripe: 3,
  shopify_payments: 5,
  paypal: 5,
  square: 7,
  adyen: 7,
  authorize_net: 5,
  braintree: 5,
  klarna: 7,
  afterpay: 7,
  razorpay: 14,
  twocheckout: 14,
};
function fuzzyWindowDays(gateway: string) {
  return gatewayFuzzyDays[gateway] ?? 7;
}

function formatPeriod(dates: string[]) {
  const parsed = dates.map(parseDate).filter((item): item is Date => Boolean(item)).sort((a, b) => a.getTime() - b.getTime());
  if (parsed.length === 0) return "Last 30 Days";
  const earliest = parsed[0];
  const latest = parsed[parsed.length - 1];
  const diffDays = Math.round((latest.getTime() - earliest.getTime()) / 86400000);
  const fmt = (date: Date) =>
    date.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC"
    });
  if (diffDays <= 1) return fmt(earliest);
  if (diffDays <= 7) return `Last 7 Days (${fmt(earliest)} - ${fmt(latest)})`;
  if (diffDays <= 15) return `Last 15 Days (${fmt(earliest)} - ${fmt(latest)})`;
  if (diffDays <= 31) return `Last 30 Days (${fmt(earliest)} - ${fmt(latest)})`;
  return `${fmt(earliest)} - ${fmt(latest)}`;
}

function summarizeReviewBreakdown(exceptions: ReconciliationException[]): ReviewBreakdown[] {
  const counts = new Map<string, number>();
  for (const item of exceptions) {
    if (item.category !== "Review Required") continue;
    const reason = item.reviewReason || "Manual Review Needed";
    counts.set(reason, (counts.get(reason) || 0) + 1);
  }
  return Array.from(counts.entries()).map(([reason, count]) => ({ reason, count }));
}

// BUG FIX (pre-submission audit, Track A - HIGH severity, the dominant real-
// world finding of this whole audit): a real Shopify "Orders → Export"
// produces ONE ROW PER LINE ITEM, with order-level fields (Total, Payment
// Gateway, Financial Status, Order Date, Currency) REPEATED identically on
// every row for that order - this is documented, standard Shopify export
// behavior, not an edge case. Before this fix, parseShopifyOrders() (below)
// returned one ShopifyOrder per ROW with no aggregation at all, so a 3-line-
// item order became 3 separate $150 "orders." The first line item's row
// correctly matched the gateway's one $150 charge; the second and third
// rows then found that charge already consumed and were each independently
// flagged "Missing Payment" - a false discrepancy multiplying with every
// extra line item on every order, on top of tripling (or more) the report's
// own totalAuditedCents figure. Live-reproduced with a 3-line-item order:
// healthScore and totalAuditedCents were both wrong, and 2 of 3 "orders"
// showed a phantom missing-payment exception for an order that was, in
// reality, fully and correctly paid.
//
// Fix: collapse rows sharing the same order ID into one ShopifyOrder,
// ONLY when every row in the group genuinely agrees on every order-level
// field (amount/gateway/status/date/currency/refund amount) - exactly what
// a real multi-line-item export's repeated fields look like. When rows
// sharing an order ID DISAGREE on those fields, this is NOT collapsed or
// guessed at (that could silently hide two genuinely different orders that
// happen to share a duplicate order number - a real, if rarer, scenario of
// its own) - each such row is instead flagged with a warning, which routes
// it through the same "Invalid Order Data" exception this file already
// uses for other rows that need human review rather than a guess.
function aggregateShopifyOrders(rawOrders: ShopifyOrder[]): ShopifyOrder[] {
  const byId = new Map<string, ShopifyOrder[]>();
  for (const order of rawOrders) {
    const group = byId.get(order.id);
    if (group) group.push(order);
    else byId.set(order.id, [order]);
  }
  const result: ShopifyOrder[] = [];
  for (const group of byId.values()) {
    if (group.length === 1) {
      result.push(group[0]);
      continue;
    }
    const first = group[0];
    const allAgree = group.every((o) =>
      o.amountCents === first.amountCents &&
      o.gateway === first.gateway &&
      o.status === first.status &&
      o.date === first.date &&
      o.currency === first.currency &&
      o.refundAmountCents === first.refundAmountCents
    );
    if (allAgree) {
      // Real multi-line-item export shape: collapse to the one order these
      // rows all describe. warnings are unioned (rare: only relevant if a
      // parse warning somehow differed row-to-row despite the fields above
      // matching, which shouldn't happen in practice but is handled safely).
      const warnings = group.flatMap((o) => o.warnings ?? []);
      result.push(warnings.length ? { ...first, warnings } : first);
    } else {
      const conflictWarning = `Order ID "${first.id}" appears ${group.length} times in this file with different Total/gateway/status/date/currency values on at least one row - this looks like either a duplicate order number shared by two different orders, or corrupted export data, not a normal multi-line-item order (which repeats identical order-level values on every row). Each occurrence is flagged for manual review rather than guessed at.`;
      for (const o of group) {
        result.push({ ...o, warnings: [...(o.warnings ?? []), conflictWarning] });
      }
    }
  }
  return result;
}

function parseShopifyOrders(csv: string): ShopifyOrder[] {
  const rawOrders = parseCsv(csv).map((row) => {
    // Prefer an exact "payment gateway" / "gateway" column over any "payment*" column
    // to avoid picking "Payment Method" (card brand) before "Payment Gateway" (processor).
    let gateway = "";
    let fallbackGateway = "";
    let exactMatchFound = false;
    for (const key of Object.keys(row)) {
      const lowered = key.toLowerCase().trim();
      if (lowered === "payment gateway" || lowered === "gateway") {
        gateway = row[key];
        exactMatchFound = true;
        break;
      }
      if (!fallbackGateway && (lowered.includes("payment") || lowered.includes("gateway"))) {
        fallbackGateway = row[key];
      }
    }
    if (!exactMatchFound) gateway = fallbackGateway;
    const currency = pickFirst(row, ["Currency", "Presentment Currency"], "USD").toUpperCase();
    const centsBased = ZERO_DECIMAL_CURRENCIES.has(currency);

    const totalRaw = pickFirst(row, ["Total", "Amount", "Subtotal"], "0");
    const refundRaw = pickFirst(row, ["Refund Amount", "Refunded Amount"], "0");
    const dateRaw = pickFirst(row, ["Order Date", "Created at", "Created", "Date"], "");
    const amountCents = moneyToCents(totalRaw, centsBased);
    const refundAmountCents = moneyToCents(refundRaw, centsBased);
    const dateUnparseable = dateRaw.trim() !== "" && parseDate(dateRaw) === null;
    const presentmentCurrency = pickFirst(row, ["Presentment Currency"], "").toUpperCase();
    const presentmentTotalRaw = pickFirst(row, ["Presentment Total"], "");
    const presentmentCentsBased = ZERO_DECIMAL_CURRENCIES.has(presentmentCurrency);
    const presentmentAmountCents = presentmentCurrency && presentmentTotalRaw ? moneyToCents(presentmentTotalRaw, presentmentCentsBased) : null;
    const presentmentRefundCents = presentmentAmountCents === null ? null : moneyToCents(pickFirst(row, ["Presentment Refund Amount"], "0"), presentmentCentsBased);

    const warnings: string[] = [];
    if (amountCents === null) warnings.push(`Total value "${totalRaw}" could not be parsed as a valid amount within the supported range.`);
    if (refundAmountCents === null) warnings.push(`Refund Amount value "${refundRaw}" could not be parsed as a valid amount within the supported range.`);
    if (dateUnparseable) warnings.push(`Order Date value "${dateRaw}" is not a valid date.`);

    return {
      id: normalizeOrderId(pickFirst(row, ["Order ID", "Name", "Order"], "unknown")),
      // Real Shopify order exports use 'Billing Name' / 'Shipping Name', not
      // 'Customer Name' or 'Customer' — those aren't actual Shopify export
      // columns, so every genuine merchant CSV was falling through to
      // 'Unknown' even when a real name (and email) was present in the file.
      customer: pickFirst(row, ["Customer Name", "Customer", "Billing Name", "Shipping Name", "Email"], "Unknown"),
      // amountCents/refundAmountCents fall back to 0 when unparseable/out-of-
      // bounds - a placeholder, not real data. warnings.length above is what
      // actually excludes this row from matching and report totals.
      amountCents: amountCents ?? 0,
      refundAmountCents: refundAmountCents ?? 0,
      gateway: normalizeShopifyGateway(gateway || "unknown"),
      status: pickFirst(row, ["Financial Status", "Status"], "").toLowerCase().trim(),
      date: dateRaw,
      currency,
      warnings: warnings.length ? warnings : undefined,
      ...(presentmentAmountCents !== null && presentmentRefundCents !== null && presentmentCurrency !== currency
        ? { presentment: { amountCents: presentmentAmountCents, refundAmountCents: presentmentRefundCents, currency: presentmentCurrency } }
        : {})
    };
  });
  return aggregateShopifyOrders(rawOrders);
}

// Maps every known Shopify gateway label variant → canonical gateway type
const shopifyGatewayAliases: Record<string, string> = {
  "shopify_payments": "shopify_payments",
  "shopify payments": "shopify_payments",
  "shopify payment": "shopify_payments",
  "paypal": "paypal",
  "paypal express": "paypal",
  "paypal_express": "paypal",
  "paypal_express_checkout": "paypal",
  "paypal express checkout": "paypal",
  "paypal smart buttons": "paypal",
  "stripe": "stripe",
  "square": "square",
  "adyen": "adyen",
  "authorize_net": "authorize_net",
  "authorize.net": "authorize_net",
  "authorizenet": "authorize_net",
  "braintree": "braintree",
  "twocheckout": "twocheckout",
  "2checkout": "twocheckout",
  "2co": "twocheckout",
  "razorpay": "razorpay",
  "klarna": "klarna",
  "afterpay": "afterpay",
  "clearpay": "afterpay",
  "sezzle": "afterpay",
};

function normalizeShopifyGateway(raw: string): string {
  return shopifyGatewayAliases[raw.toLowerCase().trim()] || raw.toLowerCase().trim();
}

const directGateways = new Set([
  "stripe",
  "paypal",
  "shopify_payments",
  "square",
  "adyen",
  "authorize_net",
  "braintree",
  "twocheckout",
  "razorpay",
  "klarna",
  "afterpay"
]);
const manualGateways = new Set(["gift_card", "gift card", "giftcard", "manual", "cash", "custom", "exchange", "store_credit", "store credit"]);

function gatewayCanBeVerified(orderGateway: string, transactionGatewaySet: Set<string>) {
  if (manualGateways.has(orderGateway)) return false;
  if (transactionGatewaySet.has(orderGateway)) return true;
  return false;
}

// The order ids an audit of this Shopify CSV covers, normalized exactly as the
// exception rows store them (one per order after line items are collapsed).
// Used to count unique orders per month for plan limits.
export function shopifyOrderIds(shopifyCsv: string): string[] {
  return parseShopifyOrders(shopifyCsv).map((order) => order.id);
}

export function reconcileTransactions(input: {
  merchantName: string;
  shopifyCsv: string;
  gatewayTransactions: GatewayTransaction[];
}) {
  const orders = parseShopifyOrders(input.shopifyCsv);
  const gatewayTransactions = dedupeGatewayTransactions(input.gatewayTransactions);
  const transactionGatewaySet = new Set(gatewayTransactions.map((item) => item.gatewayType));

  // O(T log T) one-time build — replaces the three O(N²) scan paths below
  const idx = buildTxnIndexes(gatewayTransactions);

  // Still needed for Tier 2 exact-bucket and ghost detection
  const chargeBuckets = new Map<string, GatewayTransaction[]>();
  const refundBuckets = new Map<string, GatewayTransaction[]>();
  const consumedTransactionIds = new Set<string>();

  for (const txn of gatewayTransactions) {
    const normalizedGateway = txn.gatewayType;
    const date = txn.occurredAt || txn.settlementAt || "";
    const key = bucketKey(normalizedGateway, date, txn.amountCents, txn.currency);
    // Only charge and refund rows belong in matching buckets; payouts, fees,
    // disputes, and adjustments have no corresponding Shopify order and would
    // otherwise be flagged as ghost transactions (BUG-2).
    if (txn.transactionType === "refund") {
      const bucket = refundBuckets.get(key) || [];
      bucket.push(txn);
      refundBuckets.set(key, bucket);
    } else if (txn.transactionType === "charge") {
      const bucket = chargeBuckets.get(key) || [];
      bucket.push(txn);
      chargeBuckets.set(key, bucket);
    }
  }

  const exceptions: ReconciliationException[] = [];
  function push(item: Omit<ReconciliationException, "id" | "runId">) {
    exceptions.push({ id: "", runId: "", ...item });
  }

  // Track which order IDs have been fully processed. Used by findAndConsumeInWindow
  // to determine whether a ref-linked txn is still reserved for its owner order
  // (not yet processed) or orphaned (owner already matched a different txn).
  const processedOrderIds = new Set<string>();

  for (const shopOrder of orders) {
    let order = shopOrder;
    const base = {
      orderId: order.id,
      customer: order.customer,
      gateway: order.gateway,
      orderDate: order.date
    };

    // Do this before gatewayCanBeVerified: a row with unparseable/out-of-bounds
    // money or date values isn't trustworthy enough to reconcile or verify
    // against gateway data at all, so it's flagged and excluded up front.
    if (order.warnings && order.warnings.length > 0) {
      push({
        category: "Review Required",
        issueType: "Invalid Order Data",
        shopifyAmountCents: order.amountCents,
        paymentAmountCents: 0,
        varianceCents: 0,
        riskLevel: "Medium",
        status: "Manual Review",
        notes: `This row's Shopify export data could not be fully parsed and was excluded from report totals: ${order.warnings.join(" ")}`,
        warnings: order.warnings,
        reviewReason: "Invalid Order Data",
        confidenceScore: "Needs Review",
        ...base
      });
      continue;
    }

    if (!gatewayCanBeVerified(order.gateway, transactionGatewaySet)) {
      push({
        category: "Review Required",
        issueType: "Missing Gateway Export",
        shopifyAmountCents: order.amountCents,
        paymentAmountCents: 0,
        varianceCents: 0,
        riskLevel: "Low",
        status: "Manual Review",
        notes: `No matching gateway transaction source was supplied for ${order.gateway}.`,
        reviewReason: order.status === "refunded" || order.status === "partially_refunded"
          ? "Refund Not Verifiable"
          : "Missing Gateway Export (PayPal/Gift Card)",
        confidenceScore: "Needs Review",
        ...base
      });
      continue;
    }

    const orderGateway = order.gateway;
    let confidenceScore: ReconciliationException["confidenceScore"] = "High";
    processedOrderIds.add(order.id);
    let charges: GatewayTransaction[] = [];
    let refunds: GatewayTransaction[] = [];

    // Match in the shop currency first, exactly as before. Only when that finds
    // nothing and the customer paid in another (presentment) currency, retry in
    // that currency: anything found then was charged in a currency that differs
    // from the shop's and equals the customer's, so it is compared with the
    // presentment amounts for the rest of this order.
    const views = order.presentment ? [order, { ...order, ...order.presentment }] : [order];
    for (const view of views) {
      order = view;
      confidenceScore = "High";

      // ── Tier 1: O(1) direct order-ref lookup (was O(T) filter) ──────────────
      const orderCurrency = (order.currency ?? "").toLowerCase();
      const chargeRefKey = `${orderGateway}|${order.id}|charge|${orderCurrency}`;
      const refundRefKey = `${orderGateway}|${order.id}|refund|${orderCurrency}`;
      charges = (idx.byRef.get(chargeRefKey) ?? []).filter((txn) => !consumedTransactionIds.has(txn.id));
      refunds  = (idx.byRef.get(refundRefKey) ?? []).filter((txn) => !consumedTransactionIds.has(txn.id));
      for (const txn of [...charges, ...refunds]) {
        consumedTransactionIds.add(txn.id);
      }

      // ── Tier 2: O(1) exact bucket lookup (unchanged) ──────────────────────
      if (charges.length === 0) {
        const exactBucket = chargeBuckets.get(bucketKey(orderGateway, order.date, order.amountCents, order.currency));
        if (exactBucket) {
          // Skip transactions already consumed by a prior Tier 1 match
          const pos = exactBucket.findIndex((txn) => !consumedTransactionIds.has(txn.id));
          if (pos >= 0) {
            const txn = exactBucket.splice(pos, 1)[0];
            charges = [txn];
            consumedTransactionIds.add(txn.id);
          }
        }
      }

      // ── Tier 3: O(log k) fuzzy lookup (was O(T) scan over all buckets) ─────
      if (charges.length === 0) {
        const fuzzyDays = fuzzyWindowDays(orderGateway);
        const orderDateMs = dateToMs(order.date) ?? 0;
        const loMs = orderDateMs - fuzzyDays * MS_PER_DAY;
        const hiMs = orderDateMs + fuzzyDays * MS_PER_DAY;
        const fuzzyKey = `${orderGateway}|${order.amountCents}|${order.currency}`;
        const candidates = idx.fuzzyCharge.get(fuzzyKey);
        if (candidates) {
          const found = findAndConsumeInWindow(candidates, loMs, hiMs, consumedTransactionIds, order.id, processedOrderIds);
          if (found) {
            charges = [found];
            consumedTransactionIds.add(found.id);
            confidenceScore = "Medium";
          }
        }
      }

      // ── Refund: O(log k) fuzzy refund lookup (was O(R) nested scan) ─────────
      if ((order.status === "refunded" || order.status === "partially_refunded") && refunds.length === 0) {
        const targetRefundCents = order.refundAmountCents || order.amountCents;
        const orderDateMs = dateToMs(order.date) ?? 0;
        // Refunds arrive after the order; scan up to 180 days forward (and a small
        // window backward to catch pre-dated credits)
        const loMs = orderDateMs - 7 * MS_PER_DAY;
        const hiMs = orderDateMs + 180 * MS_PER_DAY;
        const refundKey = `${orderGateway}|${targetRefundCents}|${order.currency}`;
        const rCandidates = idx.fuzzyRefund.get(refundKey);
        if (rCandidates) {
          const found = findAndConsumeInWindow(rCandidates, loMs, hiMs, consumedTransactionIds);
          if (found) {
            refunds = [found];
            consumedTransactionIds.add(found.id);
          }
        }
      }
      if (charges.length > 0 || refunds.length > 0) break;
    }
    if (charges.length === 0 && refunds.length === 0) order = shopOrder;

    const totalCharge = charges.reduce((sum, item) => sum + item.amountCents, 0);
    const totalRefund = refunds.reduce((sum, item) => sum + item.amountCents, 0);

    // The gateway says this payment is disputed but the synced data has no
    // dispute amount or outcome (Stripe API charges only carry `disputed`).
    if (charges.some((txn) => txn.status === "disputed")) {
      push({
        category: "Review Required",
        issueType: "Dispute Reported by Gateway",
        shopifyAmountCents: order.amountCents,
        paymentAmountCents: totalCharge,
        varianceCents: 0,
        riskLevel: "Medium",
        status: "Manual Review",
        notes: `${order.gateway} reports this payment as disputed. The dispute amount and outcome are not in the synced data - check the dispute in your ${order.gateway} dashboard.`,
        reviewReason: "Dispute Reported by Gateway",
        confidenceScore: "Needs Review",
        ...base
      });
      continue;
    }

    // Tier 1 (byRef, above) consumes any refund row matching this order's ref
    // regardless of the order's Shopify status - it doesn't know yet whether
    // the status branch below will even look at refunds. When the status is
    // NOT refunded/partially_refunded (e.g. still "paid"), that consumed
    // refund is never read anywhere below, and - because it's already
    // consumed - it's also excluded from the ghost-transaction sweep at the
    // end of this function. It used to just vanish: a real refund the
    // gateway confirms but Shopify's order record never reflects, invisible
    // everywhere. Flag it explicitly instead, independent of whatever the
    // order's own charge-side classification below turns out to be.
    if (order.status !== "refunded" && order.status !== "partially_refunded" && refunds.length > 0) {
      for (const refundTxn of refunds) {
        push({
          category: "Issue",
          issueType: "Unmatched Gateway Refund (No Shopify Refund)",
          shopifyAmountCents: 0,
          paymentAmountCents: refundTxn.amountCents,
          varianceCents: refundTxn.amountCents,
          riskLevel: "Medium",
          status: "Needs Attention",
          notes: `Gateway issued a refund of ${(refundTxn.amountCents / 100).toFixed(2)} for this order but Shopify's order status ("${order.status || "unknown"}") does not reflect any refund (Ref: ${refundTxn.externalTransactionId || "unknown"}).`,
          confidenceScore: "High",
          ...base
        });
      }
    }

    if (order.status === "refunded" || order.status === "partially_refunded") {
      if (refunds.length === 0) {
        push({
          category: "Review Required",
          issueType: "Refund Verification Pending",
          shopifyAmountCents: order.refundAmountCents || order.amountCents,
          paymentAmountCents: 0,
          varianceCents: 0,
          riskLevel: "Low",
          status: "Manual Review",
          notes: "Refund confirmation needs a matching refund or payout transaction.",
          reviewReason: "Refund Not Verifiable",
          confidenceScore: "Needs Review",
          ...base
        });
        continue;
      }

      // The refund AMOUNT itself must be checked for both partially_refunded and
      // fully refunded orders - not just partial ones. This used to only run
      // inside the partially_refunded branch, so a fully-refunded order's
      // refund amount was never compared against what the gateway actually
      // refunded (only the original charge was checked below) - a real refund
      // discrepancy on a full refund silently passed as Clean.
      const expectedRefundCents = order.status === "partially_refunded"
        ? order.refundAmountCents
        : (order.refundAmountCents || order.amountCents);
      const refundVariance = Math.abs(totalRefund - expectedRefundCents);
      if (refundVariance > 2) {
        push({
          category: "Issue",
          issueType: order.status === "partially_refunded" ? "Partial Refund Mismatch" : "Refund Amount Mismatch",
          shopifyAmountCents: expectedRefundCents,
          paymentAmountCents: totalRefund,
          varianceCents: refundVariance,
          riskLevel: "Medium",
          status: "Needs Attention",
          notes: `Refund amount does not match between Shopify and ${order.gateway}.`,
          confidenceScore,
          ...base
        });
        continue;
      }

      // BUG-7: check whether the original charge matches Shopify even if fully refunded
      const chargeVariance = charges.length > 0 ? Math.abs(totalCharge - order.amountCents) : 0;
      if (chargeVariance > 2) {
        push({
          category: "Issue",
          issueType: "Refund Mismatch",
          shopifyAmountCents: order.amountCents,
          paymentAmountCents: totalCharge,
          varianceCents: chargeVariance,
          riskLevel: "High",
          status: "Needs Attention",
          notes: `Refund confirmed but original charge (${(totalCharge / 100).toFixed(2)}) does not match Shopify order total. The overcharge was refunded but remains a billing discrepancy.`,
          confidenceScore,
          ...base
        });
      } else {
        push({
          category: "Clean",
          issueType: order.status === "partially_refunded" ? "Partial Refund" : "Full Refund",
          shopifyAmountCents: order.amountCents,
          paymentAmountCents: totalCharge,
          varianceCents: 0,
          riskLevel: "Low",
          status: "Reconciled",
          notes: "Refund confirmed in gateway transactions.",
          confidenceScore,
          ...base
        });
      }
      continue;
    }

    const expectsCharge = order.status === "paid" || order.status === "partially_paid" || order.status === "authorized";
    if (expectsCharge && charges.length === 0) {
      push({
        category: "Issue",
        issueType: "Missing Payment",
        shopifyAmountCents: order.amountCents,
        paymentAmountCents: 0,
        varianceCents: order.amountCents,
        riskLevel: "High",
        status: "Needs Attention",
        notes: `Order marked ${order.status} in Shopify but no charge was found for ${order.gateway}.`,
        confidenceScore: "High",
        ...base
      });
      continue;
    }

    // Voided, cancelled, pending or unknown-status orders with no charge found: flag for review
    if (!expectsCharge && order.status !== "refunded" && order.status !== "partially_refunded" && charges.length === 0) {
      push({
        category: "Review Required",
        issueType: "Missing Gateway Export",
        shopifyAmountCents: order.amountCents,
        paymentAmountCents: 0,
        varianceCents: 0,
        riskLevel: "Low",
        status: "Manual Review",
        notes: `Order has status "${order.status || "unknown"}" with no matching gateway charge. No action required unless the status is unexpected.`,
        reviewReason: "Unverifiable Order Status",
        confidenceScore: "Needs Review",
        ...base
      });
      continue;
    }

    if (charges.length > 1) {
      const multiVariance = Math.abs(totalCharge - order.amountCents);
      if (multiVariance > 2) {
        // True duplicate: multiple charges whose sum does not equal the order total
        push({
          category: "Issue",
          issueType: "Duplicate Charge",
          shopifyAmountCents: order.amountCents,
          paymentAmountCents: totalCharge,
          varianceCents: multiVariance,
          riskLevel: "Critical",
          status: "Needs Attention",
          notes: `${charges.length} charges found for the same order in ${order.gateway} and the total does not match.`,
          confidenceScore: "High",
          ...base
        });
        continue;
      }
      // Split payment: multiple charges whose sum equals the order total (BUG-NEW3)
      push({
        category: "Clean",
        issueType: "Split Payment",
        shopifyAmountCents: order.amountCents,
        paymentAmountCents: totalCharge,
        varianceCents: 0,
        riskLevel: "Low",
        status: "Reconciled",
        notes: `${charges.length} charges reconciled as a split payment; total matches Shopify order.`,
        confidenceScore,
        ...base
      });
      continue;
    }

    if (charges.length === 1) {
      const variance = Math.abs(totalCharge - order.amountCents);
      if (variance > 2) {
        push({
          category: "Issue",
          issueType: "Amount Mismatch",
          shopifyAmountCents: order.amountCents,
          paymentAmountCents: totalCharge,
          varianceCents: variance,
          riskLevel: "High",
          status: "Needs Attention",
          notes: `Shopify total does not match ${order.gateway} charge amount.`,
          confidenceScore,
          ...base
        });
      } else {
        push({
          category: "Clean",
          issueType: "No Issue",
          shopifyAmountCents: order.amountCents,
          paymentAmountCents: totalCharge,
          varianceCents: 0,
          riskLevel: "Low",
          status: "Reconciled",
          notes: confidenceScore === "Medium" ? "Reconciled using a one-day date tolerance." : "Reconciled successfully.",
          confidenceScore,
          ...base
        });
      }
    }
  }

  const seenGhosts = new Set<string>();
  for (const [bucketType, buckets] of [["charge", chargeBuckets], ["refund", refundBuckets]] as const) {
    for (const bucket of buckets.values()) {
      for (const txn of bucket) {
        if (consumedTransactionIds.has(txn.id)) continue;
        if (!directGateways.has(txn.gatewayType) && txn.gatewayType !== "generic_csv") continue;
        const key = txn.externalTransactionId || `${txn.gatewayType}|${txn.settlementAt || txn.occurredAt}|${txn.amountCents}`;
        if (seenGhosts.has(key)) continue;
        seenGhosts.add(key);
        const isRefund = bucketType === "refund";
        push({
          category: "Issue",
          issueType: isRefund ? "Unmatched Gateway Refund (No Shopify Refund)" : "Potential Ghost Transaction (No Shopify Order)",
          orderId: txn.externalOrderReference || "N/A",
          customer: "Unknown",
          gateway: txn.gatewayType,
          orderDate: txn.settlementAt || txn.occurredAt || "",
          shopifyAmountCents: 0,
          paymentAmountCents: txn.amountCents,
          varianceCents: txn.amountCents,
          riskLevel: isRefund ? "Medium" : "High",
          status: "Needs Attention",
          notes: isRefund
            ? `Gateway issued a refund of ${(txn.amountCents / 100).toFixed(2)} with no matching Shopify refund (Ref: ${txn.externalTransactionId || "unknown"}).`
            : `Gateway payment has no matching Shopify order in the supplied data (Ref: ${txn.externalTransactionId || "unknown"}).`,
          confidenceScore: "High"
        });
      }
    }
  }

  // Chargebacks and disputes: net the signed dispute amounts per order
  // (negative = funds taken back, positive = reinstated). Anything still lost
  // is an Issue and replaces that order's Clean result; a dispute that was
  // fully reversed leaves the order as it was. Disputes that can't be tied to
  // an order in this audit go to review.
  const ordersByKey = new Map(orders.map((order) => [`${order.gateway}|${order.id}`, order]));
  const disputesByOrder = new Map<string, GatewayTransaction[]>();
  const unlinkedDisputes: GatewayTransaction[] = [];
  for (const txn of gatewayTransactions) {
    if (txn.transactionType !== "dispute") continue;
    const key = `${txn.gatewayType}|${normalizeOrderId(txn.externalOrderReference || "")}`;
    if (!txn.externalOrderReference || !ordersByKey.has(key)) {
      unlinkedDisputes.push(txn);
      continue;
    }
    disputesByOrder.set(key, [...(disputesByOrder.get(key) ?? []), txn]);
  }
  for (const [key, disputes] of disputesByOrder) {
    const order = ordersByKey.get(key)!;
    const lostCents = -disputes.reduce((sum, txn) => sum + txn.amountCents, 0);
    if (lostCents <= 0) continue;
    for (let i = exceptions.length - 1; i >= 0; i -= 1) {
      const e = exceptions[i];
      if (e.category === "Clean" && e.orderId === order.id && e.gateway === order.gateway) exceptions.splice(i, 1);
    }
    push({
      category: "Issue",
      issueType: "Chargeback / Dispute",
      orderId: order.id,
      customer: order.customer,
      gateway: order.gateway,
      orderDate: order.date,
      shopifyAmountCents: order.amountCents,
      paymentAmountCents: lostCents,
      varianceCents: lostCents,
      riskLevel: "High",
      status: "Needs Attention",
      notes: `${order.gateway} took back ${(lostCents / 100).toFixed(2)} ${disputes[0].currency} for this order through a chargeback or dispute, net of any reversal (Ref: ${disputes.map((txn) => txn.externalTransactionId || "unknown").join(", ")}).`,
      confidenceScore: "High"
    });
  }
  for (const txn of unlinkedDisputes) {
    push({
      category: "Review Required",
      issueType: "Unlinked Dispute",
      orderId: txn.externalOrderReference || "N/A",
      customer: "Unknown",
      gateway: txn.gatewayType,
      orderDate: txn.occurredAt || txn.settlementAt || "",
      shopifyAmountCents: 0,
      paymentAmountCents: Math.abs(txn.amountCents),
      varianceCents: Math.abs(txn.amountCents),
      riskLevel: "Medium",
      status: "Manual Review",
      notes: `A dispute or chargeback of ${(Math.abs(txn.amountCents) / 100).toFixed(2)} ${txn.currency} could not be linked to an order in this audit (Ref: ${txn.externalTransactionId || "unknown"}). Check which order it belongs to.`,
      reviewReason: "Unlinked Dispute",
      confidenceScore: "Needs Review"
    });
  }

  // A transaction whose type couldn't be classified (no Record Type/Type/Status
  // column the adapter recognizes) is never added to chargeBuckets/refundBuckets
  // above - buildTxnIndexes() and the bucket-population loop both key off
  // transactionType === "charge"/"refund" only. That's correct for gateways'
  // own housekeeping rows (payout/fee/dispute/adjustment are deliberately
  // excluded from order-matching - a Shopify order never corresponds to a
  // processor fee line). But "unknown" doesn't mean "known and irrelevant",
  // it means "we couldn't tell what this is" - silently excluding it here
  // meant it never appeared anywhere: not matched, not a ghost, not counted,
  // not visible to the merchant at all. An Adyen (or any gateway) export
  // missing its Record Type/Type column could report a fully "clean" run
  // while transactions were never actually checked. Flag every such
  // transaction as a reviewable exception instead of dropping it.
  const seenUnknownTypes = new Set<string>();
  for (const txn of gatewayTransactions) {
    if (txn.transactionType !== "unknown") continue;
    const key = txn.id;
    if (seenUnknownTypes.has(key)) continue;
    seenUnknownTypes.add(key);
    push({
      category: "Review Required",
      issueType: "Unrecognized Transaction Type",
      orderId: txn.externalOrderReference || "N/A",
      customer: "Unknown",
      gateway: txn.gatewayType,
      orderDate: txn.settlementAt || txn.occurredAt || "",
      shopifyAmountCents: 0,
      paymentAmountCents: txn.amountCents,
      varianceCents: txn.amountCents,
      riskLevel: "Medium",
      status: "Manual Review",
      notes: `Gateway transaction type could not be determined from the supplied file (Ref: ${txn.externalTransactionId || "unknown"}). This transaction was not checked against any Shopify order and needs manual review - confirm your export includes a status/type column.`,
      reviewReason: "Unrecognized Transaction Type",
      confidenceScore: "Needs Review"
    });
  }

  const issues = exceptions.filter((item) => item.category === "Issue");
  const clean = exceptions.filter((item) => item.category === "Clean");
  const review = exceptions.filter((item) => item.category === "Review Required");
  const totalLossCents = issues.reduce((sum, item) => {
    if (item.issueType === "Potential Ghost Transaction (No Shopify Order)") return sum + item.paymentAmountCents;
    return sum + item.varianceCents;
  }, 0);
  // Rows with invalid/out-of-bounds data are excluded here too, not just from
  // matching above - their amountCents is a 0 placeholder, not real data.
  const totalAuditedCents = orders.reduce((sum, order) => (order.warnings?.length ? sum : sum + order.amountCents), 0);
  const autoReconciled = clean.length + issues.length;
  // If no items were decidable (all went to "Review Required"), assume 100 — no confirmed issues.
  // Score only drops when confirmed issues (category=Issue) are found.
  const healthScore = autoReconciled === 0 ? 100 : Math.round((clean.length / autoReconciled) * 100);
  const reviewBreakdown = summarizeReviewBreakdown(exceptions);
  const gateways = Array.from(new Set(orders.map((order) => order.gateway).filter(Boolean)));
  const reportPeriod = formatPeriod(orders.map((order) => order.date).filter(Boolean));

  const summary = issues.length === 0
    ? `This audit reviewed ${orders.length} transactions processed through Shopify across ${gateways.join(", ")} for the period ${reportPeriod}. ${clean.length} transactions reconciled cleanly out of ${autoReconciled} transactions that could be automatically matched, and ${review.length} items were flagged for manual review where supporting gateway data was not provided. No confirmed financial discrepancies were detected in the supplied exports.`
    : `This audit reviewed ${orders.length} transactions processed through Shopify across ${gateways.join(", ")} for the period ${reportPeriod}. The reconciliation identified ${issues.length} confirmed financial discrepancies with a total recoverable impact of ${(totalLossCents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" })}. ${clean.length} transactions reconciled cleanly out of ${autoReconciled} transactions that could be automatically matched, and ${review.length} items remain pending manual review due to missing gateway or refund support files. Immediate action is recommended on the confirmed issues listed below.`;

  const recommendations: string[] = [];
  const ghosts = issues.filter((item) => item.issueType === "Potential Ghost Transaction (No Shopify Order)");
  if (ghosts.length > 0) {
    recommendations.push(`CRITICAL - ${ghosts.length} ghost transaction(s) totalling ${(ghosts.reduce((sum, item) => sum + item.paymentAmountCents, 0) / 100).toLocaleString("en-US", { style: "currency", currency: "USD" })} were received in your gateway data with no matching Shopify order. Investigate these immediately.`);
  }
  if (review.length > 0) {
    recommendations.push(`REVIEW - ${review.length} item(s) could not be fully auto-reconciled. Current review reasons: ${reviewBreakdown.map((item) => item.reason).join("; ")}. Add the missing source files or review them manually before relying on the final report.`);
  }
  if (recommendations.length === 0) {
    recommendations.push("All reconciled transactions cleared successfully. No action is required at this time.");
  }

  const report: ReportPayload = {
    clientName: input.merchantName,
    reportPeriod,
    generatedAt: new Date().toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric"
    }),
    totalTransactions: orders.length,
    totalAuditedCents,
    totalIssues: issues.length,
    totalClean: clean.length,
    totalReview: review.length,
    autoReconciled,
    totalLossCents,
    healthScore,
    summary,
    recommendations,
    reviewBreakdown
  };

  return { report, exceptions };
}

export function reconcileCsvs(input: {
  merchantId: string;
  runId: string;
  merchantName: string;
  shopifyCsv: string;
  processorCsv?: string;
  processorCsvs?: Array<{ csv: string; processorType: GatewayType; processorFileName: string; fieldMap?: GatewayFieldMap }>;
  processorType: GatewayType;
  processorFileName: string;
  fieldMap?: GatewayFieldMap;
}) {
  const sources = input.processorCsvs && input.processorCsvs.length > 0
    ? input.processorCsvs
    : [{
        csv: input.processorCsv || "",
        processorType: input.processorType,
        processorFileName: input.processorFileName
      }];

  const gatewayTransactions = sources.flatMap((source) =>
    normalizeGatewayTransactions({
      gatewayType: source.processorType,
      csv: source.csv,
      merchantId: input.merchantId,
      runId: input.runId,
      sourceName: source.processorFileName,
      fieldMap: source.fieldMap || input.fieldMap
    })
  );

  const { report, exceptions } = reconcileTransactions({
    merchantName: input.merchantName,
    shopifyCsv: input.shopifyCsv,
    gatewayTransactions
  });

  return { report, exceptions, gatewayTransactions };
}
