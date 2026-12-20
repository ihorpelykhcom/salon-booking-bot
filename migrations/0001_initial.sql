PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, duration_min INTEGER NOT NULL CHECK(duration_min > 0),
  price INTEGER NOT NULL CHECK(price >= 0), active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS masters (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS master_services (
  master_id INTEGER NOT NULL REFERENCES masters(id), service_id INTEGER NOT NULL REFERENCES services(id),
  PRIMARY KEY(master_id, service_id)
);
CREATE TABLE IF NOT EXISTS work_hours (
  master_id INTEGER NOT NULL REFERENCES masters(id), weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
  start_min INTEGER NOT NULL, end_min INTEGER NOT NULL, PRIMARY KEY(master_id, weekday)
);
CREATE TABLE IF NOT EXISTS breaks (
  id INTEGER PRIMARY KEY, master_id INTEGER NOT NULL REFERENCES masters(id), weekday INTEGER NOT NULL,
  start_min INTEGER NOT NULL, end_min INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS days_off (
  master_id INTEGER NOT NULL REFERENCES masters(id), date TEXT NOT NULL, PRIMARY KEY(master_id, date)
);
CREATE TABLE IF NOT EXISTS clients (telegram_id TEXT PRIMARY KEY, name TEXT, phone TEXT);
CREATE TABLE IF NOT EXISTS booking_drafts (
  telegram_id TEXT PRIMARY KEY, service_id INTEGER, master_id INTEGER, starts_at TEXT, client_name TEXT, phone TEXT,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY, telegram_id TEXT NOT NULL, master_id INTEGER NOT NULL REFERENCES masters(id),
  service_id INTEGER REFERENCES services(id), service_name TEXT NOT NULL, service_price INTEGER NOT NULL,
  master_name TEXT NOT NULL, starts_at TEXT NOT NULL, ends_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending','confirmed','done','cancelled','no_show')),
  client_name TEXT NOT NULL, client_phone TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  confirmed_by_client_at TEXT
);
CREATE INDEX IF NOT EXISTS appointments_master_time ON appointments(master_id, starts_at, ends_at, status);
CREATE INDEX IF NOT EXISTS appointments_client_time ON appointments(telegram_id, starts_at, status);
