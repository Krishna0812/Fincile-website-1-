# Fincile app to website feature-parity checklist

Source: the Shopify app repo (Krishna0812/Fincile-app), README.md and app/ routes. Status is for the website product in this repo.

| App capability (evidence) | Website status | Notes |
|---|---|---|
| CSV reconciliation, orders + gateway file (`app/uploads`, `app/api/uploads`) | Done | `POST /api/runs`, engine copied to `functions/lib/` |
| Gateway auto-detection, 12 normalizers (`lib/gateway-adapters.ts`) | Done | Same copied engine |
| Stored run list and run detail (`app/reports`, `app/reports/[runId]`) | Done | `GET /api/runs`, `GET /api/runs/:id` |
| Exception list and CSV export (`app/exceptions`, `/api/reports/[runId]/exceptions`) | Done (view + CSV) | Client-side CSV download. No dismiss workflow yet |
| Account login / logout (app: Shopify embedded session + admin token) | Done | Website-only accounts, PBKDF2 passwords, D1 sessions |
| Plan limits (app: `lib/entitlements.ts`) | Partial | Website plans: free (1 run/month, 100 rows), paid (unlimited, 10,000 rows) |
| Billing (app: Shopify Billing) | Replaced | Website uses Dodo Payments, not Shopify Billing |
| Admin pages (app: `app/admin/*`) | Partial | Users list only |
| Printable PDF / HTML audit report (`lib/audit-report-pdf.ts`) | Not done | Requires porting pdf-lib code |
| Money trail per order (`lib/order-money-trail.ts`) | Not done | |
| Live Stripe and PayPal sync (`lib/live-sync.ts`) | Not done | Would need per-user gateway key storage |
| Shopify live sync and install | Not applicable | Shopify-only. Stays in the app |
| Monitoring, alerts, webhooks (`lib/monitoring.ts`) | Not done | |
| Payout monitor (`lib/payout-monitor/*`) | Not done | |
| Public REST API v1 and API keys (`app/api/v1`, `lib/api-key.ts`) | Not done | |
| White-label settings (`app/api/settings/white-label`) | Not done | |
| Gateway account registry (`app/api/gateway-accounts`) | Not done | Website uses per-upload gateway detection only |
| GDPR webhooks | Not applicable | Shopify-only |
