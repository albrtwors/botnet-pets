# Botnet Pets

A full-stack Telegram Mini App: turn a scrap-metal workshop into a Botcoin mining
operation. Hatch robots from gacha machines, keep their oil, battery and
maintenance alive, invite other riders, and withdraw TON once you reach
**1,000,000 Botcoins**.

- **Frontend** — Next.js 16 (App Router), React 19, TypeScript, Tailwind 4.
  Mobile-first, dark cyber-workshop UI with live client-side interpolation.
- **Backend** — Flask 3, modular services, server-authoritative economy,
  Turso/libSQL storage, Telegram `initData` HMAC validation.
- **Currency** — Botcoins for gameplay; Telegram Stars for premium gacha;
  TON for manual withdrawals.

> The economy is intentionally severe. Production is `0` while any vital is
> below 20, reaches 100% only when all vitals are at 90+, and falls off
> cubically in between. High ranks earn more but decay faster.

---

## Project layout

```
ponzi-bots/
├── backend/
│   ├── app.py                 # Flask app factory, CORS, security headers
│   ├── config.py              # env-driven config + public app config
│   ├── migrations/001_init.sql
│   ├── models/db.py           # libSQL helpers, migrations, startup schema
│   ├── routes/                # auth, me, bots, shop, rewards, ads, social,
│   │                          # stars, withdrawals, admin, webhooks, health
│   ├── security/              # initData HMAC, sessions, rate limits, idempotency
│   ├── services/              # economy, bots, shop, ads, rewards, stars, ...
│   ├── scripts/init_db.py
│   ├── data/botnet.db         # local dev database (created on boot)
│   ├── requirements.txt
│   └── .env.example
└── frontend/
    ├── src/app/               # layout, page, global design system
    ├── src/components/        # Topbar, Navbar, BotCard, sheets, 5 views
    ├── src/lib/               # typed API client, Telegram wrapper, live math
    ├── src/providers/         # Game, Ads and Toast providers
    ├── package.json
    └── .env.example
```

---

## Quick start

### 1. Backend

```bash
cd backend
cp .env.example .env
# Edit .env: SECRET_KEY, SESSION_SECRET, TELEGRAM_BOT_TOKEN, WITHDRAW_ADMIN_KEY
python3 -m venv ../.venv
../.venv/bin/pip install -r requirements.txt
../.venv/bin/flask --app app run --port 5000 --debug
```

The app applies `migrations/001_init.sql` automatically on first boot
(`AUTO_MIGRATE=1`). To initialize manually:

```bash
../.venv/bin/python scripts/init_db.py
```

SQLite file mode is the default (`TURSO_DATABASE_URL=file:backend/data/botnet.db`).
For production use a Turso database plus an auth token; no code changes are
needed.

### 2. Frontend

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open <http://localhost:3000>. With `NEXT_PUBLIC_DEV_AUTH=1` you can test in a
normal browser: the client sends
`X-Telegram-Init-Data: dev:<id>:<username>:<first_name>` and the backend must
also have `ALLOW_DEV_AUTH=1`.

### 3. Production checklist

Backend (Vercel project `botnetpets-back`):

- `FLASK_ENV=production`, `DEBUG=0`.
- `ALLOW_DEV_AUTH=0`, `ADS_SIMULATED=0`, `STARS_SIMULATION_MODE=0`.
- Real ads: `ADS_PROVIDER=adsgram`, `ADS_POSTBACK_SECRET=<long random>`,
  `ADS_REQUIRE_POSTBACK=0` (set `1` once the network's Reward URL is live, so
  only signed postbacks can grant rewards). Keep `ADS_MIN_WATCH_SECONDS`
  between 15 and 30 as a fallback for the client callback.
- Put the exact BotFather token of the bot that opens the Mini App in
  `TELEGRAM_BOT_TOKEN` (no quotes, spaces or trailing newline) and set the
  matching `TELEGRAM_BOT_USERNAME`. A token from a different bot produces
  `Firma initData inválida` for every user.
- Strong `SECRET_KEY` / `SESSION_SECRET` / `WITHDRAW_ADMIN_KEY` /
  `TELEGRAM_WEBHOOK_SECRET`.
- `TURSO_DATABASE_URL=libsql://…` + `TURSO_AUTH_TOKEN`. Vercel's filesystem is
  ephemeral, so never deploy with `file:`.
- `CORS_ORIGINS=https://<frontend-domain>` (HTTPS, no trailing slash).
- Register the Stars webhook with `setWebhook` on
  `https://<api>/api/telegram/webhook` and `secret_token` equal to
  `TELEGRAM_WEBHOOK_SECRET`.
- `AUTO_MIGRATE=1` for the first deploy; `0` if migrations run separately.
- Validate a pulled env file with
  `python scripts/check_env.py --target backend --file .env.production`.

Frontend (Vercel project `botnet-pets`):

- `NEXT_PUBLIC_API_URL=https://<api-domain>` (origin only, no `/api`).
- `NEXT_PUBLIC_DEV_AUTH=0`, `NEXT_PUBLIC_APP_URL=https://<frontend-domain>`.
- `NEXT_PUBLIC_ADSGRAM_BLOCK_ID=<block id>` from the Adsgram publisher panel,
  `NEXT_PUBLIC_ADS_SIMULATED=0`, `NEXT_PUBLIC_ADS_DEBUG=0`.
- `NEXT_PUBLIC_*` values are inlined at build time: change them in Vercel and
  redeploy. Restarting the deployment does not pick them up.
- TonConnect uses `/tonconnect-manifest.json`, served by the frontend itself
  (`src/app/tonconnect-manifest.json/route.ts`). No extra env var is required;
  the deployment must be HTTPS so wallets accept the manifest.

Telegram / BotFather:

- The Mini App URL (Menu Button or `/newapp`) must be the frontend HTTPS URL.
- Open the Mini App from the **same bot** whose token the backend uses.
- For Stars, enable payments for that bot and register the webhook above.
- `initData` is empty when a Mini App is opened from a keyboard button or inline
  mode; use a Menu Button or a `t.me/<bot>/<app>` direct link instead.

#### Troubleshooting `Firma initData inválida`

`backend/security/initdata.py` rebuilds Telegram's `data-check-string` with
**every received field except `hash`**. Since Bot API 8.0, `initData` also
contains a `signature` field (an Ed25519 value used by third-party checks); it
must stay in the HMAC string. Removing it rejects every modern Telegram client.
This was the cause of the Vercel incident.

If the error persists after redeploying, the deployed `TELEGRAM_BOT_TOKEN`
belongs to another bot or contains quotes/whitespace. `GET /api/health` now
reports the safe diagnostics `telegram.bot_id`, `telegram.bot_username` and
`telegram.token_format_ok` (never the token). Compare `bot_id` with
`https://api.telegram.org/bot<token>/getMe`. The health `version` is `1.0.2`
when the signature fix is live.

A quick non-destructive production check: mint an **expired** initData with the
bot token and send it to `/api/auth/telegram`. An expired payload must return
`expired_initdata`; if it returns `invalid_signature`, the deployed code is
still stripping `signature` (or the token is wrong). Expired payloads never
touch the database.


---

## Game rules

### Vitals and production

| Vital | Small | Medium | Full |
| --- | --- | --- | --- |
| Oil / Battery / Maintenance | +20% · 240 BC · 2 ads | +50% · 620 BC · 4 ads | +100% · 1,350 BC · no ads |

- Any vital `< 20` → production **0**.
- All vitals `>= 90` → production factor **1**.
- In between → cubic ramp per vital, multiplied together.
- All three at ~100% → **+10% pristine bonus**.
- Decay is continuous, server-side, and rank-dependent.

### Ranks and machines

| Rank | Base rate | Lifespan | Decay oil/battery/maintenance per hour |
| --- | --- | --- | --- |
| Common | 42 BC/h | 30 d | 1.0 / 1.2 / 0.7 |
| Uncommon | 72 BC/h | 45 d | 1.2 / 1.4 / 0.8 |
| Rare | 125 BC/h | 60 d | 1.4 / 1.7 / 1.0 |
| Legendary | 210 BC/h | 90 d | 1.7 / 2.0 / 1.2 |

Each robot rolls a random trait that modifies production, XP or decay.

- **Normal machine** — 90% Common / 10% Uncommon. Free emergency roll only when
  the player has zero living robots. Three day-7 pieces craft a guaranteed
  Uncommon.
- **Golden machine** — 1,000 Stars · 70% Rare / 30% Legendary.
- **Celestial machine** — 3,000 Stars · 100% Legendary.

Every rolled robot starts in `stasis`. Activating it consumes a slot and
starts a **24 h awakening**. The timer can be shortened with Botcoins
(300 BC per remaining hour) or one hour per ad, up to **12 ads**.

### Slots, XP and mentors

Slots cost 20k, 60k, 150k, 300k and 600k BC (max 6). XP boosts multiply XP
only (x1.5 / x2 / x2.5 for 1 / 2 / 3 hours) and never Botcoin production.
When a robot's lifespan ends it becomes a **mentor**, granting passive XP/h to
the fleet, capped at +20 XP/h.

### Daily rewards and referrals

- 7-day UTC cycle; day 7 always drops a machine piece.
- The daily reward can be doubled once per day by completing 3 ads.
- Inviter earns 1,000 BC when the invitee activates their first robot, 5% of
  everything that invitee mines forever, and +2% production per referral
  (cap +20%).

### Withdrawals

Withdrawals unlock at **1,000,000 BC**. Requests are manual:

1. Player connects a TON wallet with TonConnect (or pastes an address) and
   requests an amount ≥ the minimum. The same sheet also allows changing or
   unlinking the address.
2. The amount is debited immediately (prevents double spending).
3. An admin approves or rejects via `/api/admin/withdrawals/...`.
4. Rejection refunds the full amount; approval stores the tx hash.
5. A configurable **5% fee** is applied; TON output is shown as an estimate.

The frontend serves `/tonconnect-manifest.json` dynamically from
`src/app/tonconnect-manifest.json/route.ts` and uses the `TonConnect` dark
modal (with its QR) plus an address QR for verification.

### First robot and naming

- The first robot a player activates starts mining **immediately**; later
  activations keep the 24 h awakening (and the −1 h per rewarded ad).
- New robots receive a generated default name and the client asks for a custom
  name (2–20 characters) via `POST /api/bots/<id>/rename`. Keeping the default
  is always allowed.

---

## API

All protected routes require:

```
Authorization: Bearer <session token>
X-Telegram-Init-Data: <raw Telegram initData>
```

Mutating routes also accept an `Idempotency-Key`; replays return the stored
response. Timestamps are Unix epoch seconds (UTC).

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/auth/telegram` | Validate initData, upsert user, issue session |
| `GET` | `/api/config` | Public game config (no auth) |
| `GET` | `/api/health` | Liveness/DB check |
| `GET` | `/api/me` | Full player snapshot, bots, daily, referrals, config |
| `GET` | `/api/bots` | Bot list snapshot |
| `POST` | `/api/bots/free-roll` | Emergency Normal roll (only with zero living bots) |
| `POST` | `/api/bots/<id>/activate` | Consume slot; first activation mines instantly, later ones begin 24 h awakening |
| `POST` | `/api/bots/<id>/use-item` | Apply an inventory care item |
| `POST` | `/api/bots/<id>/rename` | Rename (2–20 chars) |
| `POST` | `/api/bots/<id>/awaken/speedup` | Finish awakening with Botcoins |
| `GET` | `/api/shop` | Shop catalog + inventory + snapshot |
| `POST` | `/api/shop/care/<item>` | Buy care item |
| `POST` | `/api/shop/boost/<boost>` | Buy XP boost |
| `POST` | `/api/shop/slot` | Buy next workshop slot |
| `POST` | `/api/shop/craft-normal` | Craft a Normal robot from 3 pieces |
| `GET` | `/api/rewards` | Daily state |
| `POST` | `/api/rewards/daily/claim` | Claim today's reward |
| `POST` | `/api/ads/start` | Issue one-time ad session |
| `POST` | `/api/ads/complete` | Verify watch time and grant effect |
| `GET` | `/api/ads/sessions/<token>` | Poll a session while a postback confirms it |
| `GET` | `/api/ads/postback` | Ad network reward URL (`secret` + `userid`) |
| `GET` | `/api/social` | Referral summary + weekly/global boards |
| `GET` | `/api/leaderboards` | Boards only |
| `POST` | `/api/stars/invoice` | Create Stars invoice (`golden_machine` / `celestial_machine`) |
| `POST` | `/api/stars/dev/pay` | Simulated payment (dev only) |
| `GET` | `/api/stars/payments` | Payment history |
| `POST` | `/api/profile/wallet` | Save TON address |
| `DELETE` | `/api/profile/wallet` | Unlink TON address |
| `GET` | `/api/withdrawals` | Withdrawal history |
| `POST` | `/api/withdrawals` | Request withdrawal |
| `GET` | `/api/admin/withdrawals?status=pending` | Admin queue (`X-Admin-Key`) |
| `POST` | `/api/admin/withdrawals/<id>/review` | Approve/reject (`X-Admin-Key`) |
| `POST` | `/api/telegram/webhook` | Stars webhook (`X-Telegram-Bot-Api-Secret-Token`) |

### Ad flow (real network)

1. Client calls `/api/ads/start` with `purpose` (`awaken`, `care_unlock`,
   `double_daily`) and `target`.
2. Server returns a one-time `session_token`, minimum watch time and expiry.
3. Client plays the rewarded video with the Adsgram SDK
   (`NEXT_PUBLIC_ADSGRAM_BLOCK_ID`) and calls `/api/ads/complete` only when the
   SDK resolves. Skipped/failed ads never call `complete`.
4. Server enforces minimum time, 900 s expiry, daily cap and cooldown, marks
   the session complete **before** applying the reward, and returns the new
   `me` snapshot.

With `ADS_POSTBACK_SECRET` set, configure the network's **Reward URL** as:

```
https://<api>/api/ads/postback?secret=<ADS_POSTBACK_SECRET>&userid=[userId]
```

Adsgram replaces `[userId]` with the Telegram id and also sends a reward id.
The endpoint is idempotent (`ad_sessions.provider_ref`), matches the latest
pending session inside `ADS_POSTBACK_MAX_AGE`, and is authoritative for the
watch duration. Set `ADS_REQUIRE_POSTBACK=1` to ignore client callbacks and
grant only after a signed postback; the Mini App then polls
`/api/ads/sessions/<token>` while it waits.

`ADS_SIMULATED=1` and `NEXT_PUBLIC_ADS_SIMULATED=1` are development-only: they
grant after a client timer and must never be enabled in production.

### Monetization readiness

- **Ads** — real rewarded video + server-issued sessions + optional signed
  postback. Still required: create the Adsgram platform/block, pass moderation,
  and set the Reward URL/secret. Payouts depend on Adsgram's minimum traffic.
- **Stars** — the code is complete (`createInvoiceLink` → `pre_checkout_query` →
  `successful_payment` webhook → stasis robot). Required: enable payments in
  BotFather, register the webhook with `TELEGRAM_WEBHOOK_SECRET`, keep
  `STARS_SIMULATION_MODE=0`, and test with a real Telegram account. Stars are
  Telegram's in-app currency; there is no external payment provider to connect.
- **TON withdrawals** — TonConnect wallet linking (Telegram + QR modal) and
  manual admin review are implemented. Payouts are still operator-created;
  automated on-chain payouts require a treasury hot wallet with a payout
  worker/API key, ownership proof if you need to enforce it, compliance and
  limits. Until then, approval only records a `tx_hash` that an operator
  creates manually.

### Stars flow

1. `/api/stars/invoice` creates a pending `star_payments` row and returns a
   Telegram invoice link (or a simulated invoice when
   `STARS_SIMULATION_MODE=1`).
2. Telegram calls `/api/telegram/webhook`. The server validates the secret
   header, marks the payment paid, and grants a stasis robot from the requested
   machine.
3. The frontend refreshes `/api/me` after checkout.

---

## Security notes

- Every protected request re-validates the Telegram `initData` HMAC-SHA256
  signature, `auth_date` freshness and bot token.
- Session tokens are signed, expiring bearer tokens; the session row enables
  revocation.
- Rate limits cover auth, ads, daily claims, shop actions and withdrawals.
- Idempotency keys prevent duplicate purchases/claims on retries.
- The server never trusts client balances, rates or timers; it returns a
  snapshot plus rates, and the UI only interpolates visually.
- The local DB driver uses a per-user in-process lock plus conditional
  `UPDATE ... WHERE` statements. This is safe for a single Flask process.
  For multiple workers, move locks/idempotency to Redis and use Turso
  transactions or a dedicated economy queue.

---

## Useful commands

```bash
# backend syntax check
.venv/bin/python -m compileall backend

# frontend lint + production build
cd frontend && npm run lint && npm run build

# production API (single worker: the economy lock is in-process)
cd backend && ../.venv/bin/gunicorn -w 1 -b 0.0.0.0:5000 'app:app'

# reset local dev database
rm -f backend/data/botnet.db*
cd backend && ../.venv/bin/python scripts/init_db.py
```

Admin review example:

```bash
curl -X POST http://localhost:5000/api/admin/withdrawals/1/review \
  -H 'X-Admin-Key: dev-admin-key' \
  -H 'Content-Type: application/json' \
  -d '{"action":"approve","tx_hash":"EQ...","note":"paid"}'
```
