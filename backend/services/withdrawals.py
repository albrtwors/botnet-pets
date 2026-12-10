"""Withdrawals: locked until 1,000,000 Botcoins, held, human-reviewed."""
from __future__ import annotations

import json
import math
import secrets

from flask import current_app

from models import db
from services import economy
from services.users import TON_ADDRESS_RE
from utils.errors import ApiError
from utils.timeutil import now as now_ts


def _reference(user_id: int) -> str:
    return f"WD-{user_id}-{secrets.token_hex(5).upper()}"


def request_withdrawal(
    user_id: int,
    amount: int | None = None,
    wallet_address: str | None = None,
    timestamp: int | None = None,
) -> dict:
    ts = int(timestamp or now_ts())
    cfg = current_app.config
    threshold = int(cfg.get("WITHDRAW_THRESHOLD", 1_000_000))
    min_amount = int(cfg.get("WITHDRAW_MIN_AMOUNT", threshold))
    fee_pct = float(cfg.get("WITHDRAW_FEE_PERCENT", 5.0))

    with economy.user_lock(user_id):
        economy.sync_user(user_id, ts)
        user = db.query_one("SELECT * FROM users WHERE id=?", (user_id,))
        if not user:
            raise ApiError("Usuario no encontrado.", 404)
        balance = int(user["balance"] or 0)
        if balance < threshold:
            raise ApiError(
                f"Necesitas al menos {threshold:,} Botcoins para retirar.".replace(",", "."),
                409,
                "withdraw_locked",
            )
        wallet = (wallet_address or user["wallet_address"] or "").strip()
        if not wallet or not TON_ADDRESS_RE.match(wallet):
            raise ApiError(
                "Conecta una dirección TON válida antes de retirar.",
                409,
                "wallet_required",
            )
        requested = int(amount) if amount is not None else balance
        if requested < min_amount:
            raise ApiError(
                f"El retiro mínimo es {min_amount:,} Botcoins.".replace(",", "."),
                409,
                "below_minimum",
            )
        if requested > balance:
            raise ApiError("Saldo insuficiente.", 409, "insufficient_balance")

        fee = int(math.floor(requested * fee_pct / 100.0))
        net = requested - fee
        if net <= 0:
            raise ApiError("La comisión consume todo el retiro.", 409, "invalid_amount")

        reference = _reference(user_id)
        withdrawal_id = db.insert(
            "INSERT INTO withdrawals(user_id, reference, amount, fee, net_amount, "
            "wallet_address, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)",
            (user_id, reference, requested, fee, net, wallet, ts),
        )
        cursor = db.execute(
            "UPDATE users SET balance=balance-?, wallet_address=?, updated_at=? "
            "WHERE id=? AND balance>=?",
            (requested, wallet, ts, user_id, requested),
        )
        if getattr(cursor, "rowcount", 1) == 0:
            db.execute("DELETE FROM withdrawals WHERE id=?", (withdrawal_id,))
            raise ApiError("Saldo insuficiente.", 409, "insufficient_balance")

        new_balance = balance - requested
        db.execute(
            "INSERT INTO ledger(user_id, kind, amount, balance_after, meta_json, created_at) "
            "VALUES (?, 'withdrawal_hold', ?, ?, ?, ?)",
            (
                user_id,
                -requested,
                new_balance,
                json.dumps({"reference": reference}),
                ts,
            ),
        )
        return {
            "withdrawal": {
                "id": withdrawal_id,
                "reference": reference,
                "amount": requested,
                "fee": fee,
                "net_amount": net,
                "wallet_address": wallet,
                "status": "pending",
                "created_at": ts,
            },
            "balance": new_balance,
            "fee_percent": fee_pct,
            "net_amount": net,
            "ton_estimate": round(
                (net / 1_000_000.0)
                * float(cfg.get("WITHDRAW_RATE_TON_PER_MILLION", 12.5)),
                4,
            ),
        }


def list_withdrawals(user_id: int) -> list[dict]:
    return db.query(
        "SELECT id, reference, amount, fee, net_amount, wallet_address, status, tx_hash, "
        "note, created_at, reviewed_at FROM withdrawals WHERE user_id=? ORDER BY id DESC",
        (user_id,),
    )


def admin_list(status: str | None = None) -> list[dict]:
    if status:
        rows = db.query(
            "SELECT w.*, u.username, u.first_name FROM withdrawals w "
            "JOIN users u ON u.id=w.user_id WHERE w.status=? ORDER BY w.id DESC LIMIT 200",
            (status,),
        )
    else:
        rows = db.query(
            "SELECT w.*, u.username, u.first_name FROM withdrawals w "
            "JOIN users u ON u.id=w.user_id ORDER BY w.id DESC LIMIT 200"
        )
    return rows


def review_withdrawal(
    withdrawal_id: int,
    action: str,
    tx_hash: str | None = None,
    note: str | None = None,
    admin: str = "admin",
    timestamp: int | None = None,
) -> dict:
    ts = int(timestamp or now_ts())
    if action not in ("approve", "reject"):
        raise ApiError("Acción inválida: approve o reject.", 400, "invalid_action")
    row = db.query_one("SELECT * FROM withdrawals WHERE id=?", (withdrawal_id,))
    if not row:
        raise ApiError("Retiro no encontrado.", 404)
    if row["status"] != "pending":
        raise ApiError("Este retiro ya fue revisado.", 409, "already_reviewed")

    new_status = "approved" if action == "approve" else "rejected"
    cursor = db.execute(
        "UPDATE withdrawals SET status=?, tx_hash=?, note=?, reviewed_at=?, reviewed_by=? "
        "WHERE id=? AND status='pending'",
        (new_status, tx_hash, note, ts, admin, withdrawal_id),
    )
    if getattr(cursor, "rowcount", 1) == 0:
        raise ApiError("Este retiro ya fue revisado.", 409, "already_reviewed")

    if action == "reject":
        user_id = int(row["user_id"])
        amount = int(row["amount"])
        balance = int(db.scalar("SELECT balance FROM users WHERE id=?", (user_id,)) or 0)
        new_balance = balance + amount
        db.execute(
            "UPDATE users SET balance=?, updated_at=? WHERE id=?",
            (new_balance, ts, user_id),
        )
        db.execute(
            "INSERT INTO ledger(user_id, kind, amount, balance_after, meta_json, created_at) "
            "VALUES (?, 'withdrawal_refund', ?, ?, ?, ?)",
            (
                user_id,
                amount,
                new_balance,
                json.dumps({"reference": row["reference"]}),
                ts,
            ),
        )

    return {
        "withdrawal": db.query_one("SELECT * FROM withdrawals WHERE id=?", (withdrawal_id,)),
        "action": action,
    }
