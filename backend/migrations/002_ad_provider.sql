-- ---------------------------------------------------------------------------
-- 002 — ad network verification
-- Records which provider (if any) confirmed an ad view and its reward id.
-- Kept in a separate table so the migration is idempotent on concurrent
-- serverless cold starts (ALTER TABLE would not be).
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS ad_verifications (
  session_id    TEXT PRIMARY KEY REFERENCES ad_sessions(id) ON DELETE CASCADE,
  provider      TEXT NOT NULL,
  provider_ref  TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  UNIQUE(provider, provider_ref)
);

CREATE INDEX IF NOT EXISTS idx_ad_verifications_ref
  ON ad_verifications(provider_ref);
