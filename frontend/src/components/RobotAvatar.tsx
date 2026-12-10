"use client";

import { useId } from "react";

import type { BotStatus } from "@/lib/types";

const BODY_KEYS = [
  "chispa",
  "oxido",
  "tuerca",
  "volt",
  "carbon",
  "pixel",
  "servo",
  "fusion",
  "neon",
  "grillo",
  "yunque",
  "prisma",
];

interface RobotAvatarProps {
  species: string;
  rankColor: string;
  status: BotStatus;
  size?: number;
  className?: string;
}

export function RobotAvatar({
  species,
  rankColor,
  status,
  size = 96,
  className,
}: RobotAvatarProps) {
  const uid = useId().replace(/[:]/g, "");
  const variant = Math.max(0, BODY_KEYS.indexOf(species)) % 4;
  const sleeping = status === "awakening";
  const critical = status === "active" && className?.includes("is-critical");
  const dim = status === "stasis";

  return (
    <div
      className={[
        "relative flex items-center justify-center",
        sleeping ? "robot-sleeping-wrap" : "",
        className ?? "",
      ].join(" ")}
      style={{ width: size, height: size * 1.08 }}
    >
      <svg
        viewBox="0 0 120 130"
        className={[
          "robot-svg",
          sleeping ? "sleeping" : "",
          critical ? "critical" : "",
        ].join(" ")}
        style={{
          width: size,
          height: size * 1.08,
          color: rankColor,
          opacity: dim ? 0.62 : 1,
          animationPlayState: dim ? "paused" : "running",
        }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`shell-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#24343d" />
            <stop offset="55%" stopColor="#121e25" />
            <stop offset="100%" stopColor="#0a1116" />
          </linearGradient>
          <linearGradient id={`accent-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={rankColor} stopOpacity="0.95" />
            <stop offset="100%" stopColor={rankColor} stopOpacity="0.35" />
          </linearGradient>
          <filter id={`glow-${uid}`} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="2.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* shadow / thruster */}
        <ellipse cx="60" cy="121" rx="25" ry="4.4" fill={rankColor} opacity="0.16" />
        <ellipse cx="60" cy="119.6" rx="13" ry="2.2" fill={rankColor} opacity="0.25" />

        {/* antenna */}
        {variant === 1 ? (
          <>
            <path d="M60 20V11" stroke={rankColor} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M52 14h16" stroke={rankColor} strokeWidth="2" strokeLinecap="round" opacity="0.5" />
            <circle className="antenna-tip" cx="60" cy="9" r="3.4" fill={rankColor} filter={`url(#glow-${uid})`} />
          </>
        ) : variant === 2 ? (
          <>
            <path d="M45 24 39 14" stroke={rankColor} strokeWidth="2.2" strokeLinecap="round" />
            <path d="M75 24 81 14" stroke={rankColor} strokeWidth="2.2" strokeLinecap="round" />
            <circle className="antenna-tip" cx="38" cy="12.6" r="2.8" fill={rankColor} />
            <circle className="antenna-tip" cx="82" cy="12.6" r="2.8" fill={rankColor} />
          </>
        ) : variant === 3 ? (
          <>
            <path d="M60 21V13" stroke={rankColor} strokeWidth="2.2" strokeLinecap="round" />
            <path d="m60 6 5 6h-10l5-6Z" fill={rankColor} opacity="0.9" />
          </>
        ) : (
          <>
            <path d="M60 21V12" stroke={rankColor} strokeWidth="2.4" strokeLinecap="round" />
            <circle className="antenna-tip" cx="60" cy="10" r="3.2" fill={rankColor} filter={`url(#glow-${uid})`} />
          </>
        )}

        {/* ears */}
        <rect x="24" y="51" width="7" height="14" rx="3" fill="#0c151a" stroke={rankColor} strokeOpacity="0.4" />
        <rect x="89" y="51" width="7" height="14" rx="3" fill="#0c151a" stroke={rankColor} strokeOpacity="0.4" />

        {/* head */}
        {variant === 0 && (
          <>
            <rect x="31" y="24" width="58" height="44" rx="16" fill={`url(#shell-${uid})`} stroke={rankColor} strokeOpacity="0.55" strokeWidth="1.6" />
            <rect x="37" y="30" width="46" height="25" rx="9" fill="#05090c" stroke={rankColor} strokeOpacity="0.35" />
            <path d="M37 38h46" stroke={rankColor} strokeOpacity="0.12" />
            <rect className="eye" x="43" y="36" width="11" height="9" rx="4" fill={rankColor} filter={`url(#glow-${uid})`} />
            <rect className="eye" x="66" y="36" width="11" height="9" rx="4" fill={rankColor} filter={`url(#glow-${uid})`} />
            <path d="M50 57h20" stroke={rankColor} strokeWidth="2.4" strokeLinecap="round" opacity="0.55" />
          </>
        )}
        {variant === 1 && (
          <>
            <path d="M34 27h52a5 5 0 0 1 5 5v32a5 5 0 0 1-5 5H34a5 5 0 0 1-5-5V32a5 5 0 0 1 5-5Z" fill={`url(#shell-${uid})`} stroke={rankColor} strokeOpacity="0.55" strokeWidth="1.6" />
            <rect x="36" y="34" width="48" height="19" rx="5" fill="#04080a" stroke={rankColor} strokeOpacity="0.4" />
            <rect className="eye" x="41" y="39" width="8" height="9" rx="2" fill={rankColor} filter={`url(#glow-${uid})`} />
            <rect className="eye" x="55" y="39" width="8" height="9" rx="2" fill={rankColor} filter={`url(#glow-${uid})`} />
            <rect className="eye" x="69" y="39" width="8" height="9" rx="2" fill={rankColor} filter={`url(#glow-${uid})`} />
            <path d="M43 61h30" stroke={rankColor} strokeWidth="2" strokeLinecap="round" opacity="0.45" />
          </>
        )}
        {variant === 2 && (
          <>
            <path d="M60 22c18 0 27 8 27 22v4c0 12-9 20-27 20s-27-8-27-20v-4c0-14 9-22 27-22Z" fill={`url(#shell-${uid})`} stroke={rankColor} strokeOpacity="0.55" strokeWidth="1.6" />
            <ellipse cx="60" cy="44" rx="19" ry="11" fill="#04080a" stroke={rankColor} strokeOpacity="0.35" />
            <circle className="eye" cx="51.5" cy="44" r="4.2" fill={rankColor} filter={`url(#glow-${uid})`} />
            <circle className="eye" cx="68.5" cy="44" r="4.2" fill={rankColor} filter={`url(#glow-${uid})`} />
            <path d="M56 56c2.6 1.6 5.4 1.6 8 0" stroke={rankColor} strokeWidth="1.8" strokeLinecap="round" opacity="0.6" fill="none" />
          </>
        )}
        {variant === 3 && (
          <>
            <path d="M40 24h40l11 18v10c0 9-18 15-31 15S29 61 29 52V42l11-18Z" fill={`url(#shell-${uid})`} stroke={rankColor} strokeOpacity="0.55" strokeWidth="1.6" />
            <rect x="38" y="32" width="44" height="22" rx="8" fill="#04080a" stroke={rankColor} strokeOpacity="0.35" />
            <path className="eye" d="M45 40h10v10H45z" fill={rankColor} filter={`url(#glow-${uid})`} />
            <path className="eye" d="M66 40h10v10H66z" fill={rankColor} filter={`url(#glow-${uid})`} />
            <path d="M51 59h18" stroke={rankColor} strokeWidth="2.2" strokeLinecap="round" opacity="0.5" />
          </>
        )}

        {/* neck */}
        <rect x="53" y="68" width="14" height="7" rx="2" fill="#0a1216" stroke={rankColor} strokeOpacity="0.28" />

        {/* body */}
        {variant === 2 ? (
          <path d="M39 74h42l6 24c1 5-3 9-8 9H41c-5 0-9-4-8-9l6-24Z" fill={`url(#shell-${uid})`} stroke={rankColor} strokeOpacity="0.5" strokeWidth="1.6" />
        ) : (
          <path d="M35 74h50c4 0 7 3 7 7v17c0 5-4 9-9 9H37c-5 0-9-4-9-9V81c0-4 3-7 7-7Z" fill={`url(#shell-${uid})`} stroke={rankColor} strokeOpacity="0.5" strokeWidth="1.6" />
        )}
        <rect x="47" y="80" width="26" height="16" rx="5" fill="#05090c" stroke={rankColor} strokeOpacity="0.3" />
        <circle cx="60" cy="88" r="4" fill={rankColor} opacity="0.85" filter={`url(#glow-${uid})`} />
        <path d="M41 83h3M41 88h3M76 83h3M76 88h3" stroke={rankColor} strokeOpacity="0.4" strokeLinecap="round" />

        {/* arms */}
        <path d="M26 80c-6 2-9 7-9 13v5" stroke={rankColor} strokeOpacity="0.5" strokeWidth="4.5" strokeLinecap="round" fill="none" />
        <path d="M94 80c6 2 9 7 9 13v5" stroke={rankColor} strokeOpacity="0.5" strokeWidth="4.5" strokeLinecap="round" fill="none" />
        <circle cx="17" cy="99" r="3.4" fill="#0c151a" stroke={rankColor} strokeOpacity="0.6" />
        <circle cx="103" cy="99" r="3.4" fill="#0c151a" stroke={rankColor} strokeOpacity="0.6" />

        {/* legs */}
        <path d="M48 108v6M72 108v6" stroke={rankColor} strokeOpacity="0.45" strokeWidth="5" strokeLinecap="round" />
        <rect x="42" y="113" width="12" height="5" rx="2.5" fill="#0c151a" stroke={rankColor} strokeOpacity="0.5" />
        <rect x="66" y="113" width="12" height="5" rx="2.5" fill="#0c151a" stroke={rankColor} strokeOpacity="0.5" />
      </svg>
      {sleeping ? <span className="robot-zzz">z z</span> : null}
    </div>
  );
}
