-- Migration 0008: New player onboarding tutorial quest progress
CREATE TABLE IF NOT EXISTS user_tutorial (
  user_id TEXT PRIMARY KEY,
  claimed_steps_json TEXT NOT NULL DEFAULT '[]',
  dismissed INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);
