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

## Design system

Tokens are in `src/index.css`: paper `#FAFAF7`, ink `#0B1830`, one accent `#0B7A57` (dark theme `#3FD9A0`), Geist for
text, IBM Plex Mono for money. No shadows or gradients. Radius: 8 px controls, 14 px panels, full for chips.
The theme follows the visitor's OS setting.

Motion, measured from Stripe and Mercury: ease-out `cubic-bezier(.25,1,.5,1)`, emphasis `cubic-bezier(.16,0,.13,1)`,
in-out `cubic-bezier(.65,.05,.36,1)`; 150 ms press, 300 ms state, 500 ms reveal. Only `transform` and `opacity` animate,
reveals use one IntersectionObserver per page (`useReveal`), and everything stops under `prefers-reduced-motion`.

## Deploy

Push to `main`. The workflow runs unit tests, builds, prerenders, writes `wrangler.toml` from the live Pages project
settings plus the D1 binding, and deploys. Secrets for checkout are listed in `docs/WEBSITE.md`.
