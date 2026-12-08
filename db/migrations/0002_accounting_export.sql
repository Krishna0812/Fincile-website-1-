-- Applied to remote D1 on 2026-12-08. Additive only.
ALTER TABLE users ADD COLUMN accounting_export INTEGER NOT NULL DEFAULT 0;
ALTER TABLE runs ADD COLUMN payouts_json TEXT;
