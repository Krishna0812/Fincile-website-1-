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

- **Type:** Instrument Serif (roman and italic) for display headings, Geist for text, IBM Plex Mono for money and table figures.
  Both serif faces are preloaded by the `preloadDisplayFont` plugin in `vite.config.ts`. A size-adjusted Georgia fallback
  for each face keeps layout shift near zero when `font-display: optional` falls back.
- **Shape:** 12 px panels, 6 px small controls, full pill for buttons and chips.
- **Motion:** reveals use CSS scroll-driven animation only where supported and only under
  `prefers-reduced-motion: no-preference`. Content is visible by default, so nothing waits on JavaScript.
- **Contrast:** `npm run contrast` checks every text and control pair in both themes against WCAG AA and exits with an error if one misses.

### QA pages (remove before merging to main)

`public/_qa/` holds temporary review pages for the redesign branch:

- `frame.html?src=/path&w=375` renders any same-origin page at a fixed width and reports sideways overflow.
- `subsync/` holds static snapshots of the redesigned Subsync Worker pages (landing, guide, privacy, settings with
  warnings, settings empty, 404, sign-in error).

Delete the whole `public/_qa/` folder before the branch merges, so it never ships to getfincile.com.

### Subsync (subsync.getfincile.com)

Subsync is a separate Cloudflare Worker; its HTML and CSS sit inside the Worker script. The redesigned script is built
outside this repo with `redesign.py` (string replacements with count checks on the live script) and saved with its
assets in the project files under `subsync-sprint/`. To deploy: back up the current Worker code, paste the new script in
the Cloudflare dashboard editor, deploy, then check `/`, `/clickup-subtasks-inherit-parent-custom-fields`, `/privacy`
and a signed-in settings page. Roll back by pasting the backup.

## Deploy

Push to `main`. The workflow runs unit tests, builds, prerenders, writes `wrangler.toml` from the live Pages project
settings plus the D1 binding, and deploys. Secrets for checkout are listed in `docs/WEBSITE.md`.
