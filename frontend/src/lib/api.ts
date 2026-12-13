import { getInitData, getStartParam } from "./telegram";
import type {
  AdCompletion,
  AdSession,
  AdSessionStatus,
  DailyState,
  Me,
  SocialResponse,
  StarInvoice,
  WithdrawalRecord,
} from "./types";

const BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000").replace(/\/$/, "");
const TOKEN_KEY = "botnet_pets_session";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = "error") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem(TOKEN_KEY, token);
  else window.localStorage.removeItem(TOKEN_KEY);
}

function idempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

interface RequestOptions {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  auth?: boolean;
  idempotent?: boolean;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true, idempotent = method === "POST", signal } = options;
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Telegram-Init-Data": getInitData(),
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth) {
    const token = getToken();
    if (!token) throw new ApiError("No hay sesión activa.", 401, "missing_session");
    headers.Authorization = `Bearer ${token}`;
  }
  if (idempotent) headers["Idempotency-Key"] = idempotencyKey();

  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
      cache: "no-store",
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError(
      "No se pudo conectar con el taller. Revisa tu conexión.",
      0,
      "network_error",
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // no json body
  }

  if (!response.ok) {
    const err = (payload as { error?: { message?: string; code?: string } })?.error;
    throw new ApiError(
      err?.message || `Error ${response.status}`,
      response.status,
      err?.code || "http_error",
    );
  }

  return payload as T;
}

export const api = {
  authTelegram(startParam?: string | null): Promise<{
    token: string;
    is_new: boolean;
    is_dev: boolean;
    me: Me;
  }> {
    return request("/api/auth/telegram", {
      method: "POST",
      auth: false,
      idempotent: false,
      body: { start_param: startParam ?? getStartParam() ?? undefined },
    });
  },

  me(): Promise<Me> {
    return request<Me>("/api/me");
  },

  freeRoll(): Promise<{ me: Me; bot: { id: number; name: string } }> {
    return request("/api/bots/free-roll", { method: "POST" });
  },

  activateBot(botId: number): Promise<{ me: Me }> {
    return request(`/api/bots/${botId}/activate`, { method: "POST" });
  },

  useItem(botId: number, itemKey: string): Promise<{ me: Me }> {
    return request(`/api/bots/${botId}/use-item`, {
      method: "POST",
      body: { item_key: itemKey },
    });
  },

  renameBot(botId: number, name: string): Promise<{ me: Me }> {
    return request(`/api/bots/${botId}/rename`, { method: "POST", body: { name } });
  },

  awakenSpeedup(botId: number): Promise<{ me: Me }> {
    return request(`/api/bots/${botId}/awaken/speedup`, { method: "POST" });
  },

  buyCare(itemKey: string): Promise<{ me: Me; quantity: number }> {
    return request(`/api/shop/care/${itemKey}`, { method: "POST" });
  },

  buyBoost(boostKey: string): Promise<{ me: Me }> {
    return request(`/api/shop/boost/${boostKey}`, { method: "POST" });
  },

  buySlot(): Promise<{ me: Me }> {
    return request("/api/shop/slot", { method: "POST" });
  },

  craftNormal(): Promise<{ me: Me; bot: { id: number; name: string; rank: string } }> {
    return request("/api/shop/craft-normal", { method: "POST" });
  },

  claimDaily(): Promise<{ me: Me; daily: DailyState }> {
    return request("/api/rewards/daily/claim", { method: "POST" });
  },

  startAd(purpose: string, target: string | number): Promise<{ session: AdSession }> {
    return request("/api/ads/start", {
      method: "POST",
      idempotent: false,
      body: { purpose, target: String(target) },
    });
  },

  completeAd(sessionToken: string): Promise<{ me: Me; completion: AdCompletion }> {
    return request("/api/ads/complete", {
      method: "POST",
      idempotent: false,
      body: { session_token: sessionToken },
    });
  },

  adSession(sessionToken: string): Promise<{ session: AdSessionStatus }> {
    return request(`/api/ads/sessions/${encodeURIComponent(sessionToken)}`);
  },

  social(): Promise<SocialResponse> {
    return request("/api/social");
  },

  leaderboards(): Promise<SocialResponse["leaderboards"]> {
    return request("/api/leaderboards");
  },

  starsInvoice(product: "golden_machine" | "celestial_machine"): Promise<StarInvoice> {
    return request("/api/stars/invoice", { method: "POST", body: { product } });
  },

  starsDevPay(paymentId: number): Promise<{ me: Me; status: string }> {
    return request("/api/stars/dev/pay", { method: "POST", body: { payment_id: paymentId } });
  },

  setWallet(address: string): Promise<{ me: Me }> {
    return request("/api/profile/wallet", { method: "POST", body: { address } });
  },

  unlinkWallet(): Promise<{ me: Me }> {
    return request("/api/profile/wallet", { method: "DELETE" });
  },

  requestWithdrawal(amount: number, walletAddress?: string): Promise<{ me: Me; withdrawal: WithdrawalRecord }> {
    return request("/api/withdrawals", {
      method: "POST",
      body: { amount, wallet_address: walletAddress },
    });
  },

  withdrawals(): Promise<{ withdrawals: WithdrawalRecord[] }> {
    return request("/api/withdrawals");
  },
};
