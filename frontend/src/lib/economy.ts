import type {
  Bot,
  BotStats,
  CareState,
  GameConfig,
  LiveBot,
  Me,
  StatKey,
} from "./types";

export function statFactor(value: number, config: GameConfig): number {
  if (value < config.critical_threshold) return 0;
  if (value >= config.optimal_threshold) return 1;
  const normalized =
    (value - config.critical_threshold) / (config.optimal_threshold - config.critical_threshold);
  return normalized ** 3;
}

export function careMultiplier(stats: BotStats, config: GameConfig): number {
  let factor = 1;
  for (const stat of config.stats) {
    if (stats[stat] < config.critical_threshold) return 0;
    factor *= statFactor(stats[stat], config);
  }
  if (config.stats.every((stat) => stats[stat] >= 99.99)) factor *= config.pristine_bonus;
  return factor;
}

export function careState(stats: BotStats, config: GameConfig, status: Bot["status"]): CareState {
  if (status === "awakening") return "sleeping";
  if (status === "stasis") return "stasis";
  if (config.stats.some((stat) => stats[stat] < config.critical_threshold)) return "critical";
  if (config.stats.every((stat) => stats[stat] >= config.optimal_threshold)) return "optimal";
  return "degraded";
}

export interface Projection {
  bots: LiveBot[];
  balance: number;
  hourly: number;
  earned: number;
}

export function projectBots(me: Me, elapsedSeconds: number): Projection {
  const config = me.config;
  const elapsed = Math.max(0, Math.min(elapsedSeconds, 900));
  const bots: LiveBot[] = [];
  let earnedTotal = 0;
  let hourly = 0;

  for (const bot of me.bots) {
    const liveStats: BotStats = { ...bot.stats };
    let earned = 0;

    if (bot.status === "active" && elapsed > 0) {
      const steps = Math.max(1, Math.min(30, Math.ceil(elapsed / 60)));
      const dt = elapsed / steps;
      for (let i = 0; i < steps; i += 1) {
        const startFactor = careMultiplier(liveStats, config);
        for (const stat of config.stats) {
          liveStats[stat] = Math.max(
            0,
            liveStats[stat] - bot.decay_per_hour[stat] * (dt / 3600),
          );
        }
        const endFactor = careMultiplier(liveStats, config);
        earned += bot.optimal_rate_per_hour * ((startFactor + endFactor) / 2) * (dt / 3600);
      }
    }

    const liveFactor = careMultiplier(liveStats, config);
    const liveRate = bot.status === "active" ? bot.optimal_rate_per_hour * liveFactor : 0;
    hourly += liveRate;
    const earnedInt = Math.floor(earned);
    earnedTotal += earnedInt;

    bots.push({
      ...bot,
      liveStats,
      liveRate,
      liveCareState: careState(liveStats, config, bot.status),
      earnedSince: earnedInt,
      awakenRemaining: Math.max(0, bot.awaken_remaining_seconds - elapsed),
      lifespanRemaining:
        bot.lifespan_remaining_seconds === null
          ? null
          : Math.max(0, bot.lifespan_remaining_seconds - elapsed),
    });
  }

  return {
    bots,
    balance: me.user.balance + earnedTotal,
    hourly,
    earned: earnedTotal,
  };
}

export function untilCritical(bot: LiveBot, config: GameConfig): number | null {
  if (bot.status !== "active") return null;
  let min: number | null = null;
  for (const stat of config.stats) {
    const rate = bot.decay_per_hour[stat] / 3600;
    if (rate <= 0) continue;
    const remaining = Math.max(0, bot.liveStats[stat] - config.critical_threshold);
    const seconds = remaining / rate;
    if (min === null || seconds < min) min = seconds;
  }
  return min === null ? null : Math.floor(min);
}

export function restoreTarget(
  current: number,
  item: { restore: number; stat: StatKey },
): number {
  return Math.min(100, current + item.restore);
}

export const STAT_ORDER: StatKey[] = ["oil", "battery", "maintenance"];
