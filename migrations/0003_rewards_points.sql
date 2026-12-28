-- Automatic points from paid orders. Applied at runtime by ensurePointsSchema too.
CREATE TABLE IF NOT EXISTS reward_order_links(order_number TEXT PRIMARY KEY,paystack_reference TEXT,member_id INTEGER,referral_code TEXT,source TEXT,autoship_id INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS reward_orders(order_number TEXT PRIMARY KEY,paystack_reference TEXT,member_id INTEGER,amount_ngn REAL NOT NULL,status TEXT NOT NULL DEFAULT 'pending_delivery',is_first_qualifying INTEGER NOT NULL DEFAULT 0,is_autoship INTEGER NOT NULL DEFAULT 0,hold_reason TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,released_at TEXT);
-- points_ledger.dedupe_key unique, payout bank columns added idempotently in code.
