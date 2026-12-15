# getfincile.com

Marketing site and standalone SaaS for Fincile: find Shopify orders marked paid that never settled.

- **Front end**: Vite, React 18, Tailwind, React Router. Pages are prerendered for search engines (`scripts/prerender.mjs`).
- **Back end**: Cloudflare Pages Functions in `functions/`, D1 database `fincile-website`, Dodo Payments for billing.
- **Product**: sign up, upload a Shopify orders CSV and a gateway payout CSV, get an exceptions report. Plans and limits: `functions/lib/plans.ts`; prices and their source: `docs/PRICING_RESEARCH.md`.

## Run locally

```sh
npm ci
npm run build
npx wrangler d1 execute DB --local --persist-to .wrangler/state --file=db/schema.sql
cp .env.example .dev.vars   # add test values; see docs/WEBSITE.md
npx wrangler pages dev dist --port 8788 --persist-to .wrangler/state
```

`npm run dev` serves the front end only (no `/api`).

## Tests

```sh
npx vitest run                                 # unit: claims, pricing rule, auth, webhook signature
npx playwright test -c e2e                     # end to end against wrangler pages dev on :8788
```

The end-to-end suite runs at 375 px and 1440 px, in light and dark themes, and checks: axe WCAG 2.1 AA (no serious or
critical issues), no sideways scroll, no layout shift while scrolling, reduced motion, keyboard use (skip link, tabs,
FAQ, mobile menu), the contact form's error and success states, the pricing slider, and the full SaaS flow
(sign up, empty state, upgrade prompt, checkout error, audit run, results, free-plan limit).
Set `CHROME_PATH` if your Chromium is not where Playwright expects it.

## Billing (Dodo Payments)

One paid plan covers the payout audit and Tieout: Free, Starter $29, Growth $59, Scale $99 a month, each with a
14-day free trial. Plans and limits live in `functions/lib/plans.ts`; prices shown on the site in `src/lib/site.ts`.

### Environment variables

Set these as Cloudflare Pages secrets (Settings, then Environment variables), never in code. Locally put test values in `.dev.vars`.

| Variable | Secret | What it is |
|---|---|---|
| `DODO_PAYMENTS_API_KEY` | yes | Dodo dashboard, Developer, API Keys. Test key in preview, live key in production |
| `DODO_PAYMENTS_WEBHOOK_KEY` | yes | Signing secret of the webhook below (`whsec_...`) |
| `DODO_PAYMENTS_ENVIRONMENT` | no | `test_mode` or `live_mode`. Must match the API key |
| `DODO_PRODUCT_STARTER`, `DODO_PRODUCT_GROWTH`, `DODO_PRODUCT_SCALE` | no | Dodo subscription product ids for $29, $59, $99 |
| `DODO_PRODUCT_CC_SOLO`, `DODO_PRODUCT_CC_PRO`, `DODO_PRODUCT_CC_FIRM` | no | Older Tieout-only products, kept so existing subscribers can still manage them. Not sold any more |
| `WEBSITE_URL` | no | `https://getfincile.com`, no trailing slash. Checkout returns to `/app/billing` |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | key yes | Used for billing alert emails (and all other site email) |
| `BILLING_ALERT_EMAIL` | no | Where webhook failure alerts go. Default `support@getfincile.com` |

### Webhook setup

1. In Dodo, open Developer, then Webhooks, and add the endpoint `https://getfincile.com/api/billing/webhook`
   (test mode and live mode each need their own endpoint and give their own signing secret).
2. Subscribe to: `subscription.active`, `subscription.renewed`, `subscription.plan_changed`, `subscription.updated`,
   `subscription.on_hold`, `subscription.past_due`, `subscription.cancelled`, `subscription.expired`, `subscription.failed`,
   `subscription.paused`, `subscription.unpaused`, `payment.succeeded`, `payment.failed`, `refund.succeeded`, `refund.failed`.
3. Copy the signing secret into `DODO_PAYMENTS_WEBHOOK_KEY` and redeploy.
4. Send a test event from Dodo. The endpoint answers 200, or 401 if the secret is wrong.

How failures are handled:

- Every request is signature-checked (Standard Webhooks, 5-minute window) and each `webhook-id` is applied once.
- A database error returns 500, so Dodo retries with backoff. The event is only marked done after it is saved.
- An event that cannot be matched (no account for the customer, unknown product id) returns 200, since retrying cannot fix it.
- Both cases are saved in `billing_webhook_failures` and email one alert to `BILLING_ALERT_EMAIL`. Set `resolved_at` once handled.
- Out-of-order events are ignored if older than the last one applied.

### Checkout flow and states

Billing page `/app/billing` (owners and admins). Checkout returns there with `subscription_id`; the page calls
`POST /api/billing/sync`, which reads the subscription from Dodo, checks it belongs to the caller's organization and saves it,
so the new plan shows within seconds without waiting for the webhook. The page then polls `/api/billing` as a fallback.

| State | Access | What the user sees |
|---|---|---|
| `trialing` | full plan | Trial end date |
| `active` | full plan | Renewal date |
| `cancelling` | full plan until the period ends | End date, "Keep my plan" |
| `past_due` | full plan for 7 days (or Dodo's `past_due_ends_at`) | Red banner on every app page linking to billing, "Update card" |
| `cancelled` | Free limits | "Your paid plan has ended", trial buttons |
| `free` | Free limits | Plan comparison with trial buttons |

Every paid feature is checked on the server (`getEntitlements` in `functions/lib/org.ts`), per organization.
Invoices: `GET /api/billing/invoice?id=pay_...` returns Dodo's PDF, only for payments of the caller's organization.

### Database

`db/schema.sql` is additive and adds `billing_periods` (renewal and trial dates) and `billing_webhook_failures`.
The deploy job cannot apply it (its token lacks D1 edit), so apply it once by hand:
`npx wrangler d1 execute fincile-website --remote --file=db/schema.sql`. The code runs without these tables (dates are simply not shown), so the order does not matter.

## Design system ("Warm Ledger", December 2026)

Tokens live in `src/index.css` as HSL variables that Tailwind and shadcn read.

| Token | Light | Dark |
|---|---|---|
| Canvas (`--background`) | `#FBF8EF` | warm near-black |
| Raised surface (`--card`) | `#FFFDF8` | one step lighter |
| Ink (`--foreground`) | `#15120A` | `#F3EFE3` |
| Muted text | `#6B6656` | `#B3AC98` |
| Hairline (`--border`) | `#E6E2D4` | low-contrast warm grey |
| Field border (`--input`) | `#8C8676` (3:1 on canvas) | lighter warm grey |
| Accent (`--primary`) | `#0B7A57` brand green | `#7BE3BA` |
| Focus ring (`--ring`) | ink, 2 px, offset 2 px | cream |

- **Type:** Schibsted Grotesk Bold for the wordmark and display headings, Geist for text, IBM Plex Mono for money and table figures.
  Both serif faces are preloaded by the `preloadDisplayFont` plugin in `vite.config.ts`. A size-adjusted Georgia fallback
  for each face keeps layout shift near zero when `font-display: optional` falls back.
- **Shape:** 12 px panels, 6 px small controls, full pill for buttons and chips.
- **Motion:** reveals use CSS scroll-driven animation only where supported and only under
  `prefers-reduced-motion: no-preference`. Content is visible by default, so nothing waits on JavaScript.
- **Contrast:** `npm run contrast` checks every text and control pair in both themes against WCAG AA and exits with an error if one misses.

### QA pages

During the redesign, `public/_qa/` held a fixed-width preview frame and static Subsync snapshots for review. They were
removed before the merge to main and live only in the `redesign/warm-editorial` branch history.

### Subsync (subsync.getfincile.com)

Subsync is a separate Cloudflare Worker; its HTML and CSS sit inside the Worker script. The redesigned script is built
outside this repo with `redesign.py` (string replacements with count checks on the live script) and saved with its
assets in the project files under `subsync-sprint/`. To deploy: back up the current Worker code, paste the new script in
the Cloudflare dashboard editor, deploy, then check `/`, `/clickup-subtasks-inherit-parent-custom-fields`, `/privacy`
and a signed-in settings page. Roll back by pasting the backup.

## Deploy

Push to `main`. The workflow runs unit tests, builds, prerenders, writes `wrangler.toml` from the live Pages project
settings plus the D1 binding, and deploys. Secrets for checkout are listed in `docs/WEBSITE.md`.
