"""Static game content and economy tuning.

Everything here is server-side. The client receives a sanitized copy so it can
render and interpolate, but it can never change balances, odds or timers.
"""
from __future__ import annotations

from copy import deepcopy

# ---------------------------------------------------------------------------
# Ranks
# ---------------------------------------------------------------------------
# base_rate          Botcoins per hour at 100% (all 3 stats >= 90)
# decay              stat points lost per hour (oil, battery, maintenance)
# lifespan_days      active days before the bot ascends to mentor
# xp_per_hour        passive XP gained while active
# mentor_xp          XP/hour gifted by this bot after retirement
RANKS: dict[str, dict] = {
    "common": {
        "key": "common",
        "label": "Común",
        "tier": 0,
        "base_rate": 42.0,
        "lifespan_days": 30,
        "xp_per_hour": 5.0,
        "mentor_xp": 1.0,
        "decay": {"oil": 1.0, "battery": 1.2, "maintenance": 0.7},
        "color": "#9aa7b2",
        "glow": "rgba(154,167,178,.35)",
    },
    "uncommon": {
        "key": "uncommon",
        "label": "Poco Común",
        "tier": 1,
        "base_rate": 72.0,
        "lifespan_days": 45,
        "xp_per_hour": 7.5,
        "mentor_xp": 1.6,
        "decay": {"oil": 1.2, "battery": 1.4, "maintenance": 0.8},
        "color": "#47e08b",
        "glow": "rgba(71,224,139,.35)",
    },
    "rare": {
        "key": "rare",
        "label": "Raro",
        "tier": 2,
        "base_rate": 125.0,
        "lifespan_days": 60,
        "xp_per_hour": 10.5,
        "mentor_xp": 2.4,
        "decay": {"oil": 1.4, "battery": 1.7, "maintenance": 1.0},
        "color": "#3da5ff",
        "glow": "rgba(61,165,255,.4)",
    },
    "legendary": {
        "key": "legendary",
        "label": "Legendario",
        "tier": 3,
        "base_rate": 210.0,
        "lifespan_days": 90,
        "xp_per_hour": 15.0,
        "mentor_xp": 3.6,
        "decay": {"oil": 1.7, "battery": 2.0, "maintenance": 1.2},
        "color": "#ffb020",
        "glow": "rgba(255,176,32,.45)",
    },
}

RANK_ORDER = ["common", "uncommon", "rare", "legendary"]

STATS = ["oil", "battery", "maintenance"]
STAT_LABELS = {
    "oil": {"label": "Aceite", "short": "ACE", "color": "#ffb020"},
    "battery": {"label": "Batería", "short": "BAT", "color": "#3df0ff"},
    "maintenance": {"label": "Mantenimiento", "short": "MNT", "color": "#b6ff2e"},
}

CRITICAL_THRESHOLD = 20.0
OPTIMAL_THRESHOLD = 90.0
PRISTINE_BONUS = 1.10  # all 3 stats at 100

# ---------------------------------------------------------------------------
# Traits (one random trait per bot, tied to its rank)
# ---------------------------------------------------------------------------
TRAITS: dict[str, list[dict]] = {
    "common": [
        {
            "key": "scrapper",
            "name": "Chatarrero",
            "description": "+12% Botcoins, pero la batería se agota un 25% más rápido.",
            "production_mult": 1.12,
            "drain": {"oil": 1.0, "battery": 1.25, "maintenance": 1.0},
            "xp_mult": 1.0,
        },
        {
            "key": "rusty",
            "name": "Oxidado",
            "description": "+8% XP, pero el aceite se consume un 30% más rápido.",
            "production_mult": 0.96,
            "drain": {"oil": 1.30, "battery": 1.0, "maintenance": 1.0},
            "xp_mult": 1.08,
        },
        {
            "key": "calm",
            "name": "Tranquilo",
            "description": "Todos los cuidados duran un 15% más, pero rinde un 6% menos.",
            "production_mult": 0.94,
            "drain": {"oil": 0.85, "battery": 0.85, "maintenance": 0.85},
            "xp_mult": 1.0,
        },
    ],
    "uncommon": [
        {
            "key": "charged",
            "name": "Electrificado",
            "description": "+18% Botcoins, pero consume un 30% más de batería.",
            "production_mult": 1.18,
            "drain": {"oil": 1.0, "battery": 1.30, "maintenance": 1.0},
            "xp_mult": 1.0,
        },
        {
            "key": "recycler",
            "name": "Reciclador",
            "description": "+10% Botcoins y un 20% menos de mantenimiento.",
            "production_mult": 1.10,
            "drain": {"oil": 1.0, "battery": 1.0, "maintenance": 0.80},
            "xp_mult": 1.0,
        },
        {
            "key": "restless",
            "name": "Inquieto",
            "description": "+25% XP, pero el aceite se consume un 20% más rápido.",
            "production_mult": 0.98,
            "drain": {"oil": 1.20, "battery": 1.0, "maintenance": 1.0},
            "xp_mult": 1.25,
        },
    ],
    "rare": [
        {
            "key": "unstable_core",
            "name": "Núcleo inestable",
            "description": "+30% Botcoins, pero la batería cae un 35% más rápido.",
            "production_mult": 1.30,
            "drain": {"oil": 1.0, "battery": 1.35, "maintenance": 1.0},
            "xp_mult": 1.0,
        },
        {
            "key": "automaton",
            "name": "Autómata",
            "description": "Todos los cuidados duran un 18% más.",
            "production_mult": 1.02,
            "drain": {"oil": 0.82, "battery": 0.82, "maintenance": 0.82},
            "xp_mult": 1.0,
        },
        {
            "key": "sage",
            "name": "Sabio",
            "description": "+35% XP, pero rinde un 8% menos de Botcoins.",
            "production_mult": 0.92,
            "drain": {"oil": 1.0, "battery": 1.0, "maintenance": 1.0},
            "xp_mult": 1.35,
        },
    ],
    "legendary": [
        {
            "key": "devourer",
            "name": "Devorador",
            "description": "+40% Botcoins, pero el aceite se consume un 40% más rápido.",
            "production_mult": 1.40,
            "drain": {"oil": 1.40, "battery": 1.0, "maintenance": 1.0},
            "xp_mult": 1.0,
        },
        {
            "key": "quantum",
            "name": "Cuántico",
            "description": "+20% Botcoins, 25% menos batería, 10% más mantenimiento.",
            "production_mult": 1.20,
            "drain": {"oil": 1.0, "battery": 0.75, "maintenance": 1.10},
            "xp_mult": 1.0,
        },
        {
            "key": "oracle",
            "name": "Oráculo",
            "description": "+50% XP, pero rinde un 12% menos y ensucia más.",
            "production_mult": 0.88,
            "drain": {"oil": 1.0, "battery": 1.0, "maintenance": 1.15},
            "xp_mult": 1.50,
        },
    ],
}

# ---------------------------------------------------------------------------
# Species: purely visual on the client, but stored for stable identity
# ---------------------------------------------------------------------------
SPECIES: list[dict] = [
    {"key": "chispa", "name": "Chispa", "body": 0, "accent": "#b6ff2e"},
    {"key": "oxido", "name": "Óxido", "body": 1, "accent": "#ff8a3d"},
    {"key": "tuerca", "name": "Tuerca", "body": 2, "accent": "#3df0ff"},
    {"key": "volt", "name": "Volt", "body": 3, "accent": "#c084fc"},
    {"key": "carbon", "name": "Carbón", "body": 4, "accent": "#94a3b8"},
    {"key": "pixel", "name": "Píxel", "body": 5, "accent": "#ff4f9a"},
    {"key": "servo", "name": "Servo", "body": 6, "accent": "#47e08b"},
    {"key": "fusion", "name": "Fusión", "body": 7, "accent": "#ffb020"},
    {"key": "neon", "name": "Neón", "body": 8, "accent": "#22d3ee"},
    {"key": "grillo", "name": "Grillo", "body": 9, "accent": "#a3e635"},
    {"key": "yunque", "name": "Yunque", "body": 10, "accent": "#fb7185"},
    {"key": "prisma", "name": "Prisma", "body": 11, "accent": "#818cf8"},
]

# ---------------------------------------------------------------------------
# Care items
# ---------------------------------------------------------------------------
CARE_ITEMS: dict[str, dict] = {}
for stat in STATS:
    CARE_ITEMS[f"{stat}_small"] = {
        "key": f"{stat}_small",
        "stat": stat,
        "restore": 20.0,
        "price": 240,
        "label": f"{STAT_LABELS[stat]['label']} +20%",
        "size": "small",
        "ads": 2,
    }
    CARE_ITEMS[f"{stat}_medium"] = {
        "key": f"{stat}_medium",
        "stat": stat,
        "restore": 50.0,
        "price": 620,
        "label": f"{STAT_LABELS[stat]['label']} +50%",
        "size": "medium",
        "ads": 4,
    }
    CARE_ITEMS[f"{stat}_full"] = {
        "key": f"{stat}_full",
        "stat": stat,
        "restore": 100.0,
        "price": 1350,
        "label": f"{STAT_LABELS[stat]['label']} 100%",
        "size": "full",
        "ads": None,
    }

CARE_ITEM_KEYS = list(CARE_ITEMS.keys())
CARE_XP = {"oil": 10, "battery": 12, "maintenance": 14}

# ---------------------------------------------------------------------------
# XP boosts (XP only — Botcoin output is untouched by design)
# ---------------------------------------------------------------------------
BOOSTS: dict[str, dict] = {
    "boost_1h": {
        "key": "boost_1h",
        "label": "Sobrecarga I",
        "description": "x1.5 XP durante 1 hora.",
        "multiplier": 1.5,
        "duration": 3600,
        "price": 380,
        "hours": 1,
    },
    "boost_2h": {
        "key": "boost_2h",
        "label": "Sobrecarga II",
        "description": "x2.0 XP durante 2 horas.",
        "multiplier": 2.0,
        "duration": 7200,
        "price": 950,
        "hours": 2,
    },
    "boost_3h": {
        "key": "boost_3h",
        "label": "Sobrecarga III",
        "description": "x2.5 XP durante 3 horas.",
        "multiplier": 2.5,
        "duration": 10800,
        "price": 1850,
        "hours": 3,
    },
}

# ---------------------------------------------------------------------------
# Machines
# ---------------------------------------------------------------------------
MACHINES: dict[str, dict] = {
    "normal": {
        "key": "normal",
        "label": "Máquina Normal",
        "description": "Chatarra honesta: 90% Común, 10% Poco Común.",
        "odds": {"common": 90, "uncommon": 10},
        "pieces_required": 3,
        "stars": 0,
    },
    "golden": {
        "key": "golden",
        "label": "Máquina Dorada",
        "description": "70% Raro, 30% Legendario. Pago con Telegram Stars.",
        "odds": {"rare": 70, "legendary": 30},
        "pieces_required": None,
        "stars": 1000,
    },
    "celestial": {
        "key": "celestial",
        "label": "Máquina Celestial",
        "description": "100% Legendario asegurado. Pago con Telegram Stars.",
        "odds": {"legendary": 100},
        "pieces_required": None,
        "stars": 3000,
    },
}

MACHINE_PIECE_KEY = "machine_piece_normal"

# ---------------------------------------------------------------------------
# Slots
# ---------------------------------------------------------------------------
MAX_SLOTS = 6
SLOT_PRICES = {2: 20_000, 3: 60_000, 4: 150_000, 5: 300_000, 6: 600_000}

# ---------------------------------------------------------------------------
# Daily rewards — 7 day cycle. Day 7 drops a machine piece.
# ---------------------------------------------------------------------------
DAILY_REWARDS: list[dict] = [
    {
        "day": 1,
        "coins": 150,
        "items": {"battery_small": 1},
        "pieces": 0,
        "label": "Engrase de bienvenida",
    },
    {
        "day": 2,
        "coins": 90,
        "items": {"oil_medium": 1},
        "pieces": 0,
        "label": "Aceite sintético",
    },
    {
        "day": 3,
        "coins": 260,
        "items": {"battery_medium": 1},
        "pieces": 0,
        "label": "Celda recargada",
    },
    {
        "day": 4,
        "coins": 180,
        "items": {"maintenance_small": 2},
        "pieces": 0,
        "label": "Kit de limpieza",
    },
    {
        "day": 5,
        "coins": 420,
        "items": {"oil_small": 2},
        "pieces": 0,
        "label": "Caja de suministros",
    },
    {
        "day": 6,
        "coins": 700,
        "items": {"maintenance_medium": 2},
        "pieces": 0,
        "label": "Revisión completa",
    },
    {
        "day": 7,
        "coins": 1100,
        "items": {"battery_full": 1},
        "pieces": 1,
        "label": "Pieza de máquina",
    },
]

AWAKEN_HOURS = 24
AWAKEN_AD_HOURS = 1
AWAKEN_MAX_ADS = 12
AWAKEN_COIN_COST_PER_HOUR = 300  # very expensive on purpose

MAX_BOT_LEVEL = 50
BOT_LEVEL_XP_BASE = 80
BOT_LEVEL_XP_EXP = 1.42

USER_LEVEL_XP_BASE = 130
USER_LEVEL_XP_EXP = 1.45


def rank_config() -> dict:
    return {
        key: {
            "key": r["key"],
            "label": r["label"],
            "tier": r["tier"],
            "base_rate": r["base_rate"],
            "lifespan_days": r["lifespan_days"],
            "xp_per_hour": r["xp_per_hour"],
            "mentor_xp": r["mentor_xp"],
            "decay": r["decay"],
            "color": r["color"],
            "glow": r["glow"],
        }
        for key, r in RANKS.items()
    }


def public_content() -> dict:
    """Sanitized config sent to the Mini App."""
    return {
        "ranks": rank_config(),
        "rank_order": RANK_ORDER,
        "stats": STATS,
        "stat_labels": STAT_LABELS,
        "critical_threshold": CRITICAL_THRESHOLD,
        "optimal_threshold": OPTIMAL_THRESHOLD,
        "pristine_bonus": PRISTINE_BONUS,
        "traits": deepcopy(TRAITS),
        "species": deepcopy(SPECIES),
        "care_items": deepcopy(CARE_ITEMS),
        "boosts": deepcopy(BOOSTS),
        "machines": deepcopy(MACHINES),
        "machine_piece_key": MACHINE_PIECE_KEY,
        "slot_prices": SLOT_PRICES,
        "max_slots": MAX_SLOTS,
        "daily_rewards": deepcopy(DAILY_REWARDS),
        "awaken": {
            "hours": AWAKEN_HOURS,
            "ad_hours": AWAKEN_AD_HOURS,
            "max_ads": AWAKEN_MAX_ADS,
            "coin_cost_per_hour": AWAKEN_COIN_COST_PER_HOUR,
        },
        "max_bot_level": MAX_BOT_LEVEL,
    }
