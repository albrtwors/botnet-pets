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

import { ADS_SIMULATED, REAL_ADS_ENABLED, showRewardedAd } from "@/lib/ads";
import { ApiError, api } from "@/lib/api";
import { formatDuration } from "@/lib/format";
import { haptic } from "@/lib/telegram";
import type { AdCompletion, AdSession } from "@/lib/types";
import { useGame } from "@/providers/GameProvider";
import { useToast } from "@/providers/ToastProvider";

interface AdRequest {
  purpose: "awaken" | "care_unlock" | "double_daily";
  target: string | number;
  title?: string;
}

interface AdContextValue {
  runAd: (request: AdRequest) => Promise<AdCompletion | null>;
  busy: boolean;
}

const AdContext = createContext<AdContextValue | null>(null);

export function useAd() {
  const ctx = useContext(AdContext);
  if (!ctx) throw new Error("useAd must be used inside AdProvider");
  return ctx;
}

type Phase = "starting" | "watching" | "completing" | "done" | "error";
type AdResult = AdCompletion["result"];

function sleep(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function adErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : "";
  if (/close|skip|cancel/i.test(raw)) {
    return "Cerraste el anuncio antes de terminar. No hay recompensa.";
  }
  if (/no ad|not found|fill|unavailable|load|network|timeout/i.test(raw)) {
    return "No hay anuncios disponibles ahora. Intenta de nuevo en unos minutos.";
  }
  return "El anuncio no se completó. Intenta de nuevo.";
}

/** Polls the server after a postback-only completion. */
async function waitForPostback(
  sessionToken: string,
  timeoutMs = 25_000,
): Promise<AdResult | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(2_000);
    try {
      const { session } = await api.adSession(sessionToken);
      if (session.status === "completed") return session.result;
      if (session.status === "expired") return null;
    } catch {
      // Keep polling; transient network errors are expected on mobile.
    }
  }
  return null;
}

export function AdProvider({ children }: { children: ReactNode }) {
  const { run, me, refresh } = useGame();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("starting");
  const [session, setSession] = useState<AdSession | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [message, setMessage] = useState("");
  const [title, setTitle] = useState("Anuncio");
  const resolveRef = useRef<((value: AdCompletion | null) => void) | null>(null);
  const finishing = useRef(false);
  const mounted = useRef(true);
  const startedFor = useRef<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const closeWith = useCallback((value: AdCompletion | null, delay: number) => {
    window.setTimeout(() => {
      if (!mounted.current) return;
      setOpen(false);
      resolveRef.current?.(value);
      resolveRef.current = null;
    }, delay);
  }, []);

  const failAd = useCallback(
    (text: string) => {
      setMessage(text);
      setPhase("error");
      toast(text, "error");
      closeWith(null, 1_800);
    },
    [closeWith, toast],
  );

  const describe = useCallback((result: AdResult): string => {
    let text = "Anuncio completado.";
    if (result.kind === "awaken") {
      text = "Despertar acelerado: −1 hora.";
    } else if (result.kind === "care_unlock") {
      if (result.granted) {
        const item = result.item_key ? me?.config.care_items[result.item_key] : null;
        text = item ? `Desbloqueado: ${item.label}` : "Ítem desbloqueado.";
        haptic("success");
      } else {
        text = `Progreso ${result.progress ?? 0}/${result.target ?? 0}`;
        haptic("light");
      }
    } else if (result.kind === "double_daily") {
      if (result.doubled) {
        text = `¡Recompensa duplicada! +${result.double_granted?.coins ?? 0} BC`;
        haptic("success");
      } else {
        text = `Progreso ${result.double_ads_done ?? 0}/3 anuncios`;
        haptic("light");
      }
    }
    return text;
  }, [me]);

  const finishAd = useCallback(async () => {
    if (finishing.current || !session) return;
    finishing.current = true;
    setPhase("completing");
    try {
      const response = await run(api.completeAd(session.session_token));
      let result = response.completion.result;

      if (response.completion.pending_verification) {
        setMessage("Verificando con la red de anuncios…");
        const verified = await waitForPostback(session.session_token);
        if (!verified) {
          failAd("La red todavía no confirmó el anuncio. La recompensa se acreditará en breve.");
          return;
        }
        result = verified;
        await refresh();
      }

      const text = describe(result);
      setMessage(text);
      setPhase("done");
      toast(text, "success");
      closeWith(response.completion, 1_500);
    } catch (error) {
      failAd(
        error instanceof ApiError ? error.message : "El anuncio no pudo verificarse.",
      );
    }
  }, [closeWith, describe, failAd, refresh, run, session, toast]);

  const finishRef = useRef(finishAd);
  useEffect(() => {
    finishRef.current = finishAd;
  }, [finishAd]);

  // Real network: play the rewarded video, then claim the server session.
  useEffect(() => {
    if (!REAL_ADS_ENABLED || phase !== "watching" || !session) return;
    if (startedFor.current === session.session_token) return;
    startedFor.current = session.session_token;
    let active = true;

    void (async () => {
      try {
        await showRewardedAd();
        if (!active || !mounted.current) return;
        await finishRef.current();
      } catch (error) {
        if (!active || !mounted.current) return;
        failAd(adErrorMessage(error));
      }
    })();

    return () => {
      active = false;
    };
  }, [failAd, phase, session]);

  // Simulation fallback (development only): countdown in the overlay.
  useEffect(() => {
    if (REAL_ADS_ENABLED || phase !== "watching") return;
    const id = window.setInterval(() => {
      setRemaining((value) => Math.max(0, value - 1));
    }, 1_000);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (!REAL_ADS_ENABLED && phase === "watching" && remaining <= 0) {
      void finishRef.current();
    }
  }, [phase, remaining]);

  const runAd = useCallback(
    async (request: AdRequest): Promise<AdCompletion | null> => {
      if (open) {
        toast("Ya hay un anuncio en curso.", "warning");
        return null;
      }
      if (!REAL_ADS_ENABLED && !ADS_SIMULATED) {
        toast("Los anuncios no están disponibles ahora mismo.", "warning");
        return null;
      }
      setOpen(true);
      setPhase("starting");
      setTitle(request.title || "Anuncio");
      setMessage("");
      setSession(null);
      setRemaining(0);
      finishing.current = false;
      startedFor.current = null;

      const completion = new Promise<AdCompletion | null>((resolve) => {
        resolveRef.current = resolve;
      });

      try {
        const response = await api.startAd(request.purpose, request.target);
        if (!mounted.current) return null;
        setSession(response.session);
        setRemaining(response.session.min_seconds);
        setPhase("watching");
      } catch (error) {
        const text =
          error instanceof ApiError ? error.message : "No se pudo abrir el anuncio.";
        setMessage(text);
        setPhase("error");
        toast(text, "error");
        closeWith(null, 1_400);
      }
      return completion;
    },
    [closeWith, open, toast],
  );

  const value = useMemo<AdContextValue>(
    () => ({ runAd, busy: open && phase !== "done" && phase !== "error" }),
    [runAd, open, phase],
  );

  const progress =
    REAL_ADS_ENABLED && phase === "watching"
      ? 30
      : session && session.min_seconds > 0
        ? Math.min(100, ((session.min_seconds - remaining) / session.min_seconds) * 100)
        : phase === "done"
          ? 100
          : 0;

  return (
    <AdContext.Provider value={value}>
      {children}
      {open ? (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/85 p-5 backdrop-blur-md">
          <div className="ad-modal w-full max-w-sm">
            <div className="flex items-center justify-between">
              <span className="ad-kicker">PATROCINADO</span>
              <span className="ad-live">
                <span className="ad-live-dot" />
                {phase === "watching"
                  ? "TRANSMITIENDO"
                  : phase === "completing"
                    ? "VERIFICANDO"
                    : "LISTO"}
              </span>
            </div>

            <div className="ad-screen">
              <div className="ad-grid" />
              <div className="ad-scanline" />
              <div className="ad-brand">
                <span className="ad-brand-mark">NX</span>
                <span className="ad-brand-name">NEXUS ENERGY</span>
              </div>
              <p className="ad-copy">
                {phase === "watching"
                  ? REAL_ADS_ENABLED
                    ? "Reproduciendo el anuncio patrocinado. Vuelve al terminar."
                    : "Mantén la pantalla abierta. Tu recompensa se acredita al terminar."
                  : phase === "completing"
                    ? "Verificando visualización con el servidor…"
                    : phase === "done"
                      ? message
                      : phase === "error"
                        ? message
                        : "Conectando con la red de anuncios…"}
              </p>
              <div className="ad-timer">
                {phase === "watching"
                  ? REAL_ADS_ENABLED
                    ? "▶"
                    : formatDuration(remaining)
                  : phase === "done"
                    ? "✓"
                    : "···"}
              </div>
            </div>

            <div className="mt-4">
              <div className={`ad-progress ${phase === "watching" && REAL_ADS_ENABLED ? "animate-pulse" : ""}`}>
                <span style={{ width: `${progress}%` }} />
              </div>
              <div className="mt-2 flex items-center justify-between text-[10px] uppercase tracking-[0.18em] text-white/40">
                <span>{title}</span>
                <span>{Math.round(progress)}%</span>
              </div>
            </div>

            {phase === "watching" ? (
              <p className="mt-4 text-center text-xs leading-relaxed text-white/40">
                {REAL_ADS_ENABLED
                  ? "El video se abre en pantalla completa. La recompensa se valida al terminar."
                  : "No cierres la Mini App. Un anuncio = una recompensa verificada."}
              </p>
            ) : phase === "completing" ? (
              <p className="mt-4 text-center text-xs text-cyan/70">Aplicando recompensa…</p>
            ) : (
              <button
                type="button"
                className="btn btn-primary mt-4 w-full"
                onClick={() => {
                  setOpen(false);
                  resolveRef.current?.(null);
                  resolveRef.current = null;
                }}
              >
                {phase === "done" ? "Continuar" : "Cerrar"}
              </button>
            )}
          </div>
        </div>
      ) : null}
    </AdContext.Provider>
  );
}
