# Reconciliation engine: owned by this website

`csv.ts`, `gateway-adapters.ts`, `reconciliation.ts` and `types.ts` are the website's own engine. They started as a
copy of the Fincile Shopify app's engine, but they are now maintained here only: nothing is synced from or to the
app, and nothing at runtime calls it. Change them like any other website code, and keep
`reconciliation.test.ts` passing.
