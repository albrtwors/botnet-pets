"use client";

import { useCallback, useEffect, useState } from "react";

import {
  AwardIcon,
  CheckIcon,
  CopyIcon,
  RefreshIcon,
  ShareIcon,
  TrophyIcon,
  UsersIcon,
} from "@/components/icons";
import { EmptyState, Pill, SectionTitle, StatTile } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { cn, formatCompact, formatCoins, formatDate } from "@/lib/format";
import { haptic, shareInvite } from "@/lib/telegram";
import type { LeaderboardEntry, SocialResponse } from "@/lib/types";
import { useGame } from "@/providers/GameProvider";
import { useToast } from "@/providers/ToastProvider";

function RankRow({ entry }: { entry: LeaderboardEntry }) {
  const medal = entry.rank === 1 ? "top1" : entry.rank === 2 ? "top2" : entry.rank === 3 ? "top3" : "";
  return (
    <div className={cn("leader-row", entry.is_me && "me")}>
      <span className={cn("leader-rank", medal)}>
        {entry.rank === 1 ? "♛" : entry.rank}
      </span>
      <div className="avatar" style={{ width: 30, height: 30, borderRadius: 9 }}>
        {entry.photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={entry.photo_url} alt="" />
        ) : (
          <span className="text-[9px]">{(entry.first_name || "?").slice(0, 2).toUpperCase()}</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[11px] font-bold">
          {entry.first_name}
          {entry.is_me ? <span className="ml-1 mono text-[7px] text-lime">TÚ</span> : null}
        </p>
        <p className="mono text-[8px] text-muted">
          {entry.username ? `@${entry.username}` : `LV ${entry.level}`}
        </p>
      </div>
      <div className="text-right">
        <p className="mono text-[11px] font-bold text-lime">{formatCompact(entry.score)}</p>
        <p className="mono text-[7px] uppercase tracking-wider text-white/30">BC</p>
      </div>
    </div>
  );
}

export function SocialView() {
  const { me, refresh } = useGame();
  const { toast } = useToast();
  const [data, setData] = useState<SocialResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [board, setBoard] = useState<"weekly" | "global">("weekly");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.social();
      setData(response);
    } catch (error) {
      if (error instanceof ApiError) toast(error.message, "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!me) return null;

  const code = me.referrals.code;
  const link = data
    ? `https://t.me/${me.config.app.referrals.bot_username}?startapp=ref_${me.referrals.code}`
    : me.referrals.link;

  const copy = async (value: string, message: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const area = document.createElement("textarea");
        area.value = value;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        area.remove();
      }
      haptic("success");
      setCopied(true);
      toast(message, "success");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast("No se pudo copiar. Mantén pulsado para copiar manualmente.", "warning");
    }
  };

  const share = () => {
    haptic("light");
    shareInvite(
      link,
      "Entra en mi taller de Botnet Pets. Robots chatarreros, Botcoins y retiros en TON. Usa mi código y llévate una tirada extra.",
    );
  };

  const entries = data?.leaderboards[board] ?? [];
  const myRank = board === "weekly" ? data?.me.weekly_rank : data?.me.global_rank;
  const myValue = board === "weekly" ? data?.me.weekly_value : data?.me.global_value;
  const invitees = data?.referrals.invitees ?? [];

  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="kicker">Red de chatarreros</p>
          <h1 className="page-title mt-1">Social</h1>
          <p className="page-sub mt-1">
            Invita riders, cobra comisiones de por vida y escala en los rankings semanales.
          </p>
        </div>
        <button
          type="button"
          className="icon-btn mt-1"
          onClick={() => {
            void load();
            void refresh();
          }}
          disabled={loading}
          aria-label="Actualizar"
        >
          <RefreshIcon size={15} className={loading ? "animate-spin" : undefined} />
        </button>
      </div>

      <div className="panel panel-glow p-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="kicker">Tus ganancias por referidos</p>
            <p className="mono mt-1 text-[24px] font-black leading-none text-lime text-glow-lime">
              {formatCoins(me.referrals.earnings)}
              <span className="ml-1 text-[9px] font-normal text-muted">BC</span>
            </p>
          </div>
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-lime/25 bg-lime/5 text-lime">
            <UsersIcon size={22} />
          </span>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1.5">
          <StatTile label="Invitados" value={me.referrals.count} />
          <StatTile label="Comisión" value={`${me.config.app.referrals.commission_percent}%`} hint="de por vida" />
          <StatTile
            label="Producción"
            value={`+${Math.round(me.referrals.production_bonus_percent)}%`}
            hint={`máx ${me.config.app.referrals.production_cap_percent}%`}
          />
        </div>

        <div className="mt-3">
          <p className="mono mb-1 text-[8px] uppercase tracking-[0.16em] text-muted">Tu código</p>
          <div className="flex items-stretch gap-1.5">
            <div className="flex min-w-0 flex-1 items-center justify-between rounded-lg border border-cyan/20 bg-cyan/[0.04] px-2.5 py-2">
              <span className="mono text-[13px] font-black tracking-[0.18em] text-cyan">{code}</span>
              <span className="mono text-[7px] uppercase text-white/30">startapp</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => copy(code, "Código copiado.")}
              aria-label="Copiar código"
            >
              {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
            </button>
          </div>
          <div className="mt-1.5 flex gap-1.5">
            <button
              type="button"
              className="btn btn-secondary btn-sm flex-1"
              onClick={() => copy(link, "Enlace de invitación copiado.")}
            >
              <CopyIcon size={12} /> Copiar enlace
            </button>
            <button type="button" className="btn btn-primary btn-sm flex-1" onClick={share}>
              <ShareIcon size={12} /> Invitar
            </button>
          </div>
          <p className="mt-1.5 text-center text-[9px] leading-relaxed text-white/30">
            +{formatCoins(me.config.app.referrals.signup_bonus)} BC cuando tu invitado activa su primer robot,
            más {me.config.app.referrals.commission_percent}% de todo lo que mine para siempre.
          </p>
        </div>
      </div>

      <section>
        <SectionTitle
          right={
            <span className="mono text-[8px] text-muted">
              {data?.leaderboards.week_start ? `semana ${formatDate(new Date(`${data.leaderboards.week_start}T00:00:00Z`).getTime() / 1000)}` : ""}
            </span>
          }
        >
          Ranking
        </SectionTitle>
        <div className="panel p-2.5">
          <div className="segmented mb-2">
            <button
              type="button"
              className={cn("segmented-item", board === "weekly" && "active")}
              onClick={() => setBoard("weekly")}
            >
              <TrophyIcon size={12} /> Semanal
            </button>
            <button
              type="button"
              className={cn("segmented-item", board === "global" && "active")}
              onClick={() => setBoard("global")}
            >
              <AwardIcon size={12} /> Global
            </button>
          </div>

          <div className="mb-2 flex items-center justify-between rounded-lg border border-lime/20 bg-lime/[0.04] px-2.5 py-2">
            <div>
              <p className="mono text-[7.5px] uppercase tracking-wider text-lime/60">Tu posición</p>
              <p className="mono text-[15px] font-black text-lime">
                #{myRank ?? "—"}
                <span className="ml-1 text-[8px] font-normal text-muted">en {board === "weekly" ? "semana" : "global"}</span>
              </p>
            </div>
            <div className="text-right">
              <p className="mono text-[7.5px] uppercase tracking-wider text-white/30">Minado</p>
              <p className="mono text-[13px] font-bold">{formatCompact(myValue ?? 0)} BC</p>
            </div>
          </div>

          {loading && entries.length === 0 ? (
            <div className="space-y-1.5 py-2">
              {Array.from({ length: 5 }, (_, index) => (
                <div key={index} className="h-9 animate-pulse rounded-lg bg-white/[0.03]" />
              ))}
            </div>
          ) : entries.length === 0 ? (
            <EmptyState
              icon={<TrophyIcon size={22} />}
              title="Ranking vacío"
              text="Sé el primero en minar esta semana y aparecerás aquí."
            />
          ) : (
            <div className="space-y-0.5">
              {entries.map((entry) => (
                <RankRow key={`${board}-${entry.user_id}`} entry={entry} />
              ))}
            </div>
          )}
        </div>
        <p className="mt-1.5 text-center text-[9px] text-white/30">
          Top 50 · se reinicia cada lunes a las 00:00 UTC. El ranking global nunca se reinicia.
        </p>
      </section>

      <section>
        <SectionTitle right={<Pill>{invitees.length} invitados</Pill>}>Tu red</SectionTitle>
        {invitees.length === 0 ? (
          <EmptyState
            icon={<UsersIcon size={22} />}
            title="Aún no tienes invitados"
            text="Comparte tu enlace. Cobras al activar su primer robot y una comisión de todas sus minas."
            action={
              <button type="button" className="btn btn-primary btn-sm mt-1" onClick={share}>
                <ShareIcon size={12} /> Compartir invitación
              </button>
            }
          />
        ) : (
          <div className="panel divide-y divide-white/5 overflow-hidden">
            {invitees.map((invitee) => (
              <div key={invitee.id} className="flex items-center gap-2.5 px-3 py-2">
                <div className="avatar" style={{ width: 30, height: 30, borderRadius: 9 }}>
                  {invitee.photo_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={invitee.photo_url} alt="" />
                  ) : (
                    <span className="text-[9px]">{(invitee.first_name || "?").slice(0, 2).toUpperCase()}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-bold">{invitee.first_name}</p>
                  <p className="mono text-[8px] text-muted">
                    {invitee.username ? `@${invitee.username}` : `LV ${invitee.level}`} ·{" "}
                    {formatDate(invitee.created_at)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="mono text-[10px] font-bold text-lime">
                    +{formatCoins(invitee.commission_total)}
                  </p>
                  <p className="mono text-[7px] uppercase tracking-wider" style={{ color: invitee.activated ? "var(--lime)" : "var(--muted)" }}>
                    {invitee.activated ? "activo" : "pendiente"}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="panel-flat p-3">
        <p className="kicker mb-1">Cómo funciona</p>
        <ul className="space-y-1 text-[10px] leading-relaxed text-muted">
          <li>· El bono de activación se paga una sola vez, cuando tu invitado enciende su primer robot.</li>
          <li>· La comisión del {me.config.app.referrals.commission_percent}% se calcula sobre cada mina y no caduca.</li>
          <li>· Cada invitado aporta +{me.config.app.referrals.production_percent}% de producción a tu flota, hasta {me.config.app.referrals.production_cap_percent}%.</li>
        </ul>
      </div>
    </>
  );
}
