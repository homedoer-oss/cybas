CREATE TABLE IF NOT EXISTS ad_client_claims (
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  claimed_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, kind)
);
