"use client";

import { useEffect, useRef, useState } from "react";

const TRACK_SRC = "/audio/tranquillity-lofi.mp3";
const STORAGE_KEY = "botnet_pets_music";

type MusicState = "off" | "on";

function VolumeIcon({ muted }: { muted: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9v6h3.2L12 20V4L7.2 9H4Z" fill="currentColor" stroke="none" opacity={muted ? 0.55 : 0.9} />
      {muted ? (
        <path d="M16 9l4 6M20 9l-4 6" />
      ) : (
        <>
          <path d="M15.5 9.5a3.5 3.5 0 0 1 0 5" />
          <path d="M18.8 7a7 7 0 0 1 0 10" />
        </>
      )}
    </svg>
  );
}

export function MusicToggle() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<MusicState>("off");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const audio = new Audio(TRACK_SRC);
    audio.loop = true;
    audio.preload = "none";
    audio.volume = 0.28;
    audioRef.current = audio;

    let saved: MusicState = "off";
    try {
      saved = (window.localStorage.getItem(STORAGE_KEY) as MusicState) === "on" ? "on" : "off";
    } catch {
      // ignore
    }
    setState(saved);
    setReady(true);

    // Autoplay is blocked by browsers/WebViews until a gesture; if user had it
    // enabled, resume on their next pointer/keydown.
    const resume = () => {
      if (!audioRef.current) return;
      const wantOn = (() => {
        try {
          return window.localStorage.getItem(STORAGE_KEY) === "on";
        } catch {
          return false;
        }
      })();
      if (!wantOn) return;
      audioRef.current.play().then(() => setState("on")).catch(() => {
        // still blocked; keep UI consistent with actual state
        setState("off");
      });
    };
    window.addEventListener("pointerdown", resume, { passive: true });
    window.addEventListener("keydown", resume);

    return () => {
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("keydown", resume);
      audio.pause();
      audio.src = "";
      audioRef.current = null;
    };
  }, []);

  const toggle = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (state === "on") {
      audio.pause();
      setState("off");
      try { window.localStorage.setItem(STORAGE_KEY, "off"); } catch { /* ignore */ }
      return;
    }
    try {
      audio.preload = "auto";
      await audio.play();
      setState("on");
      try { window.localStorage.setItem(STORAGE_KEY, "on"); } catch { /* ignore */ }
    } catch {
      // Autoplay blocked (shouldn't happen on direct click, but be safe)
      setState("off");
      try { window.localStorage.setItem(STORAGE_KEY, "off"); } catch { /* ignore */ }
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={state === "on" ? "Silenciar música" : "Reproducir música"}
      title={state === "on" ? "Música: ON" : "Música: OFF"}
      className={`music-toggle ${state === "on" ? "is-on" : ""}`}
      disabled={!ready}
    >
      <VolumeIcon muted={state !== "on"} />
      <span className="music-toggle-label">{state === "on" ? "ON" : "OFF"}</span>
    </button>
  );
}
