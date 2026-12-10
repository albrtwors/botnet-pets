"use client";

import type { CSSProperties } from "react";

import { RobotAvatar } from "@/components/RobotAvatar";
import { ClockIcon, FlameIcon, LockIcon } from "@/components/icons";
import { careMultiplier } from "@/lib/economy";
import { cn, formatClock, formatDecimal, formatDuration } from "@/lib/format";
import type { GameConfig, LiveBot, StatKey } from "@/lib/types";

const STATUS_LABEL: Record<LiveBot["status"], string> = {
  active: "Minando",
  awakening: "Despertando",
  stasis: "En stasis",
  mentor: "Mentor",
};

const STATUS_CLASS: Record<LiveBot["status"], string> = {
  active: "active",
  awakening: "sleeping",
  stasis: "stasis",
  mentor: "stasis",
};

export function BotCard({
  bot,
  config,
  onClick,
}: {
  bot: LiveBot;
  config: GameConfig;
  onClick: () => void;
}) {
  const critical = bot.liveCareState === "critical";
  const optimal = bot.liveCareState === "optimal";
  const style = { "--rank-color": bot.rank_color } as CSSProperties;
  const statKeys = config.stats as StatKey[];

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "bot-card text-left",
        critical && "is-critical",
        bot.status === "awakening" && "is-sleeping",
      )}
      style={style}
    >
      <div className="flex items-start justify-between gap-1.5">
        <div className="min-w-0">
          <p className="truncate text-[12px] font-bold leading-tight text-text">{bot.name}</p>
          <div className="mt-0.5 flex items-center gap-1">
            <span className="rank-pill">{bot.rank_label}</span>
            <span className="mono text-[8px] text-muted">LV{bot.level}</span>
          </div>
        </div>
        <span className={cn("status-pill", critical ? "critical" : STATUS_CLASS[bot.status])}>
          {bot.status === "active" && <FlameIcon size={8} />}
          {bot.status === "awakening" && <ClockIcon size={8} />}
          {bot.status === "stasis" && <LockIcon size={8} />}
          {critical ? "Crítico" : STATUS_LABEL[bot.status]}
        </span>
      </div>

      <div className="robot-stage">
        <RobotAvatar
          species={bot.species}
          rankColor={bot.rank_color}
          status={bot.status}
          className={cn("pointer-events-none", critical && "is-critical")}
          size={86}
        />
      </div>

      {bot.status === "active" ? (
        <div className="mono flex items-baseline justify-between gap-1">
          <span className="text-[13px] font-extrabold text-lime" style={{ letterSpacing: "-0.02em" }}>
            +{formatDecimal(bot.liveRate)}
          </span>
          <span className="text-[8px] text-muted">BC/h</span>
          <span
            className="ml-auto text-[8px]"
            style={{
              color: critical ? "var(--danger)" : optimal ? "var(--lime)" : "var(--muted)",
            }}
          >
            {Math.round(careMultiplier(bot.liveStats, config) * 100)}%
          </span>
        </div>
      ) : bot.status === "awakening" ? (
        <div className="flex items-center justify-between">
          <span className="mono text-[10px] text-cyan">{formatClock(bot.awakenRemaining)}</span>
          <span className="mono text-[7.5px] uppercase tracking-wider text-muted">despertar</span>
        </div>
      ) : (
        <div className="flex items-center justify-between">
          <span className="mono text-[9px] text-amber">Listo para activar</span>
          <span className="mono text-[7.5px] text-muted">24h</span>
        </div>
      )}

      <div className="mt-2 space-y-1">
        {statKeys.map((stat) => {
          const value = bot.liveStats[stat];
          const color = config.stat_labels[stat].color;
          return (
            <div key={stat} className="flex items-center gap-1.5">
              <span className="mono w-[22px] text-[6.5px] font-bold tracking-wider text-muted">
                {config.stat_labels[stat].short}
              </span>
              <div className="mini-bar flex-1">
                <span
                  style={{
                    width: `${Math.max(0, Math.min(100, value))}%`,
                    background: color,
                    boxShadow: value < config.critical_threshold ? "none" : `0 0 6px ${color}66`,
                    opacity: value < config.critical_threshold ? 0.5 : 1,
                  }}
                />
              </div>
              <span
                className="mono w-[22px] text-right text-[7px]"
                style={{ color: value < config.critical_threshold ? "var(--danger)" : "var(--muted)" }}
              >
                {Math.round(value)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between border-t border-white/5 pt-1.5">
        <span className="mono text-[7px] uppercase tracking-wider text-white/30">
          {bot.lifespanRemaining !== null ? formatDuration(bot.lifespanRemaining) : "∞"}
        </span>
        {bot.status === "active" && !critical && bot.liveCareState !== "optimal" ? (
          <span className="mono text-[7px] text-amber/70">cuidar</span>
        ) : bot.status === "active" && optimal ? (
          <span className="mono text-[7px] text-lime/70">óptimo +10%</span>
        ) : (
          <span className="mono text-[7px] text-white/30">{bot.trait.name}</span>
        )}
      </div>
    </button>
  );
}
