"use client";

import { CoinIcon, LockIcon, TonIcon, ArrowOutIcon } from "@/components/icons";
import { MusicToggle } from "@/components/MusicToggle";
import { shortAddress, formatCoins, formatDecimal } from "@/lib/format";
import { cn } from "@/lib/format";
import type { Me } from "@/lib/types";

interface TopbarProps {
  me: Me;
  balance: number;
  hourly: number;
  onWithdraw: () => void;
}

export function Topbar({ me, balance, hourly, onWithdraw }: TopbarProps) {
  const { user } = me;
  const initials = (user.first_name || "P").slice(0, 2).toUpperCase();
  const eligible = me.withdrawal.eligible;

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="topbar-row">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="avatar">
              <span className="avatar-ring" />
              {user.photo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.photo_url} alt="" />
              ) : (
                <span className="text-[13px]">{initials}</span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-[13px] font-bold leading-tight text-text">
                  {user.first_name}
                </span>
                <span className="level-chip">LV {user.level}</span>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[9px] text-muted">
                <span className="mono truncate">
                  {user.username ? `@${user.username}` : `ID ${user.telegram_id}`}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1">
            <div className="flex items-center gap-2">
              <MusicToggle />
              <button
                type="button"
                className="balance-display balance-button"
                onClick={onWithdraw}
                aria-label="Abrir retiro de Botcoins"
                title="Retirar Botcoins"
              >
                <CoinIcon size={15} className="text-lime" />
                <span>{formatCoins(balance)}</span>
              </button>
            </div>
            <div className="flex items-center gap-1">
              {hourly > 0 ? (
                <span className="balance-live">
                  <span className="live-dot" />+{formatDecimal(hourly)}/h
                </span>
              ) : (
                <span className="balance-live" style={{ color: "rgba(125,149,160,.7)" }}>
                  sin producción
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2">
          {user.wallet_address ? (
            <span className="wallet-chip connected" title={user.wallet_address}>
              <TonIcon size={11} />
              {shortAddress(user.wallet_address)}
            </span>
          ) : (
            <span className="mono text-[8px] uppercase tracking-[0.14em] text-white/25">
              Sin billetera TON
            </span>
          )}

          <div className="flex items-center gap-1.5">
            <span className="chip" style={{ height: 22 }}>
              {me.stats.active_bots + me.stats.awakening_bots}/{user.slots} slots
            </span>
            <button
              type="button"
              className={cn("withdraw-btn", !eligible && "locked")}
              onClick={onWithdraw}
              title={eligible ? "Solicitar retiro" : `Bloqueado hasta ${formatCoins(me.withdrawal.threshold)}`}
            >
              {eligible ? <ArrowOutIcon size={11} /> : <LockIcon size={10} />}
              RETIRAR
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
