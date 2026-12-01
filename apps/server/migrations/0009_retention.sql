CREATE TABLE IF NOT EXISTS user_daily_checkin (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  streak INTEGER NOT NULL DEFAULT 0,
  last_claim_date TEXT,
  total_claims INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  notify_offline INTEGER NOT NULL DEFAULT 1,
  last_offline_notified_at INTEGER NOT NULL DEFAULT 0
);
