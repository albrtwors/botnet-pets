"use client";

import { useMemo, useState } from "react";

import { RobotAvatar } from "@/components/RobotAvatar";
import {
  ChevronIcon,
  CoinIcon,
  GiftIcon,
  LockIcon,
  PlayIcon,
  RadarIcon,
  SparkIcon,
  StarIcon,
  XIcon,
} from "@/components/icons";
import { Pill, Progress, SectionTitle } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { cn, formatCoins, formatDecimal } from "@/lib/format";
import { haptic, openInvoice } from "@/lib/telegram";
import type { MachineConfig, StarInvoice } from "@/lib/types";
import { useGame } from "@/providers/GameProvider";
import { useToast } from "@/providers/ToastProvider";

const MACHINE_STYLE: Record<
  string,
  { color: string; glow: string; product?: "golden_machine" | "celestial_machine"; icon: typeof StarIcon }
> = {
  normal: { color: "#b6ff2e", glow: "rgba(182,255,46,.12)", icon: RadarIcon },
  golden: { color: "#ffb020", glow: "rgba(255,176,32,.14)", product: "golden_machine", icon: StarIcon },
  celestial: { color: "#ff4f9a", glow: "rgba(255,79,154,.15)", product: "celestial_machine", icon: SparkIcon },
};

export function SalonView({
  onGoBots,
  onOpenBot,
  onNameBot,
}: {
  onGoBots: () => void;
  onOpenBot: (id: number) => void;
  onNameBot?: (id: number) => void;
}) {
  const { me, run, refresh } = useGame();
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<StarInvoice | null>(null);
  const [revealId, setRevealId] = useState<number | null>(null);
  const [paying, setPaying] = useState(false);

  const reveal = useMemo(() => {
    if (revealId === null || !me) return null;
    return me.bots.find((bot) => bot.id === revealId) ?? null;
  }, [me, revealId]);

  const closeReveal = (openDetail = false) => {
    const current = reveal;
    setRevealId(null);
    if (!current) return;
    if (openDetail) {
      onOpenBot(current.id);
      return;
    }
    if (current.needs_name) onNameBot?.(current.id);
  };

  if (!me) return null;

  const machines = me.config.machines;
  const pieces = me.machine_pieces;
  const piecesRequired = machines.normal.pieces_required ?? 3;
  const canCraft = pieces >= piecesRequired;

  const act = async (key: string, action: () => Promise<unknown>, success: string) => {
    if (busy) return;
    setBusy(key);
    try {
      await action();
      haptic("success");
      toast(success, "success");
    } catch (error) {
      haptic("error");
      toast(error instanceof ApiError ? error.message : "La máquina se atascó.", "error");
    } finally {
      setBusy(null);
    }
  };

  const freeRoll = () =>
    act(
      "free",
      async () => {
        const result = await run(api.freeRoll());
        if (result?.bot?.id) {
          setRevealId(result.bot.id);
          haptic("success");
        }
      },
      "¡Nuevo robot recuperado!",
    );

  const craft = () =>
    act(
      "craft",
      async () => {
        const result = await run(api.craftNormal());
        if (result?.bot?.id) {
          setRevealId(result.bot.id);
          haptic("success");
        }
      },
      "Robot ensamblado. Está en stasis.",
    );

  const buyStars = async (machine: MachineConfig, product: "golden_machine" | "celestial_machine") => {
    if (busy) return;
    setBusy(`stars-${product}`);
    try {
      const invoice = await api.starsInvoice(product);
      if (invoice.simulation) {
        setPending(invoice);
        haptic("light");
        return;
      }
      if (!invoice.invoice_link) {
        toast("Telegram no devolvió el enlace de pago.", "error");
        return;
      }
      const status = await openInvoice(invoice.invoice_link);
      if (status === "paid" || status === "opened_external") {
        await refresh();
        toast("Pago enviado. Telegram confirmará la compra en unos segundos.", "success");
      } else if (status === "cancelled") {
        toast("Pago cancelado.", "warning");
      } else {
        toast("No se completó el pago. Puedes intentarlo de nuevo.", "warning");
      }
    } catch (error) {
      haptic("error");
      toast(error instanceof ApiError ? error.message : "No se pudo crear la factura.", "error");
    } finally {
      setBusy(null);
    }
  };

  const paySimulation = async () => {
    if (!pending || paying) return;
    setPaying(true);
    try {
      const result = await run(api.starsDevPay(pending.payment_id));
      const bot = (result as { result?: { bot?: { id: number; name: string } } })?.result?.bot;
      setPending(null);
      if (bot?.id) {
        setRevealId(bot.id);
        haptic("success");
        toast(`¡${bot.name} ha salido de la ${machines[pending.machine]?.label ?? "máquina"}!`, "success");
      }
    } catch (error) {
      haptic("error");
      toast(error instanceof ApiError ? error.message : "El pago simulado falló.", "error");
    } finally {
      setPaying(false);
    }
  };

  return (
    <>
      <div>
        <p className="kicker">Gacha y ensamblaje</p>
        <h1 className="page-title mt-1">Salón</h1>
        <p className="page-sub mt-1">
          Tres máquinas, probabilidades publicadas. Todo robot sale en stasis: actívalo para minar.
        </p>
      </div>

      <div className="panel flex items-center justify-between p-3">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-lime/25 bg-lime/5 text-lime">
            <GiftIcon size={16} />
          </span>
          <div>
            <p className="kicker">Piezas de ensamblaje</p>
            <p className="mono text-[14px] font-extrabold">
              {pieces}
              <span className="text-[9px] text-muted"> / {piecesRequired}</span>
            </p>
          </div>
        </div>
        <div className="w-24">
          <Progress value={(Math.min(pieces, piecesRequired) / piecesRequired) * 100} />
          <p className="mono mt-1 text-right text-[7.5px] uppercase tracking-wider text-white/30">
            {canCraft ? "listo" : "día 7"}
          </p>
        </div>
      </div>

      <section className="space-y-2.5">
        <SectionTitle>Máquinas</SectionTitle>

        {Object.values(machines).map((machine) => {
          const meta = MACHINE_STYLE[machine.key] ?? MACHINE_STYLE.normal;
          const Icon = meta.icon;
          const isNormal = machine.key === "normal";
          const isFree = isNormal && me.free_roll_available;
          const odds = Object.entries(machine.odds).filter(([, value]) => value > 0);
          return (
            <div
              key={machine.key}
              className="machine-card"
              style={
                {
                  "--machine-color": meta.color,
                  "--machine-glow": meta.glow,
                } as React.CSSProperties
              }
            >
              <div className="flex items-start gap-3">
                <span className="machine-orb">
                  <Icon size={24} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[14px] font-extrabold tracking-tight">{machine.label}</h2>
                    {isFree ? (
                      <Pill color={meta.color}>GRATIS</Pill>
                    ) : machine.stars > 0 ? (
                      <Pill color={meta.color}>
                        <StarIcon size={8} /> {formatCoins(machine.stars)}
                      </Pill>
                    ) : (
                      <Pill>{piecesRequired} piezas</Pill>
                    )}
                  </div>
                  <p className="mt-1 text-[10px] leading-relaxed text-white/50">{machine.description}</p>
                  <div className="machine-odds mt-1.5">
                    {odds.map(([rank, chance]) => (
                      <Pill
                        key={rank}
                        color={me.config.ranks[rank as keyof typeof me.config.ranks]?.color}
                      >
                        {me.config.ranks[rank as keyof typeof me.config.ranks]?.label ?? rank} {chance}%
                      </Pill>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-3 flex gap-1.5">
                {isNormal ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary flex-1"
                      onClick={freeRoll}
                      disabled={!isFree || Boolean(busy)}
                    >
                      {busy === "free" ? (
                        "Girando…"
                      ) : isFree ? (
                        <>
                          <RadarIcon size={13} /> Tirada gratis
                        </>
                      ) : (
                        <>
                          <LockIcon size={12} /> Sin tirada
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary flex-1"
                      onClick={craft}
                      disabled={!canCraft || Boolean(busy)}
                    >
                      {busy === "craft" ? "Ensamblando…" : `Ensamblar (${pieces}/${piecesRequired})`}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={cn("btn btn-block", machine.key === "celestial" ? "btn-cyan" : "btn-primary")}
                    onClick={() => meta.product && buyStars(machine, meta.product)}
                    disabled={Boolean(busy)}
                  >
                    {busy === `stars-${meta.product}` ? (
                      "Abriendo Stars…"
                    ) : (
                      <>
                        <StarIcon size={13} /> {formatCoins(machine.stars)} Stars
                      </>
                    )}
                  </button>
                )}
              </div>

              {isNormal && !isFree ? (
                <p className="mt-1.5 text-center text-[8.5px] leading-relaxed text-white/35">
                  La tirada gratis de emergencia solo se habilita si no te queda ningún robot vivo.
                  También puedes ensamblar con {piecesRequired} piezas del día 7.
                </p>
              ) : null}
              {!isNormal && me.config.app.stars.simulation ? (
                <p className="mt-1.5 text-center text-[8.5px] text-cyan/60">
                  Modo desarrollo: el pago se simula y el robot se entrega al instante.
                </p>
              ) : null}
            </div>
          );
        })}
      </section>

      <section>
        <SectionTitle>Probabilidades y reglas</SectionTitle>
        <div className="panel divide-y divide-white/5 overflow-hidden">
          {Object.values(me.config.ranks).map((rank) => (
            <div key={rank.key} className="flex items-center gap-2.5 px-3 py-2">
              <span
                className="flex h-7 w-7 items-center justify-center rounded-lg border text-[9px] font-black"
                style={{ color: rank.color, borderColor: `${rank.color}44`, background: `${rank.color}10` }}
              >
                {rank.tier + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold" style={{ color: rank.color }}>
                  {rank.label}
                </p>
                <p className="mono text-[8px] text-muted">
                  {formatCoins(rank.base_rate)} BC/h · {rank.lifespan_days}d de vida
                </p>
              </div>
              <div className="text-right">
                <p className="mono text-[9px] text-white/60">decae</p>
                <p className="mono text-[7.5px] text-white/30">
                  {formatDecimal(rank.decay.oil)}/{formatDecimal(rank.decay.battery)}/{formatDecimal(rank.decay.maintenance)} por h
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="panel-flat p-3">
        <p className="text-[10px] leading-relaxed text-muted">
          <span className="text-text">Los rangos altos no son gratis:</span> producen mucho más, pero también
          se degradan más rápido y viven más días. El mantenimiento perfecto multiplica la producción y la
          XP de cuidado. Cada robot nace con un rasgo aleatorio que altera su economía.
        </p>
      </div>

      <button type="button" className="btn btn-ghost btn-block" onClick={onGoBots}>
        Ver mi flota <ChevronIcon size={12} />
      </button>

      {reveal ? (
        <div className="daily-celebration" onClick={() => closeReveal()}>
          <div
            className="reveal-card"
            style={{ "--rank-color": reveal.rank_color } as React.CSSProperties}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="reveal-rays" />
            <p className="kicker relative">Nuevo robot</p>
            <div className="relative mt-2 flex justify-center">
              <RobotAvatar
                species={reveal.species}
                rankColor={reveal.rank_color}
                status={reveal.status}
                size={126}
              />
            </div>
            <h2 className="relative mt-1 text-[20px] font-black tracking-tight" style={{ color: reveal.rank_color }}>
              {reveal.name}
            </h2>
            <p className="relative mt-0.5 text-[10px] uppercase tracking-[0.2em] text-white/40">
              {reveal.rank_label} · {reveal.species}
            </p>
            <div className="relative mt-2 inline-note cyan text-left">
              <span className="font-bold text-text">{reveal.trait.name}:</span> {reveal.trait.description}
            </div>
            <p className="relative mt-2 mono text-[9px] text-muted">
              Está en stasis.{" "}
              {me.first_activation_ready
                ? "Tu primer robot empieza a minar al instante; los siguientes despiertan en 24 h."
                : "Actívalo para empezar a minar (24 h de despertar)."}
            </p>
            <div className="relative mt-3 flex gap-2">
              <button
                type="button"
                className="btn btn-secondary flex-1"
                onClick={() => closeReveal(true)}
              >
                Abrir ficha
              </button>
              <button type="button" className="btn btn-primary flex-1" onClick={() => closeReveal()}>
                Continuar
              </button>
            </div>
            <button
              type="button"
              className="icon-btn absolute right-2 top-2"
              onClick={() => closeReveal()}
              aria-label="Cerrar"
            >
              <XIcon size={14} />
            </button>
          </div>
        </div>
      ) : null}

      {pending ? (
        <div className="daily-celebration" onClick={() => setPending(null)}>
          <div className="reveal-card" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between">
              <span className="kicker">Pago Telegram Stars</span>
              <span className="mono text-[8px] text-cyan">SIMULACIÓN</span>
            </div>
            <div className="mt-4 flex items-center justify-center gap-2">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-amber/30 bg-amber/10 text-amber">
                <StarIcon size={28} />
              </span>
              <div className="text-left">
                <p className="text-[13px] font-extrabold">{machines[pending.machine]?.label}</p>
                <p className="mono text-[11px] text-amber">{formatCoins(pending.stars)} Stars</p>
              </div>
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-muted">
              En producción esta factura se abriría en Telegram. En desarrollo puedes confirmar el pago
              simulado para recibir el robot y probar el flujo completo.
            </p>
            <div className="mt-3 flex gap-2">
              <button type="button" className="btn btn-secondary flex-1" onClick={() => setPending(null)}>
                Cancelar
              </button>
              <button type="button" className="btn btn-primary flex-1" onClick={paySimulation} disabled={paying}>
                {paying ? "Procesando…" : "Pagar y girar"}
              </button>
            </div>
            <p className="mt-2 mono text-center text-[8px] text-white/25">
              Ref {pending.payload.slice(0, 24)}…
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-center gap-1.5 pb-1">
        <CoinIcon size={10} className="text-white/20" />
        <span className="mono text-[8px] uppercase tracking-[0.18em] text-white/20">
          Botnet Pets · salón de máquinas
        </span>
        <PlayIcon size={9} className="text-white/20" />
      </div>
    </>
  );
}
