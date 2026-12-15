export interface Env {
  DB: D1Database;
  // Dodo Payments (website payment provider). See docs/WEBSITE.md.
  DODO_PAYMENTS_API_KEY?: string;
  DODO_PAYMENTS_WEBHOOK_KEY?: string;
  DODO_PAYMENTS_ENVIRONMENT?: "test_mode" | "live_mode";
  // Dodo product ids, one subscription product per plan.
  DODO_PRODUCT_STARTER?: string;
  DODO_PRODUCT_GROWTH?: string;
  DODO_PRODUCT_SCALE?: string;
  DODO_PRODUCT_CC_SOLO?: string;
  DODO_PRODUCT_CC_PRO?: string;
  DODO_PRODUCT_CC_FIRM?: string;
  // Feature flag. CloseChase API and UI are off unless this is exactly "true".
  CLOSECHASE_ENABLED?: string;
  // Shared with the GitHub Actions reminders workflow (Authorization: Bearer).
  CRON_SECRET?: string;
  // Private R2 bucket for CloseChase documents. Never public.
  DOCS?: R2Bucket;
  // HMAC key for upload-link and invite tokens. Changing it invalidates every link.
  UPLOAD_LINK_SECRET?: string;
  // Resend webhook signing secret (bounces, complaints, delivery).
  RESEND_WEBHOOK_SECRET?: string;
  // Test only: overrides the Resend endpoint. Never set in production.
  EMAIL_API_URL?: string;
  // Public site URL, no trailing slash. Used for Dodo return_url.
  WEBSITE_URL?: string;
  // Admin role is granted in the DB (users.role). This env is not used for authz.
  RESEND_API_KEY?: string;
  // Google sign-in (OAuth web client). The button shows only when both are set.
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  // Test only: overrides Google's token endpoint. Never set in production.
  GOOGLE_TOKEN_URL?: string;
  RESEND_FROM_EMAIL?: string;
  // Where billing webhook failure alerts go. Defaults to support@getfincile.com.
  BILLING_ALERT_EMAIL?: string;
}
