export type Merchant = {
  id: string;
  name: string;
  shopDomain?: string;
  contactEmail?: string;
  status?: "active" | "disabled";
  adminNotes?: string;
  firmName?: string;
  logoUrl?: string;
  lastNudgeAt?: string;
  reviewRequestedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type AppUser = {
  id: string;
  email: string;
  name?: string;
  role: "owner" | "admin" | "analyst";
  status: "active" | "invited" | "disabled";
  passwordHash?: string;
  createdAt: string;
  updatedAt: string;
};

export type MerchantMembership = {
  id: string;
  merchantId: string;
  userId: string;
  role: "owner" | "admin" | "analyst";
  createdAt: string;
};

export type BillingSubscription = {
  id: string;
  merchantId: string;
  provider: "shopify" | "stripe" | "manual";
  providerSubscriptionId?: string;
  // "free" = the permanent Free audit plan. Rows written before it existed may
  // still hold the retired "free_trial" key; lib/entitlements.ts reads that as "free".
  planKey: "free" | "starter" | "growth" | "scale" | "enterprise" | "agency";
  status: "trialing" | "active" | "past_due" | "canceled" | "inactive" | "expired";
  trialEndsAt?: string;
  currentPeriodEndsAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type GatewayType =
  | "stripe"
  | "paypal"
  | "shopify_payments"
  | "square"
  | "adyen"
  | "authorize_net"
  | "braintree"
  | "twocheckout"
  | "razorpay"
  | "klarna"
  | "afterpay"
  | "generic_csv"
  | "unknown";

export type GatewayAccount = {
  id: string;
  merchantId: string;
  gatewayType: GatewayType;
  label: string;
  status: "active" | "pending" | "disabled";
  configJson: string;
  createdAt: string;
  updatedAt: string;
};

export type AuditEvent = {
  id: string;
  merchantId?: string;
  runId?: string;
  eventType: string;
  message: string;
  metadataJson: string;
  createdAt: string;
};

export type GatewayTransaction = {
  id: string;
  runId: string;
  merchantId: string;
  gatewayType: GatewayType;
  externalTransactionId?: string;
  externalOrderReference?: string;
  transactionType: "charge" | "refund" | "payout" | "fee" | "dispute" | "adjustment" | "unknown";
  status: string;
  amountCents: number;
  currency: string;
  occurredAt?: string;
  settlementAt?: string;
  feeAmountCents: number;
  netAmountCents: number;
  rawPayloadJson: string;
  createdAt: string;
};

export type ReconciliationRun = {
  id: string;
  merchantId: string;
  status: "completed" | "processing" | "failed";
  processorType: GatewayType;
  reportPeriod: string;
  summary: string;
  totalOrders: number;
  totalClean: number;
  totalIssues: number;
  totalReview: number;
  autoReconciled: number;
  totalLossCents: number;
  healthScore: number;
  shopifyFileName: string;
  processorFileName: string;
  shopifyFilePath: string;
  processorFilePath: string;
  createdAt: string;
  fileHash?: string;
  archivedAt?: string;
  deletedAt?: string;
  errorMessage?: string;
};

export type ReconciliationException = {
  id: string;
  runId: string;
  category: "Clean" | "Issue" | "Review Required";
  issueType: string;
  orderId: string;
  customer: string;
  gateway: string;
  orderDate: string;
  shopifyAmountCents: number;
  paymentAmountCents: number;
  varianceCents: number;
  riskLevel: "Low" | "Medium" | "High" | "Critical";
  status: string;
  notes: string;
  reviewReason?: string;
  confidenceScore: "High" | "Medium" | "Needs Review";
  dismissedBy?: string;
  dismissedAt?: string;
  // Per-field parse problems (unparseable/out-of-bounds amount, unparseable
  // date) that caused this row to be excluded from report totals - distinct
  // from ReportPayload.syncWarnings, which is a report-level (not per-row) field.
  warnings?: string[];
};

export type ReviewBreakdown = {
  reason: string;
  count: number;
};

export type ReportPayload = {
  clientName: string;
  reportPeriod: string;
  generatedAt: string;
  totalTransactions: number;
  totalAuditedCents: number;
  totalIssues: number;
  totalClean: number;
  totalReview: number;
  autoReconciled: number;
  totalLossCents: number;
  healthScore: number;
  summary: string;
  recommendations: string[];
  reviewBreakdown: ReviewBreakdown[];
  syncWarnings?: string[];
  // Set by lib/auto-sync.ts when an audit ran on other gateways' data but
  // Shopify Payments orders could not be checked (no payout data available).
  unverifiedShopifyPaymentsOrders?: number;
};

export type StoredReport = {
  id: string;
  runId: string;
  reportJson: ReportPayload;
  createdAt: string;
};

export type ShopifyInstallation = {
  id: string;
  merchantId?: string;
  shopDomain: string;
  state: string;
  status: "pending" | "callback_received" | "installed" | "failed" | "uninstalled";
  scopes: string[];
  accessToken?: string;
  accessTokenExpiresAt?: string;
  refreshToken?: string;
  refreshTokenExpiresAt?: string;
  installedAt: string;
  isCurrent: boolean;
};

export type SyncJob = {
  id: string;
  merchantId: string;
  jobType: "reconciliation_sync" | "monitoring_audit" | "webhook_retry" | "billing_check";
  status: "queued" | "running" | "completed" | "failed" | "skipped";
  attempts: number;
  maxAttempts: number;
  payloadJson: string;
  errorMessage?: string;
  runId?: string;
  scheduledAt: string;
  startedAt?: string;
  finishedAt?: string;
  createdAt: string;
  updatedAt: string;
};


export type MonitoringPolicy = {
  id: string;
  merchantId: string;
  cadence: "daily" | "weekly";
  status: "active" | "paused";
  thresholdRiskLevel: "Medium" | "High" | "Critical";
  minVarianceCents: number;
  alertEmail?: string;
  autoCreateActions: boolean;
  lastRunAt?: string;
  nextRunAt: string;
  createdAt: string;
  updatedAt: string;
};

export type MonitoringAlert = {
  id: string;
  merchantId: string;
  policyId?: string;
  runId?: string;
  exceptionId?: string;
  severity: "info" | "warning" | "critical";
  title: string;
  message: string;
  status: "open" | "acknowledged" | "resolved" | "dismissed";
  createdAt: string;
  updatedAt: string;
};

export type MonitoringAction = {
  id: string;
  merchantId: string;
  alertId: string;
  actionType: "review_exception" | "draft_refund_review" | "investigate_payout" | "contact_gateway" | "create_support_ticket";
  status: "draft" | "approved" | "completed" | "dismissed";
  title: string;
  detail: string;
  targetUrl?: string;
  createdAt: string;
  updatedAt: string;
};
export type WebhookEvent = {
  id: string;
  provider: "shopify" | "stripe" | "paypal";
  topic: string;
  externalEventId?: string;
  shopDomain?: string;
  hmacSha256?: string;
  hmacVerified?: boolean;
  status: "received" | "processed" | "duplicate" | "failed";
  responseStatus?: number;
  payloadJson: string;
  errorMessage?: string;
  receivedAt: string;
  processedAt?: string;
};

export type MonitoringEvent = {
  id: string;
  level: "info" | "warn" | "error";
  source: string;
  message: string;
  metadataJson: string;
  createdAt: string;
};

export type DatabaseShape = {
  merchants: Merchant[];
  users: AppUser[];
  memberships: MerchantMembership[];
  billingSubscriptions: BillingSubscription[];
  gatewayAccounts: GatewayAccount[];
  runs: ReconciliationRun[];
  gatewayTransactions: GatewayTransaction[];
  exceptions: ReconciliationException[];
  reports: StoredReport[];
  shopifyInstallations: ShopifyInstallation[];
  auditEvents: AuditEvent[];
  syncJobs: SyncJob[];
  monitoringPolicies: MonitoringPolicy[];
  monitoringAlerts: MonitoringAlert[];
  monitoringActions: MonitoringAction[];
  webhookEvents: WebhookEvent[];
  monitoringEvents: MonitoringEvent[];
};

export type UploadResult = {
  merchant: Merchant;
  run: ReconciliationRun;
  gatewayTransactions: GatewayTransaction[];
  report: StoredReport;
  exceptions: ReconciliationException[];
};
