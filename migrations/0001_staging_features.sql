-- Asoherbs staging feature migration.
-- SAFE SCOPE: creates only new feature tables and indexes. It does not create,
-- alter, delete, or copy data from the existing orders table.
-- Idempotent: safe to apply more than once to the intended staging database.

CREATE TABLE IF NOT EXISTS order_status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_number TEXT NOT NULL,
  status TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_order_status_history_order_created
  ON order_status_history(order_number, created_at);

CREATE TABLE IF NOT EXISTS order_tracking_tokens (
  order_number TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TEXT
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
  moderated_by TEXT,
  ip_hash TEXT
);
CREATE INDEX IF NOT EXISTS idx_customer_reviews_status_created
  ON customer_reviews(status, created_at);
CREATE INDEX IF NOT EXISTS idx_customer_reviews_ip_created
  ON customer_reviews(ip_hash, created_at);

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
CREATE INDEX IF NOT EXISTS idx_whatsapp_notifications_message
  ON whatsapp_notifications(message_id);

CREATE TABLE IF NOT EXISTS whatsapp_webhook_events (
  event_hash TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  phone_number_id TEXT,
  sender_wa_id TEXT,
  message_id TEXT,
  payload_json TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_whatsapp_webhook_message
  ON whatsapp_webhook_events(message_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_webhook_received
  ON whatsapp_webhook_events(received_at);
