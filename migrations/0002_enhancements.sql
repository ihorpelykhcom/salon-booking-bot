ALTER TABLE booking_drafts ADD COLUMN any_master INTEGER NOT NULL DEFAULT 0;
ALTER TABLE booking_drafts ADD COLUMN step TEXT;
ALTER TABLE booking_drafts ADD COLUMN reschedule_appointment_id INTEGER;

ALTER TABLE appointments ADD COLUMN reminder_24h_sent_at TEXT;
ALTER TABLE appointments ADD COLUMN reminder_2h_sent_at TEXT;

CREATE INDEX IF NOT EXISTS appointments_reminders
  ON appointments(status, starts_at, reminder_24h_sent_at, reminder_2h_sent_at);
