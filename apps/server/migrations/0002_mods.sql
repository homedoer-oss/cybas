CREATE TABLE IF NOT EXISTS user_unit_mods (
  user_id TEXT NOT NULL REFERENCES users(id),
  unit_id TEXT NOT NULL,
  equipped_json TEXT NOT NULL DEFAULT '{}',
  owned_json TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (user_id, unit_id)
);
