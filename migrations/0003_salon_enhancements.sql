CREATE TABLE IF NOT EXISTS salon_waitlist (
  id INTEGER PRIMARY KEY,
  telegram_id TEXT NOT NULL,
  service_id INTEGER NOT NULL REFERENCES services(id),
  master_id INTEGER REFERENCES masters(id),
  date_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','notified','cancelled')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notified_at TEXT
);
CREATE INDEX IF NOT EXISTS salon_waitlist_lookup
  ON salon_waitlist(service_id, date_key, status);
CREATE UNIQUE INDEX IF NOT EXISTS salon_waitlist_unique_active
  ON salon_waitlist(telegram_id, service_id, date_key)
  WHERE status = 'waiting';

CREATE TABLE IF NOT EXISTS salon_reviews (
  id INTEGER PRIMARY KEY,
  appointment_id INTEGER NOT NULL UNIQUE REFERENCES appointments(id),
  telegram_id TEXT NOT NULL,
  master_id INTEGER NOT NULL REFERENCES masters(id),
  service_id INTEGER REFERENCES services(id),
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS salon_reviews_master
  ON salon_reviews(master_id);

ALTER TABLE clients ADD COLUMN notes TEXT;
