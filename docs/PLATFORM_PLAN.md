# Fincile multi-product plan: Phase 1 audit (2026-12-11)

Scope: getfincile.com, repo `Krishna0812/Fincile-website-1-`. The Shopify app (`Fincile-app`, Shopify Billing) is a separate product and is not touched.

## 1. Current architecture

- Front end: Vite + React 18 + Tailwind + React Router, prerendered for SEO (`scripts/prerender.mjs`).
- Back end: Cloudflare Pages Functions (`functions/`), D1 database `fincile-website` (`1476b70e-…`).
- Auth: email + password (PBKDF2-SHA256, 100k iterations), hashed session tokens in `sessions`, 30-day cookie.
- Product ("Fincile Payments"): upload Shopify orders CSV + one gateway payout CSV, 12 gateway formats, exceptions report, CSV export.
- Billing: Dodo Payments checkout + Standard Webhooks signature check + webhook-id idempotency.
- Email: Resend, used only by the marketing lead form.
- Deploy: push to `main` runs unit tests, build, prerender, deploy (`.github/workflows/deploy.yml`).
- No R2 bucket, no cron, no queue bound to the website.

## 2. Working today (checked 2026-12-11)

- `npx vitest run`: 26 tests pass. `npx tsc -p tsconfig.functions.json`: clean.
- Production D1: 0 users, 0 runs, 0 billing events. Nothing to migrate yet, but all migrations stay additive.

## 3. Broken or incomplete

- Billing is user-scoped and single-product (`users.plan`). No organizations, no per-product subscriptions.
- No self-serve cancel, plan change, billing history or invoices. Paid users must email support.
- `subscription.on_hold` revokes access at once. No grace period.
- Dodo checkout never run against a real account. Product ids and secrets are not set (or not verified).
- No password reset, no email verification, no login rate limit. Signup reveals existing emails (409).
- Free-plan run limit can be passed by two parallel uploads.

## 4. Payments provider decision

- Skydo is an account for receiving international payments into India. No public subscription checkout or webhook API was found. It cannot run SaaS subscriptions.
- Dodo Payments is already integrated, is a merchant of record (handles tax and invoices), supports USD subscriptions, renewals, failures, cancellation, refunds and webhooks, and accepts Indian individuals.
- Decision: keep Dodo. No provider switch.
- Live billing is NOT enabled. It needs the owner actions in section 9.

## 5. Database changes (all additive, `CREATE TABLE IF NOT EXISTS`, no drops)

Shared platform:
- `organizations` (id, name, created_at)
- `memberships` (org_id, user_id, role: owner/admin/member)
- `subscriptions` (id, org_id, product: payments/closechase, plan, status, dodo_subscription_id, current_period_end, grace_until, updated_at). Unique (org_id, product).
- `billing_events` gains `product` and `payload_hash` columns.
- `audit_log` (id, org_id, actor, action, target, ip, created_at)
- Backfill: one org per user; `users.plan` copied into a `payments` subscription. `users.plan` is kept and read as fallback until the new code is verified.
- `runs` gains `org_id` (nullable, backfilled).

CloseChase (prefix `cc_`, every row has `org_id`):
- `cc_clients`, `cc_contacts`
- `cc_document_types` (built-in + custom per org)
- `cc_checklists` + `cc_checklist_items` (templates)
- `cc_cycles` (client, period, status, due_at)
- `cc_requests` (cycle, document type, status: not_requested, requested, received, under_review, accepted, rejected, missing, overdue)
- `cc_files` (request, R2 key, sha256, size, mime, version, uploaded_at). Duplicate = same sha256 in the same cycle.
- `cc_upload_links` (token_hash, cycle, expires_at, revoked_at)
- `cc_reminder_schedules` (default Day 0/3/7/10, paused flag)
- `cc_email_log` (request or cycle, kind, scheduled_day, provider_id, status). Unique (cycle_id, kind, scheduled_day) blocks duplicate reminders.
- `cc_email_suppressions` (bounces, unsubscribes)

## 6. Security risks and fixes

- Tenant isolation: every query filters by `org_id` from the session, never from the request body. Cross-tenant tests for each endpoint.
- Upload links: 32 random bytes, only the SHA-256 is stored, expiry + revocation, per-token and per-IP rate limit.
- Files: private R2 bucket, no public URLs. Downloads only through an authenticated endpoint that checks org, sent as attachment.
- File checks: allowlist (PDF, PNG, JPG, CSV, XLSX, DOCX), magic-byte check, 25 MB limit.
- Malware: no free scanner runs on Workers. Plan: every upload lands in a quarantine state; accountants see a warning and download as attachment only. A real scanner is a later paid add-on. This will be stated plainly, not hidden.
- Add login rate limit, password reset and email verification before taking money.

## 7. CloseChase implementation stages

1. Platform: orgs, per-product subscriptions, server-side entitlements, product switcher, `CLOSECHASE_ENABLED` flag. Payments behaviour unchanged.
2. CloseChase core: clients, document types, checklists, cycles, request statuses, completion (accepted only), dashboard.
3. Client upload links + R2 storage + review (accept/reject) + versions + audit log.
4. Email: request, reminders, confirmations, summaries via Resend. Reminders run from a small separate Worker with a Cron Trigger (Pages Functions has no cron), sharing the same D1. Bounce webhook + unsubscribe link.
5. Billing per product: CloseChase Dodo products, plan limits (Free 1 client, Solo 10, Pro 30, Firm 75), cancel and change plan through Dodo's API, grace period, billing history.
6. Website: `/payments`, `/closechase`, `/pricing`, `/security`. Existing URLs and blog posts stay. Claims tests extended so no unbuilt feature is advertised.
7. CSV/PDF completion report, team members (Firm), then tests and staged deploy behind the flag.

## 8. New infrastructure (minimum)

- One private R2 bucket `fincile-closechase-docs` (free tier).
- One Worker `fincile-reminders` with a Cron Trigger (free tier).
- Nothing else.

## 9. Owner actions before live billing

1. Finish Dodo business verification and switch the account to live mode.
2. In Dodo, create subscription products: Payments (Starter $28, Growth $44.80, Scale $89.60) and CloseChase (Solo $29, Pro $59, Firm $99). Send the product ids.
3. Add the webhook endpoint `https://getfincile.com/api/billing/webhook` in Dodo and copy its signing secret.
4. Set Pages secrets: `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, `DODO_PAYMENTS_ENVIRONMENT=live_mode`, product ids, `WEBSITE_URL`.
5. Confirm the Resend sending domain for getfincile.com is verified (needed for CloseChase email).

## 10. Status key used in later reports

Implemented / Tested / Deployed / Production verified / Blocked by external configuration.

## 11. Status, 2026-12-11 (branch `feat/platform-closechase`)

Nothing below is deployed. "Tested" means local `wrangler pages dev` with a fake email server and local R2, plus unit tests.

| Item | Implemented | Tested | Deployed | Production verified |
|---|---|---|---|---|
| Organizations, per-product subscriptions, server-side entitlements | Yes | Yes | No | No |
| Webhook per product, 7-day grace, idempotency, product_id mapping, payment and refund history | Yes | Yes, signed local webhooks | No | No |
| Checkout, change plan, cancel, resume, customer portal | Yes | Local only: Dodo calls fail without real keys (502/503) | No | Blocked by external configuration |
| CloseChase clients, checklists, custom types, cycles, statuses, completion, dashboard | Yes | Yes, API + browser | No | No |
| Signed upload links (revoke, expiry), public upload page | Yes | Yes | No | No |
| File checks (type by content, size, count), private R2 storage, versions, duplicate skip, authenticated download | Yes | Yes | No | Blocked: bucket not created |
| Request, confirmation, completion and reminder emails; no duplicates; unsubscribe; bounce suppression | Yes | Yes, fake email server | No | Blocked: Resend domain and webhook |
| Reminder cron Worker | Yes | Yes, `wrangler dev --test-scheduled` | No | Blocked: Worker not deployed |
| Monthly report (JSON, CSV), cycle CSV, print to PDF | Yes | Yes | No | No |
| Team members and invites (Firm, 5 seats), roles | Yes | Yes | No | No |
| Password reset, login rate limit | Yes | Yes | No | No |
| Delete archived client with files | Yes | Yes | No | No |
| /security page, /payments route, footer link | Yes | Yes, claims tests | No | No |
| /closechase landing and pricing | Yes, hidden by `CLOSECHASE_LAUNCHED=false` | Yes, claims tests | No | No |
| Analytics off on token pages | Yes | Yes, claims test | No | No |

Known limits:
- No malware scan. Files are marked `quarantine=unscanned` and downloaded as attachments only. The UI and /security say so.
- "PDF export" is the browser's print to PDF, not a generated file.
- Rate limits are approximate under heavy parallel load (D1 counter).
- Dodo refund webhook event names are assumed (`refund.succeeded`, `refund.failed`).
- Invite and reset emails need `UPLOAD_LINK_SECRET`; without it they are not sent.

Owner actions, in order (all are needed before turning the flag on):
1. Apply the schema: `npx wrangler d1 execute fincile-website --remote --file=db/schema.sql` (additive only).
2. Create the private R2 bucket: `npx wrangler r2 bucket create fincile-closechase-docs`.
3. Set Pages secrets: `UPLOAD_LINK_SECRET`, `RESEND_WEBHOOK_SECRET`, Dodo keys and the six product ids.
4. Add the Resend webhook `https://getfincile.com/api/email/webhook` (bounced, complained).
5. Deploy the reminder Worker and set its secrets (see `docs/WEBSITE.md`).
6. Merge, then set `CLOSECHASE_ENABLED=true` on Pages and the Worker. Test with one real client.
7. Only after that, set `CLOSECHASE_LAUNCHED = true` in `src/lib/site.ts` and add `/closechase` to the prerender list and sitemap.
