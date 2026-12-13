"use client";

import { useEffect, useMemo, useState } from "react";

import { RobotAvatar } from "@/components/RobotAvatar";
import {
  BoltIcon,
  CheckIcon,
  ClockIcon,
  CoinIcon,
  GiftIcon,
  LockIcon,
  PlayIcon,
} from "@/components/icons";
import { Pill, Progress, Sheet, StatRow } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { careMultiplier } from "@/lib/economy";
import { cn, formatClock, formatCoins, formatDecimal, formatDuration } from "@/lib/format";
import { haptic } from "@/lib/telegram";
import type { CareItem, StatKey } from "@/lib/types";
import { useAd } from "@/providers/AdProvider";
import { useGame } from "@/providers/GameProvider";
import { useToast } from "@/providers/ToastProvider";

export function BotDetailSheet({ botId, onClose }: { botId: number | null; onClose: () => void }) {
  const { me, live, run } = useGame();
  const { toast } = useToast();
  const { runAd, busy: adBusy } = useAd();
  const [busy, setBusy] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState("");

  const bot = useMemo(
    () => (botId === null ? null : live.bots.find((item) => item.id === botId) ?? null),
    [botId, live.bots],
  );

  useEffect(() => {
    if (bot) setName(bot.name);
  }, [bot?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!bot) {
      setRenaming(false);
    }
  }, [bot]);

  if (!me || !bot) return null;

  const config = me.config;
  const carePercent = careMultiplier(bot.liveStats, config) * 100;
  const statKeys = config.stats;
  const boost = me.boosts.reduce((max, item) => Math.max(max, item.multiplier), 1);
  const awakensIn = bot.awakenRemaining;
  const awakenCost = Math.max(0, Math.ceil(awakensIn / 3600)) * config.awaken.coin_cost_per_hour;
  const slotsUsed = me.stats.active_bots + me.stats.awakening_bots;
  const noFreeSlot = slotsUsed >= me.user.slots;

  const act = async (key: string, action: () => Promise<unknown>, success?: string) => {
    if (busy) return;
    setBusy(key);
    try {
      await action();
      haptic("success");
      if (success) toast(success, "success");
    } catch (error) {
      haptic("error");
      toast(error instanceof ApiError ? error.message : "La acción falló.", "error");
    } finally {
      setBusy(null);
    }
  };

  const activate = () =>
    act(
      "activate",
      () => run(api.activateBot(bot.id)),
      me.first_activation_ready
        ? "¡Tu primer robot ya está minando!"
        : "Robot activado. Despertará en 24 h.",
    );

  const speedupCoins = () =>
    act(
      "coins",
      () => run(api.awakenSpeedup(bot.id)),
      `Despertar acelerado por ${formatCoins(awakenCost)} BC.`,
    );

  const speedupAd = async () => {
    if (adBusy) return;
    const result = await runAd({
      purpose: "awaken",
      target: bot.id,
      title: "Despertar acelerado",
    });
    if (result) haptic("success");
  };

  const applyItem = (item: CareItem) =>
    act(
      `use-${item.key}`,
      () => run(api.useItem(bot.id, item.key)),
      `${item.label} aplicado.`,
    );

  const buyItem = (item: CareItem) =>
    act(
      `buy-${item.key}`,
      () => run(api.buyCare(item.key)),
      `${item.label} comprado.`,
    );

  const unlockWithAd = async (item: CareItem) => {
    if (adBusy) return;
    const result = await runAd({
      purpose: "care_unlock",
      target: item.key,
      title: item.label,
    });
    if (result?.result.granted) haptic("success");
  };

  const rename = () =>
    act(
      "rename",
      async () => {
        await run(api.renameBot(bot.id, name.trim()));
        setRenaming(false);
      },
      "Nombre actualizado.",
    );

  const itemsByStat: Record<StatKey, CareItem[]> = { oil: [], battery: [], maintenance: [] };
  for (const item of Object.values(config.care_items)) {
    itemsByStat[item.stat].push(item);
  }
  for (const stat of statKeys) {
    itemsByStat[stat].sort((a, b) => a.restore - b.restore);
  }

  return (
    <Sheet
      open={Boolean(bot)}
      onClose={onClose}
      title={
        renaming ? (
          "Renombrar robot"
        ) : (
          <span className="flex items-center gap-2">
            {bot.name}
            <button
              type="button"
              className="mono text-[8px] font-normal uppercase tracking-wider text-cyan/70"
              onClick={() => setRenaming(true)}
            >
              editar
            </button>
          </span>
        )
      }
      subtitle={`${bot.rank_label} · ${bot.trait.name} · ${bot.status === "active" ? "minando" : bot.status === "awakening" ? "despertando" : "en stasis"}`}
      tone={bot.status === "awakening" ? "cyan" : "default"}
    >
      {renaming ? (
        <div className="space-y-2">
          <label className="field-label" htmlFor="bot-name">
            Nombre (2–20 caracteres)
          </label>
          <input
            id="bot-name"
            className="field"
            value={name}
            maxLength={20}
            onChange={(event) => setName(event.target.value)}
            autoFocus
          />
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-secondary flex-1"
              onClick={() => {
                setRenaming(false);
                setName(bot.name);
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary flex-1"
              disabled={Boolean(busy) || name.trim().length < 2}
              onClick={rename}
            >
              {busy === "rename" ? "Guardando…" : "Guardar"}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div
            className="relative overflow-hidden rounded-2xl border p-3"
            style={{
              borderColor: `${bot.rank_color}33`,
              background: `radial-gradient(120% 90% at 50% 0%, ${bot.rank_color}16, transparent 62%), rgba(4,8,10,.5)`,
            }}
          >
            <div className="flex items-center gap-3">
              <RobotAvatar
                species={bot.species}
                rankColor={bot.rank_color}
                status={bot.status}
                size={86}
                className={cn(
                  bot.liveCareState === "critical" && "is-critical",
                  bot.status === "awakening" && "is-sleeping",
                )}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Pill color={bot.rank_color}>{bot.rank_label}</Pill>
                  <Pill>{bot.species}</Pill>
                  {bot.status === "active" && (
                    <Pill color={bot.liveCareState === "optimal" ? "#b6ff2e" : "#ffb020"}>
                      {Math.round(carePercent)}% rendimiento
                    </Pill>
                  )}
                </div>
                <p className="mt-1.5 text-[10px] leading-relaxed text-muted">{bot.trait.description}</p>
                <div className="mt-2 flex items-center gap-1.5">
                  <span className="mono text-[9px] text-white/50">LV {bot.level}</span>
                  <div className="flex-1">
                    <Progress value={bot.xp_needed > 0 ? (bot.xp / bot.xp_needed) * 100 : 100} />
                  </div>
                  <span className="mono text-[8px] text-white/30">
                    {Math.round(bot.xp)}/{bot.xp_needed || "MAX"}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-1.5">
              <div className="panel-inset px-2 py-1.5">
                <p className="mono text-[7px] uppercase tracking-wider text-white/35">Vida</p>
                <p className="mono mt-0.5 text-[11px] font-bold text-text">
                  {bot.lifespanRemaining !== null ? formatDuration(bot.lifespanRemaining) : "∞"}
                </p>
              </div>
              <div className="panel-inset px-2 py-1.5">
                <p className="mono text-[7px] uppercase tracking-wider text-white/35">XP/h</p>
                <p className="mono mt-0.5 text-[11px] font-bold text-cyan">
                  +{formatDecimal(bot.xp_multiplier * config.ranks[bot.rank].xp_per_hour)}
                </p>
              </div>
              <div className="panel-inset px-2 py-1.5">
                <p className="mono text-[7px] uppercase tracking-wider text-white/35">Mentores</p>
                <p className="mono mt-0.5 text-[11px] font-bold text-lime">
                  +{formatDecimal(bot.mentor_xp_per_hour)}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            {statKeys.map((stat) => (
              <StatRow
                key={stat}
                label={config.stat_labels[stat].label}
                short={config.stat_labels[stat].short}
                color={config.stat_labels[stat].color}
                value={bot.liveStats[stat]}
                critical={config.critical_threshold}
                optimal={config.optimal_threshold}
              />
            ))}
          </div>

          {bot.status === "stasis" ? (
            <div className="panel-inset p-3">
              <div className="flex items-start gap-2">
                <LockIcon size={14} className="mt-0.5 text-amber" />
                <div className="flex-1">
                  <p className="text-[11.5px] font-bold">Robot en stasis</p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-muted">
                    {me.first_activation_ready ? (
                      <>
                        Tu primer robot empieza a minar al instante, sin espera. A partir del
                        segundo, el despertar tarda{" "}
                        <span className="text-cyan">{config.awaken.hours} h</span> y puedes
                        acelerarlo con Botcoins o anuncios.
                      </>
                    ) : (
                      <>
                        Actívalo para ocupar una ranura. El despertar tarda{" "}
                        <span className="text-cyan">{config.awaken.hours} h</span>; puedes
                        acelerarlo con Botcoins o anuncios.
                      </>
                    )}
                  </p>
                  {noFreeSlot ? (
                    <p className="mt-1.5 text-[10px] leading-relaxed text-amber/80">
                      Taller lleno ({slotsUsed}/{me.user.slots} ranuras). Compra otra ranura en la
                      Tienda o espera a que un robot termine su vida útil.
                    </p>
                  ) : null}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-block mt-2.5"
                onClick={activate}
                disabled={Boolean(busy) || noFreeSlot}
              >
                {busy === "activate"
                  ? "Activando…"
                  : noFreeSlot
                    ? "Sin ranuras libres"
                    : me.first_activation_ready
                      ? "Activar y minar"
                      : "Activar robot"}
              </button>
            </div>
          ) : null}

          {bot.status === "awakening" ? (
            <div className="panel-inset p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="mono text-[8px] uppercase tracking-wider text-cyan/70">Despertar en</p>
                  <p className="mono mt-1 text-[22px] font-black leading-none text-cyan text-glow-cyan">
                    {formatClock(awakensIn)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="mono text-[8px] text-muted">Acelerado con anuncios</p>
                  <p className="mono mt-1 text-[11px] text-text">
                    {bot.ads_speedup}/{config.awaken.max_ads}
                  </p>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={speedupAd}
                  disabled={adBusy || bot.ads_speedup >= config.awaken.max_ads}
                >
                  <PlayIcon size={12} /> −1 h
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={speedupCoins}
                  disabled={Boolean(busy) || awakenCost <= 0}
                >
                  {busy === "coins" ? "…" : `${formatCoins(awakenCost)} BC`}
                </button>
              </div>
              <p className="mt-1.5 text-center text-[9px] text-white/35">
                Cada anuncio recorta 1 hora (máx. {config.awaken.max_ads}). Los Botcoins aceleran todo de golpe.
              </p>
            </div>
          ) : null}

          {bot.status === "active" ? (
            <div className="panel-inset p-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="kicker">Ritmo actual</p>
                  <p className="mono mt-1 text-[17px] font-extrabold text-lime">
                    {formatDecimal(bot.liveRate)} <span className="text-[9px] text-muted">BC/h</span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="kicker">Ritmo óptimo</p>
                  <p className="mono mt-1 text-[12px] text-white/60">
                    {formatDecimal(bot.optimal_rate_per_hour)} BC/h
                  </p>
                  <p className="mono mt-0.5 text-[8px] text-white/30">
                    {bot.critical_in_seconds !== null
                      ? `crítico en ${formatDuration(bot.critical_in_seconds)}`
                      : "sin riesgo"}
                  </p>
                </div>
              </div>
              {boost > 1 ? (
                <p className="mono mt-1.5 text-[8px] text-cyan/70">
                  <BoltIcon size={8} className="inline" /> Boost XP x{boost} activo
                </p>
              ) : null}
            </div>
          ) : null}

          {bot.status !== "stasis" ? (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="kicker">Cuidados</p>
                <span className="mono text-[8px] text-white/30">compra o desbloquea con anuncios</span>
              </div>
              <div className="space-y-2.5">
                {statKeys.map((stat) => {
                  const color = config.stat_labels[stat].color;
                  return (
                    <div key={stat}>
                      <p className="mono mb-1 text-[8px] font-bold uppercase tracking-[0.14em]" style={{ color }}>
                        {config.stat_labels[stat].label}
                      </p>
                      <div className="space-y-1">
                        {itemsByStat[stat].map((item) => {
                          const owned = me.inventory[item.key] ?? 0;
                          const progress = me.ad_progress[`care:${item.key}`];
                          const adTarget = item.ads ?? 0;
                          return (
                            <div
                              key={item.key}
                              className="flex items-center gap-2 rounded-lg border border-white/5 bg-white/[0.015] px-2 py-1.5"
                            >
                              <span
                                className="stat-dot"
                                style={{ background: color, opacity: 0.4 + item.restore / 160 }}
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-[10.5px] font-semibold text-white/85">
                                  +{item.restore}% <span className="text-white/35">·</span>{" "}
                                  <span className="mono text-[8.5px] text-white/45">{formatCoins(item.price)} BC</span>
                                </p>
                                <p className="mono text-[8px] text-white/30">
                                  {owned > 0
                                    ? `tienes ${owned}`
                                    : adTarget > 0
                                      ? progress
                                        ? `anuncios ${progress.progress}/${progress.target}`
                                        : `${adTarget} anuncios para desbloquear`
                                      : "solo Botcoins"}
                                </p>
                              </div>
                              {owned > 0 ? (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-xs"
                                  onClick={() => applyItem(item)}
                                  disabled={Boolean(busy)}
                                >
                                  {busy === `use-${item.key}` ? "…" : "USAR"}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-xs"
                                  onClick={() => buyItem(item)}
                                  disabled={Boolean(busy)}
                                >
                                  {busy === `buy-${item.key}` ? "…" : "COMPRAR"}
                                </button>
                              )}
                              {owned === 0 && adTarget > 0 ? (
                                <button
                                  type="button"
                                  className="icon-btn"
                                  style={{ width: 30, height: 30, minWidth: 30 }}
                                  onClick={() => unlockWithAd(item)}
                                  disabled={adBusy}
                                  aria-label={`Ver anuncio para ${item.label}`}
                                >
                                  <PlayIcon size={12} />
                                </button>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-center text-[9px] leading-relaxed text-white/30">
                Cada cuidado otorga XP al robot y a tu perfil. Los anuncios tardan{" "}
                {config.app.ads.min_watch_seconds}s y se verifican en el servidor.
              </p>
            </div>
          ) : null}

          <div className="panel-flat flex items-center gap-2 p-2.5">
            <GiftIcon size={14} className="text-amber" />
            <p className="text-[9.5px] leading-relaxed text-muted">
              Al terminar su vida útil, {bot.name} se convierte en mentor y regala{" "}
              <span className="text-amber">{formatDecimal(config.ranks[bot.rank].mentor_xp)} XP/h</span>{" "}
              pasiva a la flota.
            </p>
            <CheckIcon size={14} className="ml-auto shrink-0 text-lime/60" />
          </div>

          <div className="flex items-center justify-center gap-1.5 text-[9px] text-white/25">
            <CoinIcon size={10} />
            <span>Total minado por este robot: {formatCoins(bot.total_mined)} BC</span>
            <ClockIcon size={10} className="ml-2" />
            <span>{formatDuration(bot.lifespan_days * 86400)} de vida</span>
          </div>
        </div>
      )}
    </Sheet>
  );
}
