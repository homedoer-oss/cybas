CREATE TABLE IF NOT EXISTS clan_daily_quests (
  clan_id TEXT NOT NULL,
  quest_date TEXT NOT NULL,
  quest_id TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (clan_id, quest_date, quest_id)
);

CREATE TABLE IF NOT EXISTS clan_quest_claims (
  user_id TEXT NOT NULL,
  quest_date TEXT NOT NULL,
  quest_id TEXT NOT NULL,
  clan_id TEXT NOT NULL,
  claimed_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, quest_date, quest_id)
);
