-- ---------------------------------------------------------------------------
-- 003 — Telegram DM notifications
-- Adds scheduling/opt-out fields for lazy cron-driven notifications.
-- ---------------------------------------------------------------------------

ALTER TABLE users ADD COLUMN next_alert_at INTEGER;
ALTER TABLE users ADD COLUMN alert_reason TEXT;
ALTER TABLE users ADD COLUMN last_dm_sent_at INTEGER;
ALTER TABLE users ADD COLUMN notify_opt_out INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN bot_blocked INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_users_notify_due
  ON users(bot_blocked, notify_opt_out, last_dm_sent_at, next_alert_at);
CREATE INDEX IF NOT EXISTS idx_users_last_seen
  ON users(last_seen_at);
