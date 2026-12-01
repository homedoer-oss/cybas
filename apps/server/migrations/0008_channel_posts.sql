-- Migration 0008: dedupe log for automatic Telegram channel posts
CREATE TABLE IF NOT EXISTS channel_posts (
  post_key TEXT PRIMARY KEY,
  posted_at INTEGER NOT NULL,
  message_id INTEGER
);
