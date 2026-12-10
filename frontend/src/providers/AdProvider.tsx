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

export function AdProvider({ children }: { children: ReactNode }) {
  const { run, me } = useGame();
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

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const finishAd = useCallback(async () => {
    if (finishing.current || !session) return;
    finishing.current = true;
    setPhase("completing");
    try {
      const response = await run(api.completeAd(session.session_token));
      const result = response.completion.result;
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
      setMessage(text);
      setPhase("done");
      toast(text, "success");
      window.setTimeout(() => {
        if (!mounted.current) return;
        setOpen(false);
        resolveRef.current?.(response.completion);
        resolveRef.current = null;
      }, 1400);
    } catch (error) {
      const text =
        error instanceof ApiError ? error.message : "El anuncio no pudo verificarse.";
      setMessage(text);
      setPhase("error");
      toast(text, "error");
      window.setTimeout(() => {
        if (!mounted.current) return;
        setOpen(false);
        resolveRef.current?.(null);
        resolveRef.current = null;
      }, 1700);
    }
  }, [me, run, session, toast]);

  useEffect(() => {
    if (phase !== "watching") return;
    const id = window.setInterval(() => {
      setRemaining((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (phase === "watching" && remaining <= 0) {
      void finishAd();
    }
  }, [phase, remaining, finishAd]);

  const runAd = useCallback(
    async (request: AdRequest): Promise<AdCompletion | null> => {
      if (open) {
        toast("Ya hay un anuncio en curso.", "warning");
        return null;
      }
      setOpen(true);
      setPhase("starting");
      setTitle(request.title || "Anuncio");
      setMessage("");
      setSession(null);
      setRemaining(0);
      finishing.current = false;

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
        const text = error instanceof ApiError ? error.message : "No se pudo abrir el anuncio.";
        setMessage(text);
        setPhase("error");
        toast(text, "error");
        window.setTimeout(() => {
          if (!mounted.current) return;
          setOpen(false);
          resolveRef.current?.(null);
          resolveRef.current = null;
        }, 1400);
      }
      return completion;
    },
    [open, toast],
  );

  const value = useMemo<AdContextValue>(
    () => ({ runAd, busy: open && phase !== "done" && phase !== "error" }),
    [runAd, open, phase],
  );

  const progress =
    session && session.min_seconds > 0
      ? Math.min(100, ((session.min_seconds - remaining) / session.min_seconds) * 100)
      : 100;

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
                {phase === "watching" ? "TRANSMITIENDO" : phase === "completing" ? "VERIFICANDO" : "LISTO"}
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
                  ? "Mantén la pantalla abierta. Tu recompensa se acredita al terminar."
                  : phase === "completing"
                    ? "Verificando visualización con el servidor…"
                    : phase === "done"
                      ? message
                      : phase === "error"
                        ? message
                        : "Conectando con la red de anuncios…"}
              </p>
              <div className="ad-timer">
                {phase === "watching" ? formatDuration(remaining) : phase === "done" ? "✓" : "···"}
              </div>
            </div>

            <div className="mt-4">
              <div className="ad-progress">
                <span style={{ width: `${progress}%` }} />
              </div>
              <div className="mt-2 flex items-center justify-between text-[10px] uppercase tracking-[0.18em] text-white/40">
                <span>{title}</span>
                <span>{Math.round(progress)}%</span>
              </div>
            </div>

            {phase === "watching" ? (
              <p className="mt-4 text-center text-xs leading-relaxed text-white/40">
                No cierres la Mini App. Un anuncio = una recompensa verificada.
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
