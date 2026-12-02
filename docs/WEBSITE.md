# Fincile website (standalone product)

This repo is two things: the marketing site (Vite + React, `src/`) and a standalone product backend (Cloudflare Pages Functions, `functions/`, D1 database). It does not call the Shopify app at runtime. It has its own users, sessions, data, admin pages, and payment provider.

## Routes

- Marketing: `/`, `/about`, `/blog/*` (unchanged)
- Product UI: `/signup`, `/login`, `/app`, `/app/runs/:id`, `/admin`
- API: `/api/auth/{signup,login,logout,me}`, `/api/runs` (GET, POST), `/api/runs/:id`, `/api/billing/checkout`, `/api/billing/webhook`, `/api/admin/users`, `/api/send-audit-request` (marketing lead form, unchanged apart from typing)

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
| `DODO_PRODUCT_ID_PAID` | Checkout | Product id of the paid plan, created in Dodo dashboard |
| `WEBSITE_URL` | Checkout | Public site URL, no trailing slash. Used as return_url base |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Marketing lead form | Existing |

Dodo's checkout API takes `product_cart` and `return_url` on `POST /checkouts`, with `test.dodopayments.com` for test mode. Webhooks are signed with the Standard Webhooks scheme (`webhook-id`, `webhook-timestamp`, `webhook-signature`), which `functions/lib/dodo.ts` verifies.

Not yet verified against a live Dodo account. `live.dodopayments.com` is assumed for live mode. Confirm before going live.

## Webhook events handled

- Grant paid: `payment.succeeded`, `subscription.active`, `subscription.renewed`
- Revoke to free: `subscription.cancelled`, `subscription.expired`, `subscription.failed`

Users are matched by `metadata.website_user_id` when present, otherwise by `customer.email`. Each `webhook-id` is processed once.

## Admin

Admin is a database flag: `UPDATE users SET role = 'admin' WHERE email = '...';` Nothing in the UI grants it.

## Deploy

1. `npx wrangler d1 create fincile-website`, put the id in `wrangler.toml` (replace `REPLACE_WITH_D1_DATABASE_ID`).
2. Apply `db/schema.sql` to the remote database.
3. Set the secrets above.
4. `npm run build` then deploy the `dist` folder with Pages (`npx wrangler pages deploy dist`).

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
- Only the reconciliation core is ported. See `docs/FEATURE_PARITY.md` for what is missing.
- Copied engine in `functions/lib/` must be re-copied by hand from the app repo when it changes. See `functions/lib/SOURCE.md`.
