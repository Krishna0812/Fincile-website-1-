-- Fincile WEBSITE database (Cloudflare D1, binding DB). Independent of the Shopify app database.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'starter', 'growth', 'scale')),
  plan_status TEXT NOT NULL DEFAULT 'none',
  accounting_export INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  gateway TEXT NOT NULL,
  total_transactions INTEGER NOT NULL,
  total_issues INTEGER NOT NULL,
  total_loss_cents INTEGER NOT NULL,
  health_score INTEGER NOT NULL,
  report_json TEXT NOT NULL,
  exceptions_json TEXT NOT NULL,
  payouts_json TEXT
);
CREATE INDEX IF NOT EXISTS runs_user_created ON runs (user_id, created_at);

CREATE TABLE IF NOT EXISTS billing_events (
  webhook_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  received_at TEXT NOT NULL
);
