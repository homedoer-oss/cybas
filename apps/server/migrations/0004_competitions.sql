CREATE TABLE IF NOT EXISTS competition_scores (
  period_type TEXT NOT NULL,
  period_key TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  score INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (period_type, period_key, user_id)
);

CREATE INDEX IF NOT EXISTS idx_comp_scores_rank
  ON competition_scores(period_type, period_key, score DESC, updated_at ASC);

CREATE TABLE IF NOT EXISTS competition_claims (
  period_type TEXT NOT NULL,
  period_key TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  rank INTEGER NOT NULL,
  cores_reward INTEGER NOT NULL,
  gems_reward INTEGER NOT NULL,
  energy_reward INTEGER NOT NULL,
  claimed_at INTEGER NOT NULL,
  PRIMARY KEY (period_type, period_key, user_id)
);
