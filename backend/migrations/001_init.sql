-- ---------------------------------------------------------------------------
-- Botnet Pets — Turso / libSQL schema (SQLite dialect)
-- All timestamps are Unix epoch seconds (INTEGER, UTC).
-- All economic state is server-authoritative.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS schema_migrations (
  version     TEXT PRIMARY KEY,
  applied_at  INTEGER NOT NULL
);

-- ---------------------------------------------------------------------------
-- Players
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id         TEXT NOT NULL UNIQUE,
  username            TEXT,
  first_name          TEXT,
  last_name           TEXT,
  photo_url           TEXT,
  language_code       TEXT,
  is_premium          INTEGER NOT NULL DEFAULT 0,

  balance             INTEGER NOT NULL DEFAULT 0,   -- spendable Botcoins
  total_mined         INTEGER NOT NULL DEFAULT 0,   -- lifetime Botcoins mined
  weekly_mined        INTEGER NOT NULL DEFAULT 0,
  week_start          TEXT,                          -- ISO date (Monday, UTC)
  xp                  INTEGER NOT NULL DEFAULT 0,
  level               INTEGER NOT NULL DEFAULT 1,
  slots               INTEGER NOT NULL DEFAULT 1,

  referral_code       TEXT NOT NULL UNIQUE,
  referred_by         INTEGER REFERENCES users(id),
  referral_earnings   INTEGER NOT NULL DEFAULT 0,

  wallet_address      TEXT,
  streak_day          INTEGER NOT NULL DEFAULT 0,
  last_claim_date     TEXT,                          -- UTC YYYY-MM-DD

  ad_day              TEXT,
  ad_count            INTEGER NOT NULL DEFAULT 0,
  last_ad_at          INTEGER,

  last_seen_at        INTEGER,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_weekly ON users(weekly_mined DESC);
CREATE INDEX IF NOT EXISTS idx_users_total ON users(total_mined DESC);
CREATE INDEX IF NOT EXISTS idx_users_referrer ON users(referred_by);

-- ---------------------------------------------------------------------------
-- Robots (one row per pulled pet; stasis = rolled but not placed in a slot)
-- status: stasis | awakening | active | mentor
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bots (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  species             TEXT NOT NULL,
  name                TEXT NOT NULL,
  rank                TEXT NOT NULL,                 -- common | uncommon | rare | legendary
  trait_key           TEXT NOT NULL,
  trait_json          TEXT NOT NULL,
  level               INTEGER NOT NULL DEFAULT 1,
  xp                  REAL NOT NULL DEFAULT 0,

  oil                 REAL NOT NULL DEFAULT 100,
  battery             REAL NOT NULL DEFAULT 100,
  maintenance         REAL NOT NULL DEFAULT 100,

  status              TEXT NOT NULL DEFAULT 'stasis',
  slot_index          INTEGER,
  awaken_at           INTEGER,
  ads_speedup         INTEGER NOT NULL DEFAULT 0,
  lifespan_days       INTEGER NOT NULL,
  dies_at             INTEGER,

  pending_coins       REAL NOT NULL DEFAULT 0,       -- fractional carry, never shown
  total_mined         INTEGER NOT NULL DEFAULT 0,
  last_calculated_at  INTEGER,
  activated_at        INTEGER,
  last_care_at        INTEGER,
  retired_at          INTEGER,
  created_at          INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bots_user_status ON bots(user_id, status);
CREATE INDEX IF NOT EXISTS idx_bots_active ON bots(status, last_calculated_at);

-- ---------------------------------------------------------------------------
-- Mentors: retired robots that keep granting a small XP bonus to living bots
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mentors (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  bot_id              INTEGER NOT NULL,
  name                TEXT NOT NULL,
  species             TEXT NOT NULL,
  rank                TEXT NOT NULL,
  level               INTEGER NOT NULL,
  xp_bonus_per_hour   REAL NOT NULL,
  retired_at          INTEGER NOT NULL,
  created_at          INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mentors_user ON mentors(user_id);

-- ---------------------------------------------------------------------------
-- Slots purchased by the player (capacity mirrors users.slots)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_slots (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot_index          INTEGER NOT NULL,
  source              TEXT NOT NULL,                 -- starter | purchase
  acquired_at         INTEGER NOT NULL,
  UNIQUE(user_id, slot_index)
);

-- ---------------------------------------------------------------------------
-- Inventory (care items, machine pieces)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS inventory (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_key            TEXT NOT NULL,
  quantity            INTEGER NOT NULL DEFAULT 0,
  updated_at          INTEGER NOT NULL,
  UNIQUE(user_id, item_key)
);

CREATE INDEX IF NOT EXISTS idx_inventory_user ON inventory(user_id);

-- ---------------------------------------------------------------------------
-- XP boost potions (active timers; one row per purchase)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS xp_boosts (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  boost_key           TEXT NOT NULL,
  multiplier          REAL NOT NULL,
  expires_at          INTEGER NOT NULL,
  created_at          INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_boosts_user ON xp_boosts(user_id, expires_at);

-- ---------------------------------------------------------------------------
-- Daily rewards
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS daily_claims (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  claim_date          TEXT NOT NULL,                 -- UTC YYYY-MM-DD
  streak_day          INTEGER NOT NULL,              -- 1..7
  rewards_json        TEXT NOT NULL,
  doubled             INTEGER NOT NULL DEFAULT 0,
  double_ads_done     INTEGER NOT NULL DEFAULT 0,
  created_at          INTEGER NOT NULL,
  UNIQUE(user_id, claim_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_user ON daily_claims(user_id, claim_date);

-- ---------------------------------------------------------------------------
-- Ad sessions. The server issues a one-time token with a minimum watch time;
-- completing it applies the reward exactly once. Protects against scripts and
-- replay attacks (random token, ownership, min duration, daily caps, cooldown).
-- purpose: awaken | care_unlock | double_daily | generic
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ad_sessions (
  id                  TEXT PRIMARY KEY,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose             TEXT NOT NULL,
  target_key          TEXT,
  min_seconds         INTEGER NOT NULL,
  started_at          INTEGER NOT NULL,
  status              TEXT NOT NULL DEFAULT 'pending', -- pending | completed | expired
  completed_at        INTEGER,
  result_json         TEXT,
  ip                  TEXT
);

CREATE INDEX IF NOT EXISTS idx_ads_user_status ON ad_sessions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_ads_started ON ad_sessions(started_at);

-- Progress counters for multi-ad unlocks (e.g. 2 ads -> small item)
CREATE TABLE IF NOT EXISTS ad_progress (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  progress_key        TEXT NOT NULL,
  progress            INTEGER NOT NULL DEFAULT 0,
  target              INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL,
  UNIQUE(user_id, progress_key)
);

-- Historic record of completed ad views (daily caps / anti-abuse)
CREATE TABLE IF NOT EXISTS ad_events (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day                 TEXT NOT NULL,
  purpose             TEXT NOT NULL,
  completed_at        INTEGER NOT NULL,
  meta_json           TEXT
);

CREATE INDEX IF NOT EXISTS idx_ad_events_user_day ON ad_events(user_id, day);

-- ---------------------------------------------------------------------------
-- Telegram Stars payments
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS star_payments (
  id                        INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id                   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invoice_payload           TEXT NOT NULL UNIQUE,
  product                   TEXT NOT NULL,           -- golden_machine | celestial_machine
  stars                     INTEGER NOT NULL,
  status                    TEXT NOT NULL DEFAULT 'pending', -- pending | paid | failed | refunded
  telegram_payment_charge_id TEXT UNIQUE,
  result_json               TEXT,
  created_at                INTEGER NOT NULL,
  paid_at                   INTEGER
);

CREATE INDEX IF NOT EXISTS idx_star_payments_user ON star_payments(user_id);

-- ---------------------------------------------------------------------------
-- Referrals
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS referrals (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  inviter_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invitee_id          INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  bonus_paid          INTEGER NOT NULL DEFAULT 0,
  commission_total    INTEGER NOT NULL DEFAULT 0,
  created_at          INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_referrals_inviter ON referrals(inviter_id);

-- ---------------------------------------------------------------------------
-- Withdrawals
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS withdrawals (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reference           TEXT NOT NULL UNIQUE,
  amount              INTEGER NOT NULL,              -- Botcoins debited (held)
  fee                 INTEGER NOT NULL,
  net_amount          INTEGER NOT NULL,
  wallet_address      TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  tx_hash             TEXT,
  note                TEXT,
  created_at          INTEGER NOT NULL,
  reviewed_at         INTEGER,
  reviewed_by         TEXT
);

CREATE INDEX IF NOT EXISTS idx_withdrawals_user ON withdrawals(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON withdrawals(status, created_at);

-- ---------------------------------------------------------------------------
-- Ledger (audit trail for every economic movement)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ledger (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind                TEXT NOT NULL,                 -- mining | purchase | reward | ad | ...
  amount              INTEGER NOT NULL,              -- signed Botcoins
  balance_after       INTEGER NOT NULL,
  meta_json           TEXT,
  created_at          INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ledger_user ON ledger(user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Idempotency for money-moving endpoints
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS idempotency_keys (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key                 TEXT NOT NULL,
  endpoint            TEXT NOT NULL,
  response_json       TEXT NOT NULL,
  status_code         INTEGER NOT NULL,
  created_at          INTEGER NOT NULL,
  UNIQUE(user_id, key)
);

CREATE INDEX IF NOT EXISTS idx_idem_created ON idempotency_keys(created_at);
