CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  telegram_id INTEGER UNIQUE NOT NULL,
  username TEXT,
  first_name TEXT NOT NULL,
  mmr INTEGER NOT NULL DEFAULT 1000,
  cores INTEGER NOT NULL DEFAULT 0,
  hard_gems INTEGER NOT NULL DEFAULT 0,
  energy INTEGER NOT NULL DEFAULT 5,
  energy_updated_at INTEGER NOT NULL,
  clan_id TEXT,
  vip_until INTEGER NOT NULL DEFAULT 0,
  referred_by TEXT,
  version INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tycoon_state (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  credits_str TEXT NOT NULL DEFAULT '0',
  last_collected_at INTEGER NOT NULL,
  storage_level INTEGER NOT NULL DEFAULT 1,
  boost_mult REAL NOT NULL DEFAULT 1.0,
  boost_until INTEGER NOT NULL DEFAULT 0,
  modules_json TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS user_units (
  user_id TEXT NOT NULL REFERENCES users(id),
  unit_id TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  stars INTEGER NOT NULL DEFAULT 1,
  unlocked INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, unit_id)
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  winner_id TEXT,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS match_players (
  match_id TEXT NOT NULL REFERENCES matches(id),
  user_id TEXT NOT NULL,
  rounds_won INTEGER NOT NULL,
  mmr_delta INTEGER NOT NULL,
  cores_reward INTEGER NOT NULL,
  is_bot INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, user_id)
);

CREATE TABLE IF NOT EXISTS clans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  tag TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  total_mmr INTEGER NOT NULL DEFAULT 0,
  member_count INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_quests (
  user_id TEXT NOT NULL REFERENCES users(id),
  quest_date TEXT NOT NULL,
  quest_id TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  claimed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, quest_date, quest_id)
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  telegram_payment_charge_id TEXT UNIQUE NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  product_id TEXT NOT NULL,
  stars_amount INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_tg ON users(telegram_id);
CREATE INDEX IF NOT EXISTS idx_users_mmr ON users(mmr DESC);
CREATE INDEX IF NOT EXISTS idx_match_players_user ON match_players(user_id);
