# Fincile website (standalone product)

This repo is two things: the marketing site (Vite + React, `src/`) and a standalone product backend (Cloudflare Pages Functions, `functions/`, D1 database). It does not call the Shopify app at runtime. It has its own users, sessions, data, admin pages, and payment provider.

## Routes

- Marketing: `/`, `/about`, `/pricing`, `/blog/*`
- Legal: `/privacy`, `/terms` (served by this site)
- Product UI: `/signup`, `/login`, `/app`, `/app/runs/:id`, `/admin`
- CloseChase UI (only when `CLOSECHASE_ENABLED=true`): `/app/closechase`, `/app/closechase/clients/:id`, `/app/closechase/cycles/:id`
- API: `/api/auth/{signup,login,logout,me}`, `/api/runs` (GET, POST), `/api/runs/:id`, `/api/billing/checkout`, `/api/billing/webhook`, `/api/admin/users`, `/api/send-audit-request` (marketing lead form, unchanged apart from typing)
- CloseChase API (404 when the flag is off): `/api/closechase/dashboard`, `/api/closechase/clients` (GET, POST), `/api/closechase/clients/:id` (GET, PATCH), `/api/closechase/doc-types` (GET, POST), `/api/closechase/cycles` (POST), `/api/closechase/cycles/:id` (GET), `/api/closechase/requests/:id` (PATCH). `_middleware.ts` checks the flag and session and sets the caller's org; every query filters by that org.

## Database

Separate D1 database `fincile-website`, schema in `db/schema.sql`. It is not the Shopify app's database.
Apply: `npx wrangler d1 execute fincile-website --remote --file=db/schema.sql`
Local: `npx wrangler d1 execute DB --local --persist-to .wrangler/state --file=db/schema.sql`

## Environment (set as Cloudflare Pages secrets or in `.dev.vars` locally)

| Variable | Required for | Notes |
|---|---|---|
| `DODO_PAYMENTS_API_KEY` | Checkout | Dodo dashboard, Developer → API Keys. Secret |
| `DODO_PAYMENTS_WEBHOOK_KEY` | Webhook | Dodo dashboard, Developer → Webhooks, signing secret. Secret |
| `DODO_PAYMENTS_ENVIRONMENT` | Checkout | `test_mode` (default) or `live_mode` |
| `DODO_PRODUCT_STARTER`, `DODO_PRODUCT_GROWTH`, `DODO_PRODUCT_SCALE` | Checkout | Subscription product ids from the Dodo dashboard: $28.00, $44.80, $89.60 per month |
| `DODO_PRODUCT_CC_SOLO`, `DODO_PRODUCT_CC_PRO`, `DODO_PRODUCT_CC_FIRM` | CloseChase checkout | Subscription product ids: $29, $59, $99 per month |
| `CLOSECHASE_ENABLED` | CloseChase | `true` turns CloseChase on. Anything else keeps it off (404) |
| `WEBSITE_URL` | Checkout | Public site URL, no trailing slash. Used as return_url base |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Marketing lead form | Existing |

Dodo's checkout API takes `product_cart` and `return_url` on `POST /checkouts`, with `test.dodopayments.com` for test mode. Webhooks are signed with the Standard Webhooks scheme (`webhook-id`, `webhook-timestamp`, `webhook-signature`), which `functions/lib/dodo.ts` verifies.

Not yet verified against a live Dodo account. `live.dodopayments.com` is assumed for live mode. Confirm before going live.

## Webhook events handled

Each event updates one row in `subscriptions` (organization + product). `metadata.product` picks the product; missing means Payments (older checkouts).

- Active, plan from `metadata.plan`: `subscription.active`, `subscription.renewed`, `subscription.plan_changed`
- Past due, plan kept for 7 days: `subscription.on_hold`
- Cancelled, plan reads as free: `subscription.cancelled`, `subscription.expired`, `subscription.failed`, `subscription.paused`

Users are matched by `metadata.website_user_id` when present, otherwise by `customer.email`. `metadata.org_id` is used only if that user is a member of it. For Payments, `users.plan` is still updated (admin list and fallback). Each `webhook-id` is processed once.

## Admin

Admin is a database flag: `UPDATE users SET role = 'admin' WHERE email = '...';` Nothing in the UI grants it.

## Deploy

Before merging a change that adds tables, apply the schema to production. It only creates missing tables and is safe to re-run:
`npx wrangler d1 execute fincile-website --remote --file=db/schema.sql`

D1 database `fincile-website` (id `1476b70e-5c95-42fa-b7e3-d9a0d322a3b7`) exists and has the schema applied.
A push to `main` runs `.github/workflows/deploy.yml`: unit tests, build, prerender, then it downloads the live
Pages project settings into `wrangler.toml`, adds the D1 binding and deploys. Set the secrets above in the Pages
project (Settings, Variables and Secrets, type Secret) before paid checkout will work.

## Checks run

- `npx tsc -p tsconfig.functions.json` (server code)
- `npx tsc --noEmit -p tsconfig.app.json` (frontend)
- `npx vitest run` (marketing claims, password hashing, Dodo signature, plan rules)
- `npx vite build`
- Local `wrangler pages dev`: signup, login, bad login, run creation, free-plan 402, cross-user 404, admin 403, signed Dodo webhook 200 / duplicate / bad signature 401 / stale timestamp 401, paid user run 201

## Limits

- Free plan run limit is enforced by counting runs. No concurrency lock, so two parallel uploads at the limit can both pass.
- No password reset, email verification, or rate limiting on login.
- Signup reveals whether an email has an account (409).
- Dodo checkout is not tested against a live account. No product id is configured in the repo.
- Product scope and what is not built yet: `docs/FEATURES.md`.
- The reconciliation engine in `functions/lib/` is owned and maintained here. See `functions/lib/ENGINE.md`.
