"use client";

/**
 * Real rewarded-ads bridge (Adsgram).
 *
 * The server still owns the reward: `runAd` first creates a server session,
 * then the SDK plays a real rewarded video, and only a resolved `show()`
 * triggers `/api/ads/complete`. If the network also has a Reward URL
 * configured, it confirms the view server-to-server.
 */

export interface AdsgramShowResult {
  done: boolean;
  description: string;
  state: "load" | "render" | "playing" | "destroy";
  error: boolean;
}

export interface AdsgramController {
  show: () => Promise<AdsgramShowResult>;
  destroy?: () => void;
}

interface AdsgramGlobal {
  init: (params: { blockId: string; debug?: boolean }) => AdsgramController;
}

declare global {
  interface Window {
    Adsgram?: AdsgramGlobal;
  }
}

const SCRIPT_SRC = "https://sad.adsgram.ai/js/sad.min.js";
const SCRIPT_TIMEOUT_MS = 12_000;

/** Public block id from the Adsgram publisher dashboard. */
export const ADSGRAM_BLOCK_ID = (process.env.NEXT_PUBLIC_ADSGRAM_BLOCK_ID || "").trim();
/** `true` when a real ad network is configured at build time. */
export const REAL_ADS_ENABLED = Boolean(ADSGRAM_BLOCK_ID);
/** Dev-only fallback. Never enable in production: it grants rewards by timer. */
export const ADS_SIMULATED = process.env.NEXT_PUBLIC_ADS_SIMULATED === "1";
export const ADS_DEBUG = process.env.NEXT_PUBLIC_ADS_DEBUG === "1";

let scriptPromise: Promise<void> | null = null;
let controller: AdsgramController | null = null;

function loadScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Los anuncios solo funcionan dentro de la Mini App."));
  }
  if (window.Adsgram) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (error) {
        scriptPromise = null;
        reject(error);
        return;
      }
      if (!window.Adsgram) {
        scriptPromise = null;
        reject(new Error("El SDK de anuncios no se inicializó."));
        return;
      }
      resolve();
    };
    const timer = window.setTimeout(
      () => finish(new Error("El SDK de anuncios tardó demasiado en cargar.")),
      SCRIPT_TIMEOUT_MS,
    );
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => finish();
    script.onerror = () => finish(new Error("No se pudo cargar el SDK de anuncios."));
    document.head.appendChild(script);
  });

  return scriptPromise;
}

/** Plays one rewarded ad. Resolves only if the user watched it to the end. */
export async function showRewardedAd(): Promise<AdsgramShowResult> {
  if (!ADSGRAM_BLOCK_ID) {
    throw new Error("Falta configurar NEXT_PUBLIC_ADSGRAM_BLOCK_ID.");
  }
  await loadScript();
  if (!window.Adsgram) {
    throw new Error("El SDK de anuncios no está disponible.");
  }
  if (!controller) {
    controller = window.Adsgram.init({ blockId: ADSGRAM_BLOCK_ID, debug: ADS_DEBUG });
  }
  let result: AdsgramShowResult;
  try {
    result = await controller.show();
  } catch (error) {
    const description =
      typeof error === "object" && error && "description" in error
        ? String((error as { description?: unknown }).description || "")
        : "";
    throw new Error(description || "El anuncio se cerró antes de terminar.");
  }
  if (!result || result.error || result.done === false) {
    throw new Error(result?.description || "No completaste el anuncio.");
  }
  return result;
}
