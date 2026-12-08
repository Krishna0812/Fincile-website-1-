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
| Admin users list | Built | `functions/api/admin/users.ts`, `src/pages/web/WebAdmin.tsx` |
| Request-an-audit service form | Built | `functions/api/send-audit-request.ts`, `src/components/Contact.tsx` |
| QuickBooks and Xero payout journal export (add-on) | Built | `functions/lib/accounting-export.ts`, `functions/api/runs/[id]/export.ts`, `src/pages/web/AccountingExport.tsx` |
| Privacy policy and terms | Built | `src/pages/Privacy.tsx`, `src/pages/Terms.tsx` |

Not built yet: PDF report, live Stripe/PayPal sync, monitoring and alerts, payout monitor, public API and keys,
white-label, dismissing exceptions, password reset, email verification, self-serve plan change or cancel.
