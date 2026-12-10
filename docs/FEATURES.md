# Website product features

getfincile.com is a standalone product: its own accounts, database, engine, billing and legal pages. It does not
call or depend on the Fincile Shopify app at runtime.

| Feature | Status | Code |
|---|---|---|
| Sign up, log in, log out, sessions | Built | `functions/api/auth/*`, `functions/lib/auth.ts`, `src/pages/web/WebAuth.tsx` |
| CSV reconciliation (Shopify orders + 1 gateway payout file) | Built | `functions/api/runs/index.ts`, `functions/lib/reconciliation.ts` |
| Gateway detection, 12 formats | Built | `functions/lib/gateway-adapters.ts` |
| Audit history, results, exceptions CSV export | Built | `functions/api/runs/[id].ts`, `src/pages/web/WebDashboard.tsx`, `WebRun.tsx` |
| Plans and limits (Free, Starter, Growth, Scale) | Built | `functions/lib/plans.ts` |
| Subscription billing (Dodo Payments) | Built; needs Dodo secrets set | `functions/lib/dodo.ts`, `functions/api/billing/*` |
| Organizations and per-product subscriptions (Payments, CloseChase) | Built, tested locally; not deployed | `functions/lib/org.ts`, `functions/lib/plans.ts` |
| 7-day grace period after a failed renewal | Built, tested locally | `functions/api/billing/webhook.ts` |
| CloseChase: clients, checklists, custom document types (Pro+), collection cycles, statuses, completion, dashboard, audit trail | Built, tested locally; behind `CLOSECHASE_ENABLED` | `functions/api/closechase/*`, `src/pages/web/CloseChase.tsx` |
| CloseChase: signed upload links, client upload page, private R2 files with versions, review, emails, reminders (cron Worker), unsubscribe, bounces, reports and CSV, team members (Firm), client deletion | Built, tested locally; behind `CLOSECHASE_ENABLED`; not deployed | `functions/api/upload/*`, `functions/api/closechase/*`, `functions/api/team/*`, `workers/reminders/`, `src/pages/web/{CloseChase,Public,Account}.tsx` |
| Billing page: plan per product, change plan, cancel, resume, Dodo portal, payment history | Built, tested locally (Dodo calls need real keys) | `functions/api/billing/*`, `src/pages/web/Account.tsx` |
| Password reset, login rate limit | Built, tested locally | `functions/api/auth/reset*.ts`, `functions/api/auth/login.ts` |
| /security page | Built | `src/pages/SecurityPage.tsx` |
| Admin users list | Built | `functions/api/admin/users.ts`, `src/pages/web/WebAdmin.tsx` |
| Request-an-audit service form | Built | `functions/api/send-audit-request.ts`, `src/components/Contact.tsx` |
| Privacy policy and terms | Built | `src/pages/Privacy.tsx`, `src/pages/Terms.tsx` |

CloseChase not public yet: `/closechase` page is built but hidden by `CLOSECHASE_LAUNCHED`. No malware scanning of uploads.

Not built yet: PDF report, live Stripe/PayPal sync, monitoring and alerts, payout monitor, public API and keys,
white-label, dismissing exceptions, email verification. "PDF" exports are browser print to PDF.
