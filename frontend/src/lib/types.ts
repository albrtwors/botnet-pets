export type RankKey = "common" | "uncommon" | "rare" | "legendary";
export type StatKey = "oil" | "battery" | "maintenance";
export type BotStatus = "stasis" | "awakening" | "active" | "mentor";
export type CareState = "optimal" | "degraded" | "critical" | "sleeping" | "stasis";

export interface BotStats {
  oil: number;
  battery: number;
  maintenance: number;
}

export interface Trait {
  key: string;
  name: string;
  description: string;
  production_mult: number;
  drain: Record<StatKey, number>;
  xp_mult: number;
}

export interface RankConfig {
  key: RankKey;
  label: string;
  tier: number;
  base_rate: number;
  lifespan_days: number;
  xp_per_hour: number;
  mentor_xp: number;
  decay: Record<StatKey, number>;
  color: string;
  glow: string;
}

export interface SpeciesConfig {
  key: string;
  name: string;
  body: number;
  accent: string;
}

export interface Bot {
  id: number;
  name: string;
  species: string;
  rank: RankKey;
  rank_label: string;
  rank_color: string;
  trait: Trait;
  level: number;
  xp: number;
  xp_needed: number;
  stats: BotStats;
  status: BotStatus;
  slot_index: number | null;
  awaken_at: number | null;
  awaken_remaining_seconds: number;
  ads_speedup: number;
  lifespan_days: number;
  dies_at: number | null;
  lifespan_remaining_seconds: number | null;
  total_mined: number;
  last_calculated_at: number;
  activated_at: number | null;
  care_multiplier: number;
  care_percent: number;
  optimal_rate_per_hour: number;
  current_rate_per_hour: number;
  decay_per_hour: Record<StatKey, number>;
  critical_in_seconds: number | null;
  xp_multiplier: number;
  mentor_xp_per_hour: number;
  care_state: CareState;
  awaken_coin_cost: number;
  needs_name?: boolean;
  is_initial?: boolean;
}

export interface LiveBot extends Bot {
  liveStats: BotStats;
  liveRate: number;
  liveCareState: CareState;
  earnedSince: number;
  awakenRemaining: number;
  lifespanRemaining: number | null;
}

export interface User {
  id: number;
  telegram_id: string;
  username: string | null;
  first_name: string;
  last_name: string | null;
  photo_url: string | null;
  is_premium: boolean;
  balance: number;
  total_mined: number;
  weekly_mined: number;
  level: number;
  xp: number;
  xp_into_level: number;
  xp_needed: number;
  slots: number;
  referral_code: string;
  referral_earnings: number;
  wallet_address: string | null;
  streak_day: number;
  last_claim_date: string | null;
  created_at: number;
  ad_count: number;
  ad_limit: number;
}

export interface Mentor {
  id: number;
  name: string;
  species: string;
  rank: RankKey;
  rank_label: string;
  level: number;
  xp_bonus_per_hour: number;
  retired_at: number;
}

export interface CareItem {
  key: string;
  stat: StatKey;
  restore: number;
  price: number;
  label: string;
  size: "small" | "medium" | "full";
  ads: number | null;
}

export interface BoostConfig {
  key: string;
  label: string;
  description: string;
  multiplier: number;
  duration: number;
  price: number;
  hours: number;
}

export interface MachineConfig {
  key: string;
  label: string;
  description: string;
  odds: Partial<Record<RankKey, number>>;
  pieces_required: number | null;
  stars: number;
}

export interface DailyReward {
  day: number;
  coins: number;
  items: Record<string, number>;
  pieces: number;
  label: string;
}

export interface DailyClaim {
  id: number;
  day: number;
  reward: DailyReward;
  doubled: boolean;
  double_ads_done: number;
  double_ads_required: number;
  double_available: boolean;
}

export interface DailyState {
  today: string;
  can_claim: boolean;
  claimed_today: boolean;
  next_day: number | null;
  cycle_day: number;
  completed_days: number[];
  streak: number;
  claim: DailyClaim | null;
  double_ads_required: number;
  claimed?: {
    id: number;
    day: number;
    reward: DailyReward;
    coins: number;
  };
}

export interface Invitee {
  id: number;
  created_at: number;
  bonus_paid: number;
  commission_total: number;
  username: string | null;
  first_name: string;
  photo_url: string | null;
  level: number;
  activated: number;
}

export interface WithdrawalRecord {
  id: number;
  amount: number;
  fee: number;
  net_amount: number;
  wallet_address: string;
  status: "pending" | "approved" | "rejected";
  tx_hash?: string | null;
  note?: string | null;
  reference?: string;
  created_at: number;
  reviewed_at?: number | null;
}

export interface ActiveBoost {
  key: string;
  label: string;
  multiplier: number;
  expires_at: number;
  remaining_seconds: number;
}

export interface AppConfig {
  env: string;
  withdraw: {
    threshold: number;
    min_amount: number;
    fee_percent: number;
    ton_per_million: number;
  };
  referrals: {
    signup_bonus: number;
    commission_percent: number;
    production_percent: number;
    production_cap_percent: number;
    bot_username: string;
  };
  ads: {
    enabled: boolean;
    min_watch_seconds: number;
    daily_limit: number;
    simulated: boolean;
    provider?: string;
    server_verification?: boolean;
    require_postback?: boolean;
  };
  stars: {
    golden_price: number;
    celestial_price: number;
    simulation: boolean;
  };
}

export interface GameConfig {
  ranks: Record<RankKey, RankConfig>;
  rank_order: RankKey[];
  stats: StatKey[];
  stat_labels: Record<StatKey, { label: string; short: string; color: string }>;
  critical_threshold: number;
  optimal_threshold: number;
  pristine_bonus: number;
  traits: Record<RankKey, Trait[]>;
  species: SpeciesConfig[];
  care_items: Record<string, CareItem>;
  boosts: Record<string, BoostConfig>;
  machines: Record<string, MachineConfig>;
  machine_piece_key: string;
  slot_prices: Record<string, number>;
  max_slots: number;
  daily_rewards: DailyReward[];
  awaken: {
    hours: number;
    ad_hours: number;
    max_ads: number;
    coin_cost_per_hour: number;
  };
  max_bot_level: number;
  app: AppConfig;
  withdraw_threshold: number;
}

export interface Me {
  server_time: number;
  user: User;
  bots: Bot[];
  mentors: Mentor[];
  inventory: Record<string, number>;
  machine_pieces: number;
  boosts: ActiveBoost[];
  daily: DailyState;
  referrals: {
    count: number;
    earnings: number;
    code: string;
    link: string;
    production_bonus_percent: number;
    invitees: Invitee[];
  };
  leaderboard: {
    weekly_rank: number;
    weekly_value: number;
    global_rank: number;
    global_value: number;
  };
  withdrawal: {
    threshold: number;
    eligible: boolean;
    fee_percent: number;
    fee_estimate: number;
    net_estimate: number;
    ton_estimate: number;
    history: WithdrawalRecord[];
    wallet_connected: boolean;
  };
  stats: {
    active_bots: number;
    awakening_bots: number;
    stasis_bots: number;
    mentors: number;
    hourly_estimate: number;
    optimal_hourly: number;
    referral_count: number;
    machine_pieces: number;
  };
  free_roll_available: boolean;
  first_activation_ready: boolean;
  next_slot_price: number | null;
  ad_progress: Record<string, { progress: number; target: number }>;
  config: GameConfig;
}

export interface LeaderboardEntry {
  rank: number;
  user_id: number;
  username: string | null;
  first_name: string;
  photo_url: string | null;
  level: number;
  score: number;
  is_me?: boolean;
}

export interface SocialResponse {
  referrals: {
    count: number;
    earnings: number;
    bonus_total: number;
    commission_total: number;
    production_bonus_percent: number;
    invitees: Invitee[];
  };
  me: {
    weekly_rank: number;
    weekly_value: number;
    global_rank: number;
    global_value: number;
  };
  leaderboards: {
    week_start: string;
    weekly: LeaderboardEntry[];
    global: LeaderboardEntry[];
  };
  server_time: number;
}

export interface AdSession {
  session_token: string;
  purpose: string;
  target: unknown;
  min_seconds: number;
  expires_in: number;
  daily_ads_used: number;
  daily_ads_limit: number;
}

export interface AdCompletion {
  replayed: boolean;
  session_token: string;
  pending_verification?: boolean;
  result: {
    kind: string;
    granted?: boolean;
    item_key?: string;
    progress?: number;
    target?: number;
    doubled?: boolean;
    double_ads_done?: number;
    double_granted?: { coins: number; reward?: DailyReward } | null;
    bot_id?: number;
    remaining_seconds?: number;
    error?: string;
  };
  daily_ads_used: number;
  daily_ads_limit: number;
}

export interface AdSessionStatus {
  session_token: string;
  status: "pending" | "completed" | "expired";
  purpose: string;
  result: AdCompletion["result"] | null;
}

export interface StarInvoice {
  payment_id: number;
  product: string;
  machine: string;
  stars: number;
  payload: string;
  simulation: boolean;
  invoice_link: string | null;
}
