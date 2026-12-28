-- Asoherbs Rewards members database (Cloudflare D1)
-- Production DB: asoherbs-rewards | Preview DB: asoherbs-rewards-staging
-- Binding name in Pages: REWARDS_DB
CREATE TABLE IF NOT EXISTS rewards_config(
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT OR IGNORE INTO rewards_config(key,value) VALUES
  ('founding_window_days','30'),
  ('founding_window_ends','2027-01-27T23:59:59+01:00'),
  ('qualifying_first_order_ngn','46999'),
  ('point_value_ngn','100'),
  ('min_payout_points','100'),
  ('registration_fee_after_founding_ngn','2000');

CREATE TABLE IF NOT EXISTS members(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  referral_code TEXT NOT NULL UNIQUE,
  parent_member_id INTEGER REFERENCES members(id),
  parent_referral_code TEXT,
  is_root INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'registered' CHECK(status IN ('registered','qualified','active','suspended')),
  registration_type TEXT NOT NULL DEFAULT 'founding_free' CHECK(registration_type IN ('root','founding_free','paid')),
  registration_fee_ngn INTEGER NOT NULL DEFAULT 0,
  founding_joined_at TEXT,
  founding_free_until TEXT,
  qualified_at TEXT,
  qualifying_order_ref TEXT,
  bank_name TEXT,
  bank_account_last4 TEXT,
  last_activity_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_members_parent ON members(parent_member_id);
CREATE INDEX IF NOT EXISTS idx_members_created ON members(created_at);

CREATE TABLE IF NOT EXISTS points_ledger(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL REFERENCES members(id),
  source_member_id INTEGER REFERENCES members(id),
  order_ref TEXT,
  kind TEXT NOT NULL CHECK(kind IN ('self_purchase','referral_gen1','referral_gen2','referral_gen3','autoship_self','autoship_referral','payout','expiry','adjustment')),
  points REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','available','paid','expired','reversed')),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  available_at TEXT,
  expires_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ledger_member ON points_ledger(member_id,status);

CREATE TABLE IF NOT EXISTS member_login_codes(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL REFERENCES members(id),
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS member_sessions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL REFERENCES members(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TEXT
);

CREATE TABLE IF NOT EXISTS autoships(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL REFERENCES members(id),
  product_name TEXT NOT NULL,
  packs INTEGER NOT NULL CHECK(packs>=2),
  amount_ngn INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'paused' CHECK(status IN ('active','paused','cancelled')),
  next_charge_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payout_requests(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL REFERENCES members(id),
  points REAL NOT NULL,
  amount_ngn INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_admin' CHECK(status IN ('pending_admin','approved','paid','rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at TEXT
);

-- Asoherbs is the first referrer (root of the tree). Direct joiners sit under Asoherbs.
INSERT OR IGNORE INTO members(full_name,phone,email,referral_code,parent_member_id,parent_referral_code,is_root,status,registration_type,registration_fee_ngn)
VALUES('Asoherbs Nutraceuticals Ltd','+2349067894339','info@asoherbs.com','ASOHERBS',NULL,NULL,1,'active','root',0);
