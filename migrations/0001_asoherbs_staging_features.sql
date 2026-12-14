-- Asoherbs staging schema extension. Safe to apply to the empty staging DB
-- after the existing orders and whatsapp_webhook_events tables have been created.
-- All statements are idempotent. No production data is copied or modified.

CREATE TABLE IF NOT EXISTS whatsapp_notifications (
  ref TEXT NOT NULL,
  kind TEXT NOT NULL,
  phone TEXT,
  status TEXT NOT NULL,
  message_id TEXT,
  error TEXT,
  error_code TEXT,
  status_timestamp INTEGER,
  sent_at TEXT,
  delivered_at TEXT,
  read_at TEXT,
  failed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (ref, kind)
);

CREATE TABLE IF NOT EXISTS order_delivery_details (
  order_number TEXT PRIMARY KEY,
  delivery_method TEXT,
  delivery_company TEXT,
  tracking_number TEXT,
  transport_park TEXT,
  driver_name TEXT,
  driver_phone TEXT,
  delivery_time TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS order_tracking_tokens (
  order_number TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS customer_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_name TEXT NOT NULL,
  product_name TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  review_text TEXT NOT NULL,
  photo_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  moderated_at TEXT,
  moderated_by TEXT
);

CREATE TABLE IF NOT EXISTS order_status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_number TEXT NOT NULL,
  status TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_notifications_message_id ON whatsapp_notifications(message_id);
CREATE INDEX IF NOT EXISTS idx_order_status_history_order_number ON order_status_history(order_number, created_at);
CREATE INDEX IF NOT EXISTS idx_customer_reviews_status_created ON customer_reviews(status, created_at);
