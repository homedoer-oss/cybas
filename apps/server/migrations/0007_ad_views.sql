-- Migration 0007: AdsGram rewarded-ad view counters (per user, per UTC day, per placement)
CREATE TABLE IF NOT EXISTS ad_views (
  user_id TEXT NOT NULL,
  view_date TEXT NOT NULL,
  kind TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, view_date, kind)
);
