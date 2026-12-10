"use client";

import { useMemo, useState } from "react";

import {
  BoltIcon,
  CheckIcon,
  ClockIcon,
  CoinIcon,
  FlameIcon,
  GiftIcon,
  OilIcon,
  PlayIcon,
  StarIcon,
  WrenchIcon,
} from "@/components/icons";
import { Pill, Progress, SectionTitle, StatTile } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { cn, formatCoins, formatDuration } from "@/lib/format";
import { haptic } from "@/lib/telegram";
import type { CareItem, DailyReward } from "@/lib/types";
import { useAd } from "@/providers/AdProvider";
import { useGame } from "@/providers/GameProvider";
import { useToast } from "@/providers/ToastProvider";

const STAT_ICON = { oil: OilIcon, battery: BoltIcon, maintenance: WrenchIcon };

function rewardSummary(reward: DailyReward) {
  const parts: string[] = [];
  if (reward.coins) parts.push(`${formatCoins(reward.coins)} BC`);
  for (const [key, qty] of Object.entries(reward.items ?? {})) {
    parts.push(`${qty}× ${key.replace("_", " ")}`);
  }
  if (reward.pieces) parts.push(`+${reward.pieces} pieza`);
  return parts;
}

export function RewardsView({ onGoShop }: { onGoShop: () => void }) {
  const { me, run } = useGame();
  const { toast } = useToast();
  const { runAd, busy: adBusy } = useAd();
  const [claiming, setClaiming] = useState(false);
  const [lastClaim, setLastClaim] = useState<DailyReward | null>(null);

  const secondsToReset = (() => {
    const now = new Date();
    const next = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + 1,
      0,
      0,
      0,
    );
    return Math.max(0, Math.floor((next - now.getTime()) / 1000));
  })();

  const adUnlockItems = useMemo(() => {
    if (!me) return [] as CareItem[];
    return Object.values(me.config.care_items).filter((item) => item.ads);
  }, [me]);

  if (!me) return null;
  const daily = me.daily;
  const claim = daily.claim;
  const rewards = me.config.daily_rewards;
  const currentDay = daily.claimed_today ? claim?.day ?? daily.streak : daily.next_day ?? 1;

  const claimDaily = async () => {
    if (claiming) return;
    setClaiming(true);
    try {
      const result = await run(api.claimDaily());
      const claimed = result.daily.claimed ?? null;
      setLastClaim(claimed?.reward ?? null);
      haptic("success");
      toast(
        claimed
          ? `Día ${claimed.day}: +${formatCoins(claimed.coins)} BC y suministros.`
          : "Recompensa diaria reclamada.",
        "success",
      );
    } catch (error) {
      haptic("error");
      toast(error instanceof ApiError ? error.message : "No se pudo reclamar.", "error");
    } finally {
      setClaiming(false);
    }
  };

  const doubleWithAd = async () => {
    if (adBusy) return;
    const result = await runAd({
      purpose: "double_daily",
      target: daily.today,
      title: "Duplicar recompensa",
    });
    if (result?.result.doubled) {
      setLastClaim(null);
      haptic("success");
    }
  };

  const unlock = async (item: CareItem) => {
    if (adBusy) return;
    await runAd({
      purpose: "care_unlock",
      target: item.key,
      title: item.label,
    });
  };

  const doubleDone = claim?.double_ads_done ?? 0;
  const doubleRequired = daily.double_ads_required || 3;
  const canDouble = Boolean(claim) && !claim?.doubled && doubleDone < doubleRequired;

  return (
    <>
      <div>
        <p className="kicker">Ciclo de suministros</p>
        <h1 className="page-title mt-1">Recompensas</h1>
        <p className="page-sub mt-1">
          Reclama cada día, mantén la racha y duplica la recompensa viendo 3 anuncios.
        </p>
      </div>

      <div className="panel panel-glow p-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="kicker">Racha actual</p>
            <div className="mt-1 flex items-center gap-2">
              <FlameIcon size={20} className="text-amber" />
              <span className="mono text-[24px] font-black leading-none text-amber">{daily.streak}</span>
              <span className="mono text-[9px] text-muted">días</span>
            </div>
          </div>
          <div className="text-right">
            <p className="kicker">Se renueva en</p>
            <p className="mono mt-1 text-[12px] text-text">{formatDuration(secondsToReset)}</p>
            <p className="mono text-[8px] text-white/30">medianoche UTC</p>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <Pill color={daily.can_claim ? "#b6ff2e" : "#7d95a0"}>
            {daily.can_claim ? `Día ${currentDay} listo` : "Reclamado hoy"}
          </Pill>
          <Pill color="#3df0ff">
            Anuncios hoy {me.user.ad_count}/{me.user.ad_limit}
          </Pill>
        </div>
        <div className="mt-2">
          <Progress value={(me.user.ad_count / Math.max(1, me.user.ad_limit)) * 100} tone="cyan" />
        </div>
      </div>

      <section>
        <SectionTitle>Calendario de 7 días</SectionTitle>
        <div className="grid grid-cols-4 gap-1.5">
          {rewards.map((reward) => {
            const completed = daily.completed_days.includes(reward.day);
            const isCurrent = daily.claimed_today
              ? claim?.day === reward.day
              : daily.next_day === reward.day;
            const isDay7 = reward.day === 7;
            return (
              <div
                key={reward.day}
                className={cn(
                  "reward-day",
                  completed && "claimed",
                  isCurrent && "current",
                  !completed && !isCurrent && "locked",
                  isDay7 && "day7",
                )}
              >
                <span className="mono text-[7.5px] font-bold uppercase tracking-wider text-white/40">
                  Día {reward.day}
                </span>
                <span className="reward-icon">
                  {isDay7 ? <StarIcon size={15} /> : completed ? <CheckIcon size={14} /> : <CoinIcon size={14} />}
                </span>
                <span className="mono text-[9px] font-bold text-text">
                  {reward.coins > 0 ? `${formatCoins(reward.coins)}` : "—"}
                </span>
                <span className="mono text-[6.5px] uppercase leading-tight text-white/35">
                  {reward.pieces > 0 ? "pieza" : `${Object.values(reward.items ?? {}).reduce((a, b) => a + b, 0)} ítems`}
                </span>
              </div>
            );
          })}
          <div className="reward-day col-span-1 flex items-center justify-center border-dashed opacity-50">
            <span className="mono text-[7px] uppercase text-white/30">ciclo</span>
          </div>
        </div>
      </section>

      <div className="panel p-3">
        {lastClaim ? (
          <div className="mb-2 inline-note cyan">
            Día {claim?.day ?? currentDay} reclamado: {rewardSummary(lastClaim).join(" · ")}
          </div>
        ) : null}
        {daily.can_claim ? (
          <>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={claimDaily}
              disabled={claiming}
            >
              <GiftIcon size={14} />
              {claiming ? "Reclamando…" : `Reclamar día ${currentDay}`}
            </button>
            <p className="mt-1.5 text-center text-[9px] text-white/35">
              {rewards[(currentDay - 1) % 7] ? rewardSummary(rewards[(currentDay - 1) % 7]).join(" · ") : ""}
            </p>
          </>
        ) : claim && !claim.doubled ? (
          <>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11.5px] font-bold">Duplica tu recompensa de hoy</p>
                <p className="mt-0.5 text-[9.5px] text-muted">
                  {doubleDone}/{doubleRequired} anuncios vistos. Se acredita al tercero.
                </p>
              </div>
              <span className="mono text-[12px] font-bold text-cyan">{doubleDone}/{doubleRequired}</span>
            </div>
            <div className="mt-2">
              <Progress value={(doubleDone / doubleRequired) * 100} tone="cyan" />
            </div>
            <button
              type="button"
              className="btn btn-cyan btn-block mt-2.5"
              onClick={doubleWithAd}
              disabled={!canDouble || adBusy}
            >
              <PlayIcon size={12} />
              {adBusy ? "Anuncio en curso…" : `Ver anuncio ${doubleDone + 1}/${doubleRequired}`}
            </button>
            <p className="mt-1.5 text-center text-[9px] text-white/30">
              Puedes duplicar una vez por día. Los anuncios extra no se acumulan.
            </p>
          </>
        ) : (
          <div className="text-center">
            <div className="mx-auto mb-1.5 flex h-9 w-9 items-center justify-center rounded-xl border border-lime/25 bg-lime/5 text-lime">
              <CheckIcon size={16} />
            </div>
            <p className="text-[11.5px] font-bold">
              {claim?.doubled ? "Recompensa duplicada" : "Ya reclamaste hoy"}
            </p>
            <p className="mt-0.5 text-[9.5px] text-muted">
              Vuelve en {formatDuration(secondsToReset)} para el día siguiente.
            </p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <StatTile label="Días reclamados" value={daily.completed_days.length} />
        <StatTile label="Piezas" value={me.machine_pieces} hint="día 7" />
        <StatTile label="Racha" value={`${daily.streak}d`} />
      </div>

      <section>
        <SectionTitle right={<span className="mono text-[8px] text-muted">gratis</span>}>
          Cuidados por anuncios
        </SectionTitle>
        <div className="space-y-1.5">
          {adUnlockItems.map((item) => {
            const progress = me.ad_progress[`care:${item.key}`];
            const done = progress?.progress ?? 0;
            const target = progress?.target ?? item.ads ?? 0;
            const owned = me.inventory[item.key] ?? 0;
            const Icon = STAT_ICON[item.stat];
            const color = me.config.stat_labels[item.stat].color;
            return (
              <div key={item.key} className="shop-item">
                <span className="shop-icon" style={{ color, borderColor: `${color}33` }}>
                  <Icon size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10.5px] font-bold">
                    {item.label}
                    {owned > 0 ? <span className="ml-1.5 mono text-[8px] text-amber/70">×{owned}</span> : null}
                  </p>
                  <div className="mt-1 flex items-center gap-1.5">
                    <div className="flex-1">
                      <Progress value={(done / Math.max(1, target)) * 100} tone="lime" />
                    </div>
                    <span className="mono text-[8px] text-muted">
                      {done}/{target}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 32, height: 32, minWidth: 32 }}
                  onClick={() => unlock(item)}
                  disabled={adBusy}
                  aria-label={`Ver anuncio para ${item.label}`}
                >
                  <PlayIcon size={13} />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <div className="panel-flat flex items-start gap-2 p-3">
        <ClockIcon size={15} className="mt-0.5 shrink-0 text-cyan" />
        <p className="text-[10px] leading-relaxed text-muted">
          Las recompensas usan el día UTC. Si faltas un día, la racha vuelve al día 1, pero nunca pierdes
          los ítems del inventario.
        </p>
      </div>

      <button type="button" className="btn btn-ghost btn-block" onClick={onGoShop}>
        Comprar suministros en la Tienda
      </button>
    </>
  );
}
