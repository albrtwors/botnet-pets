"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { ApiError, api, getToken, setToken } from "@/lib/api";
import { projectBots, type Projection } from "@/lib/economy";
import { getInitData, getStartParam, initTelegram } from "@/lib/telegram";
import type { Me } from "@/lib/types";

interface GameContextValue {
  me: Me | null;
  live: Projection;
  loading: boolean;
  authError: string | null;
  elapsed: number;
  refresh: () => Promise<void>;
  run: <T extends { me?: Me }>(promise: Promise<T>) => Promise<T>;
  retry: () => void;
}

const EMPTY_LIVE: Projection = { bots: [], balance: 0, hourly: 0, earned: 0 };

const GameContext = createContext<GameContextValue | null>(null);

export function useGame() {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error("useGame must be used inside GameProvider");
  return ctx;
}

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function waitForInitData(timeoutMs = 2500): Promise<boolean> {
  if (getInitData()) return true;
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    await sleep(150);
    if (getInitData()) return true;
  }
  return Boolean(getInitData());
}

export function GameProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [anchor, setAnchor] = useState(0);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const booting = useRef(false);
  const refreshing = useRef(false);

  const apply = useCallback((next: Me) => {
    setMe(next);
    setAnchor(Date.now());
    setAuthError(null);
  }, []);

  const bootstrap = useCallback(async () => {
    if (booting.current) return;
    booting.current = true;
    setLoading(true);
    setAuthError(null);
    try {
      initTelegram();
      const hasInit = await waitForInitData();
      if (!hasInit) {
        setAuthError("Abre Botnet Pets desde Telegram para iniciar sesión.");
        return;
      }
      const existing = getToken();
      if (existing) {
        try {
          const fresh = await api.me();
          apply(fresh);
          return;
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 401) throw error;
          setToken(null);
        }
      }
      const response = await api.authTelegram(getStartParam());
      setToken(response.token);
      apply(response.me);
    } catch (error) {
      setToken(null);
      const message =
        error instanceof ApiError
          ? error.message
          : "No se pudo iniciar la Mini App. Intenta de nuevo.";
      setAuthError(message);
    } finally {
      booting.current = false;
      setLoading(false);
    }
  }, [apply]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const refresh = useCallback(async () => {
    if (!me || refreshing.current) return;
    refreshing.current = true;
    try {
      const fresh = await api.me();
      apply(fresh);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setToken(null);
        setMe(null);
        void bootstrap();
      }
    } finally {
      refreshing.current = false;
    }
  }, [apply, bootstrap, me]);

  useEffect(() => {
    if (!me) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [me, refresh]);

  const run = useCallback(
    async <T extends { me?: Me }>(promise: Promise<T>): Promise<T> => {
      try {
        const response = await promise;
        if (response?.me) apply(response.me);
        return response;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          setToken(null);
          setMe(null);
          void bootstrap();
        }
        throw error;
      }
    },
    [apply, bootstrap],
  );

  const elapsed = me && anchor ? Math.max(0, (clock - anchor) / 1000) : 0;
  const live = useMemo(
    () => (me ? projectBots(me, elapsed) : EMPTY_LIVE),
    [me, elapsed],
  );

  const value = useMemo<GameContextValue>(
    () => ({
      me,
      live,
      loading,
      authError,
      elapsed,
      refresh,
      run,
      retry: () => {
        void bootstrap();
      },
    }),
    [me, live, loading, authError, elapsed, refresh, run, bootstrap],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}
