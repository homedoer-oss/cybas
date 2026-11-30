ALTER TABLE users ADD COLUMN current_season INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN completed_seasons INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN cbb_balance INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN cbb_upgrades_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS season_history (
  season_number INTEGER NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  raw_value INTEGER NOT NULL,
  converted_cbb INTEGER NOT NULL,
  final_mmr INTEGER NOT NULL,
  settled_at INTEGER NOT NULL,
  PRIMARY KEY (season_number, user_id)
);

CREATE TABLE IF NOT EXISTS ton_withdrawals (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  ton_address TEXT NOT NULL,
  cbb_amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ton_withdrawals_user ON ton_withdrawals(user_id, created_at DESC);
