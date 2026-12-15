-- Fincile WEBSITE database (Cloudflare D1, binding DB). Independent of the Shopify app database.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'starter', 'growth', 'scale')),
  plan_status TEXT NOT NULL DEFAULT 'none',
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
  exceptions_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS runs_user_created ON runs (user_id, created_at);

CREATE TABLE IF NOT EXISTS billing_events (
  webhook_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  received_at TEXT NOT NULL
);

-- ===== Multi-product platform (2026-12). Additive only: safe to re-run on production. =====
-- One organization per user for now; team members come with the Firm plan.
CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('owner', 'admin', 'member')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (org_id, user_id)
);
CREATE INDEX IF NOT EXISTS memberships_user ON memberships (user_id);

-- One row per organization and product. Payments falls back to users.plan when no row exists.
CREATE TABLE IF NOT EXISTS subscriptions (
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  product TEXT NOT NULL CHECK (product IN ('payments', 'closechase')),
  plan TEXT NOT NULL,
  status TEXT NOT NULL,
  dodo_subscription_id TEXT,
  dodo_customer_id TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  grace_until TEXT,
  updated_at TEXT NOT NULL,
  -- Time of the last Dodo event applied, so a late, older event cannot undo a newer one.
  last_event_at TEXT,
  PRIMARY KEY (org_id, product)
);

-- ===== CloseChase. Every row carries org_id; every query filters by it. =====
CREATE TABLE IF NOT EXISTS cc_clients (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact_name TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  schedule TEXT NOT NULL DEFAULT 'monthly' CHECK (schedule IN ('monthly', 'quarterly', 'none')),
  archived_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS cc_clients_org ON cc_clients (org_id, archived_at);

-- Custom document types. Built-in types live in functions/lib/closechase.ts.
CREATE TABLE IF NOT EXISTS cc_document_types (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (org_id, name)
);

-- A client's checklist: the document types requested every cycle.
CREATE TABLE IF NOT EXISTS cc_client_requirements (
  client_id TEXT NOT NULL REFERENCES cc_clients(id) ON DELETE CASCADE,
  org_id TEXT NOT NULL,
  doc_type_id TEXT NOT NULL,
  PRIMARY KEY (client_id, doc_type_id)
);

CREATE TABLE IF NOT EXISTS cc_cycles (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL REFERENCES cc_clients(id) ON DELETE CASCADE,
  period TEXT NOT NULL,
  due_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'complete')),
  created_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE (client_id, period)
);
CREATE INDEX IF NOT EXISTS cc_cycles_org ON cc_cycles (org_id, period);

CREATE TABLE IF NOT EXISTS cc_requests (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  cycle_id TEXT NOT NULL REFERENCES cc_cycles(id) ON DELETE CASCADE,
  doc_type_id TEXT NOT NULL,
  doc_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_requested'
    CHECK (status IN ('not_requested', 'requested', 'received', 'under_review', 'accepted', 'rejected', 'missing')),
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  UNIQUE (cycle_id, doc_type_id)
);
CREATE INDEX IF NOT EXISTS cc_requests_cycle ON cc_requests (org_id, cycle_id);

-- Activity feed and audit trail.
CREATE TABLE IF NOT EXISTS cc_events (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_id TEXT,
  cycle_id TEXT,
  request_id TEXT,
  actor_user_id TEXT,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS cc_events_org ON cc_events (org_id, created_at);

-- Client upload links. The token is never stored: it is id + HMAC(UPLOAD_LINK_SECRET, id), checked on every use.
CREATE TABLE IF NOT EXISTS cc_upload_links (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  cycle_id TEXT NOT NULL REFERENCES cc_cycles(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS cc_upload_links_cycle ON cc_upload_links (org_id, cycle_id);

-- Uploaded files live in the private R2 bucket (binding DOCS). Every file starts quarantined: it is not scanned.
CREATE TABLE IF NOT EXISTS cc_files (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  cycle_id TEXT NOT NULL REFERENCES cc_cycles(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL REFERENCES cc_requests(id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  version INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('client', 'staff')),
  uploaded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS cc_files_request ON cc_files (org_id, request_id);

-- Fixed-window rate limit counters (upload links, login).
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (key, window_start)
);

-- Reminder schedule per client. No row means the default schedule.
CREATE TABLE IF NOT EXISTS cc_reminder_settings (
  client_id TEXT PRIMARY KEY REFERENCES cc_clients(id) ON DELETE CASCADE,
  org_id TEXT NOT NULL,
  days TEXT NOT NULL,
  paused INTEGER NOT NULL DEFAULT 0
);

-- One row per email. The unique key is claimed before sending, so a reminder is never sent twice.
CREATE TABLE IF NOT EXISTS cc_email_log (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  cycle_id TEXT NOT NULL REFERENCES cc_cycles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  day INTEGER NOT NULL,
  to_email TEXT NOT NULL,
  provider_id TEXT,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (cycle_id, kind, day)
);
CREATE INDEX IF NOT EXISTS cc_email_log_provider ON cc_email_log (provider_id);

-- Addresses that bounced, complained or opted out. No CloseChase email goes to them.
CREATE TABLE IF NOT EXISTS cc_email_suppressions (
  org_id TEXT NOT NULL,
  email TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (org_id, email)
);

-- Payment and refund history from Dodo webhooks.
CREATE TABLE IF NOT EXISTS billing_payments (
  id TEXT PRIMARY KEY,
  org_id TEXT,
  product TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('payment', 'refund')),
  status TEXT NOT NULL,
  amount_cents INTEGER,
  currency TEXT,
  dodo_subscription_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS billing_payments_org ON billing_payments (org_id, created_at);

-- Team invites (CloseChase Firm). Token is id + HMAC, same as upload links.
CREATE TABLE IF NOT EXISTS team_invites (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  invited_by TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS team_invites_org ON team_invites (org_id);

-- Password reset requests. Token is id + HMAC; one use, one hour.
CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

-- Sign-ups waiting for their email link. A user with a row here can't sign in. Accounts made before
-- this table existed have no row, so they stay confirmed.
CREATE TABLE IF NOT EXISTS unconfirmed_users (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

-- One-time "confirm your email" links. password_hash is the one chosen with this link.
CREATE TABLE IF NOT EXISTS email_checks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL,
  next_path TEXT NOT NULL DEFAULT '/app',
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_email_checks_user ON email_checks(user_id);

-- Google accounts linked to users (sub is Google's stable account id).
CREATE TABLE IF NOT EXISTS google_logins (
  sub TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

-- ===== Billing v2 (2026-12). Additive only. =====
-- Dates Dodo reports for a subscription: when the paid period (or trial) ends.
-- Kept beside subscriptions so that table needs no ALTER.
CREATE TABLE IF NOT EXISTS billing_periods (
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  product TEXT NOT NULL CHECK (product IN ('payments', 'closechase')),
  current_period_end TEXT,
  trial_ends_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (org_id, product)
);

-- Webhooks we could not apply (no matching account, unknown product, or an error).
-- Each one emails an alert once; resolved_at is set when someone has dealt with it.
CREATE TABLE IF NOT EXISTS billing_webhook_failures (
  webhook_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  reason TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  attempts INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_attempt_at TEXT NOT NULL,
  resolved_at TEXT
);
