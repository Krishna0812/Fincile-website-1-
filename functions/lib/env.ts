export interface Env {
  DB: D1Database;
  // Dodo Payments (website payment provider). See docs/WEBSITE.md.
  DODO_PAYMENTS_API_KEY?: string;
  DODO_PAYMENTS_WEBHOOK_KEY?: string;
  DODO_PAYMENTS_ENVIRONMENT?: "test_mode" | "live_mode";
  DODO_PRODUCT_ID_PAID?: string;
  // Public site URL, no trailing slash. Used for Dodo return_url.
  WEBSITE_URL?: string;
  // Admin role is granted in the DB (users.role). This env is not used for authz.
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
}
