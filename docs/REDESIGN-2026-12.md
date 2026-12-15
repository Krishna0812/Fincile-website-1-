# Redesign, December 2026: before and after

Branch `redesign/warm-editorial`. Backup of the old site: tag `backup/pre-redesign-2026-12-15` (main at 52dfeaf).
Subsync backup: `subsync-sprint/redesign/subsync-live-backup-2026-12-15.js` in the project files.

## getfincile.com

| | Before | After |
|---|---|---|
| Look | Cool paper `#FAFAF7`, navy ink, Geist only, 14 px panels | Warm Ledger: cream canvas, warm ink, brand green kept, Instrument Serif display with Geist text |
| Hero | Headline, copy and CTA | Split hero: headline, one line of proof, email field with "Start free audit", live example report on the right |
| Flow | Sections of equal weight | One primary action ("Start free audit") repeated in nav, hero, how-it-works and final band; "Request an audit" kept as the done-for-you path |
| States | Old styling | Loading, empty and error states checked on every page; 404 and error pages in the new style |
| Fonts | Late swap could move text | Both serif faces preloaded, size-matched fallbacks, CLS 0 in the lab |
| Contrast | Not checked automatically | `npm run contrast`: every pair passes WCAG AA in light and dark |

## subsync.getfincile.com

| | Before | After |
|---|---|---|
| Look | Card UI with 10 px buttons, no shared system with Fincile | Same Warm Ledger system, pill buttons, serif display |
| Header on phones | Links hidden, no menu | Menu button with Escape to close and focus return, CTA beside it |
| Pricing | Three plans in the old style | Three plans with the founding offer chip set apart, anchor lands below the sticky header |
| Settings | Warning and empty states in the old style | Warning, error and empty states in the new style, one clear "Connect ClickUp" action |
| Cookie notice | Could not be dismissed (CSS overrode `hidden`) | Dismisses and stays dismissed |

## Checks run

- Fincile: TypeScript clean, 88 of 88 unit tests, production build, contrast script.
- Browser at 375 px and 1440 px on Vercel previews: no sideways scroll, focus ring on every control, skip link, menu by keyboard.
- PageSpeed on the live site before the redesign: Fincile 99, Subsync 100. The redesigned preview sits behind Vercel
  protection, so PageSpeed measured the Vercel login page instead. JS bundle is unchanged in size, CSS grew 0.75 KB
  gzipped, and two preloaded fonts add about 43 KB.

## Not done here

- The Playwright end-to-end suite needs Chromium, which could not be downloaded in this environment. Run
  `npx playwright test -c e2e` locally before merging.
- A PageSpeed run on the redesigned pages, which needs the site to be public (after going live).
