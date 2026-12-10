"use client";

import { useMemo, useState } from "react";

import { BotCard } from "@/components/BotCard";
import { RobotAvatar } from "@/components/RobotAvatar";
import {
  AwardIcon,
  BoltIcon,
  ChevronIcon,
  CoinIcon,
  LockIcon,
  PlusIcon,
  RefreshIcon,
  SparkIcon,
} from "@/components/icons";
import { SectionTitle, StatTile } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { formatCoins, formatDecimal, formatDuration } from "@/lib/format";
import { haptic } from "@/lib/telegram";
import type { LiveBot } from "@/lib/types";
import { useGame } from "@/providers/GameProvider";
import { useToast } from "@/providers/ToastProvider";

export function BotsView({
  onOpenBot,
  onGoShop,
  onGoSalon,
  onRefresh,
}: {
  onOpenBot: (id: number) => void;
  onGoShop: () => void;
  onGoSalon: () => void;
  onRefresh: () => Promise<void>;
}) {
  const { me, live, run } = useGame();
  const { toast } = useToast();
  const [syncing, setSyncing] = useState(false);
  const [rolling, setRolling] = useState(false);

  const slots = useMemo(() => {
    if (!me) return [];
    const occupied = new Map<number, LiveBot>();
    for (const bot of live.bots) {
      if (bot.slot_index && (bot.status === "active" || bot.status === "awakening")) {
        occupied.set(bot.slot_index, bot);
      }
    }
    return Array.from({ length: me.user.slots }, (_, index) => ({
      index: index + 1,
      bot: occupied.get(index + 1) ?? null,
    }));
  }, [me, live.bots]);

  const stasisBots = live.bots.filter((bot) => bot.status === "stasis");
  const hasLiving = live.bots.length > 0;

  if (!me) return null;

  const sync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await onRefresh();
      haptic("light");
      toast("Taller sincronizado.", "success");
    } finally {
      setSyncing(false);
    }
  };

  const emergencyRoll = async () => {
    if (rolling) return;
    setRolling(true);
    try {
      const result = await run(api.freeRoll());
      haptic("success");
      toast("¡Robot de emergencia recuperado!", "success");
      if (result?.bot?.id) onOpenBot(result.bot.id);
    } catch (error) {
      toast(error instanceof ApiError ? error.message : "No se pudo girar.", "error");
    } finally {
      setRolling(false);
    }
  };

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="kicker">Taller de minería</p>
          <h1 className="page-title mt-1">Tus robots</h1>
          <p className="page-sub mt-1">
            {live.hourly > 0
              ? `La flota produce ${formatDecimal(live.hourly)} BC/h ahora mismo.`
              : "Despierta un robot para reanudar la producción."}
          </p>
        </div>
        <button
          type="button"
          className="icon-btn mt-1"
          onClick={sync}
          disabled={syncing}
          aria-label="Sincronizar"
        >
          <RefreshIcon size={15} className={syncing ? "animate-spin" : undefined} />
        </button>
      </div>

      <div className="panel p-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="kicker">Producción en vivo</p>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="mono text-[24px] font-black leading-none text-lime text-glow-lime">
                {formatDecimal(live.hourly)}
              </span>
              <span className="mono text-[10px] text-muted">BC/h</span>
            </div>
          </div>
          <div className="text-right">
            <p className="kicker">Óptimo de flota</p>
            <p className="mono mt-1 text-[13px] font-bold text-white/70">
              {formatDecimal(me.stats.optimal_hourly)} BC/h
            </p>
            <p className="mono text-[8px] text-white/30">
              {me.stats.active_bots} activos · {me.stats.awakening_bots} despertando
            </p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-1.5">
          <StatTile label="Bots vivos" value={live.bots.length} />
          <StatTile label="Mentores" value={me.mentors.length} hint="+XP pasiva" />
          <StatTile label="Slots libres" value={me.user.slots - (me.stats.active_bots + me.stats.awakening_bots)} />
          <StatTile
            label="Referidos"
            value={`+${Math.round(me.referrals.production_bonus_percent)}%`}
            hint={`${me.referrals.count} inv.`}
          />
        </div>

        {me.boosts.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {me.boosts.map((boost) => (
              <span key={boost.key} className="chip" style={{ color: "var(--cyan)", borderColor: "rgba(61,240,255,.3)" }}>
                <BoltIcon size={9} /> x{boost.multiplier} XP · {formatDuration(boost.remaining_seconds)}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <section>
        <SectionTitle
          right={
            stasisBots.length > 0 ? (
              <span className="mono text-[8px] text-amber">{stasisBots.length} en stasis</span>
            ) : undefined
          }
        >
          Flota ({live.bots.length})
        </SectionTitle>

        {hasLiving ? (
          <div className="bot-grid">
            {live.bots.map((bot) => (
              <BotCard key={bot.id} bot={bot} config={me.config} onClick={() => onOpenBot(bot.id)} />
            ))}
            <button type="button" className="build-card" onClick={onGoSalon}>
              <span className="build-plus">
                <PlusIcon size={20} />
              </span>
              <span className="mono text-[9px] font-bold uppercase tracking-[0.14em]">Nuevo robot</span>
              <span className="max-w-[130px] text-center text-[9px] leading-tight text-muted">
                {me.free_roll_available
                  ? "Tirada de emergencia gratis"
                  : me.machine_pieces >= 3
                    ? "3 piezas listas para ensamblar"
                    : "Gira en el Salón o junta piezas"}
              </span>
            </button>
          </div>
        ) : (
          <div className="panel border-dashed p-4 text-center">
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl border border-amber/30 bg-amber/5 text-amber">
              <SparkIcon size={22} />
            </div>
            <p className="text-[13px] font-bold">Tu taller está vacío</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              Sin robots vivos no hay producción. Reclama una tirada de emergencia gratis para volver a empezar.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-block mt-3"
              onClick={emergencyRoll}
              disabled={rolling}
            >
              {rolling ? "Girando…" : "Tirada de emergencia"}
            </button>
          </div>
        )}
      </section>

      <section>
        <SectionTitle
          right={
            <button type="button" className="mono text-[8px] text-cyan" onClick={onGoShop}>
              Comprar slot
            </button>
          }
        >
          Ranuras ({me.user.slots}/{me.config.max_slots})
        </SectionTitle>
        <div className="panel divide-y divide-white/5 overflow-hidden">
          {slots.map((slot) => (
            <button
              key={slot.index}
              type="button"
              className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-white/[0.03]"
              onClick={() => {
                if (slot.bot) onOpenBot(slot.bot.id);
                else if (stasisBots[0]) onOpenBot(stasisBots[0].id);
                else onGoShop();
              }}
            >
              <span className="mono w-4 text-[9px] text-white/25">{String(slot.index).padStart(2, "0")}</span>
              {slot.bot ? (
                <>
                  <RobotAvatar
                    species={slot.bot.species}
                    rankColor={slot.bot.rank_color}
                    status={slot.bot.status}
                    size={30}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-bold">{slot.bot.name}</p>
                    <p className="mono text-[8px] text-muted">
                      {slot.bot.status === "awakening"
                        ? `Despertando · ${formatDuration(slot.bot.awakenRemaining)}`
                        : `${formatDecimal(slot.bot.liveRate)} BC/h · ${slot.bot.rank_label}`}
                    </p>
                  </div>
                  <ChevronIcon size={13} className="text-white/20" />
                </>
              ) : (
                <>
                  <span className="flex h-[30px] w-[30px] items-center justify-center rounded-lg border border-dashed border-white/15 text-white/25">
                    <PlusIcon size={13} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-white/60">Ranura libre</p>
                    <p className="mono text-[8px] text-white/30">
                      {stasisBots.length > 0 ? "Toca para activar un robot en stasis" : "Compra o gira un robot"}
                    </p>
                  </div>
                  <ChevronIcon size={13} className="text-white/20" />
                </>
              )}
            </button>
          ))}
          {me.user.slots < me.config.max_slots ? (
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-2 text-left"
              onClick={onGoShop}
            >
              <span className="mono w-4 text-[9px] text-lime/60">+</span>
              <span className="flex-1 text-[10.5px] text-lime/80">Ampliar taller</span>
              <span className="mono text-[9px] text-muted">
                {me.next_slot_price ? `${formatCoins(me.next_slot_price)} BC` : "MÁX"}
              </span>
            </button>
          ) : null}
        </div>
      </section>

      {me.mentors.length > 0 ? (
        <section>
          <SectionTitle>Mentores retirados</SectionTitle>
          <div className="panel divide-y divide-white/5 overflow-hidden">
            {me.mentors.map((mentor) => (
              <div key={mentor.id} className="flex items-center gap-2.5 px-3 py-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan/20 bg-cyan/5 text-cyan">
                  <AwardIcon size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11.5px] font-bold">{mentor.name}</p>
                  <p className="mono text-[8px] text-muted">
                    {mentor.rank_label} · LV{mentor.level} · +{formatDecimal(mentor.xp_bonus_per_hour)} XP/h
                  </p>
                </div>
                <LockIcon size={11} className="text-white/20" />
              </div>
            ))}
          </div>
          <p className="mt-1.5 text-center text-[9px] text-white/30">
            Los mentores regalan XP pasiva a toda la flota. Se acumula hasta +20 XP/h.
          </p>
        </section>
      ) : null}

      <div className="panel-flat flex items-start gap-2.5 p-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber/25 bg-amber/5 text-amber">
          <CoinIcon size={14} />
        </span>
        <p className="text-[10px] leading-relaxed text-muted">
          La producción se detiene en seco si cualquier vital baja de{" "}
          <span className="text-amber">{me.config.critical_threshold}%</span>. Mantén aceite, batería y
          mantenimiento en verde para cobrar al 100% (+10% si están los tres al máximo).
        </p>
      </div>
    </>
  );
}
