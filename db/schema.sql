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
  grace_until TEXT,
  updated_at TEXT NOT NULL,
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
