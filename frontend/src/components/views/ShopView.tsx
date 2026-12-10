"use client";

import { useMemo, useState } from "react";

import {
  BoltIcon,
  CoinIcon,
  GiftIcon,
  LockIcon,
  OilIcon,
  PlusIcon,
  RadarIcon,
  WrenchIcon,
} from "@/components/icons";
import { Pill, Progress, SectionTitle, StatTile } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { cn, formatCoins, formatDecimal } from "@/lib/format";
import { haptic } from "@/lib/telegram";
import type { BoostConfig, CareItem, StatKey } from "@/lib/types";
import { useGame } from "@/providers/GameProvider";
import { useToast } from "@/providers/ToastProvider";

const STAT_ICON: Record<StatKey, typeof OilIcon> = {
  oil: OilIcon,
  battery: BoltIcon,
  maintenance: WrenchIcon,
};

function TimeLeft({ seconds }: { seconds: number }) {
  const hours = Math.floor(seconds / 3600);
  const mins = Math.round((seconds % 3600) / 60);
  return <>{hours > 0 ? `${hours}h ${mins}m` : `${mins}m`}</>;
}

export function ShopView({
  onOpenBot,
  onGoSalon,
}: {
  onOpenBot: (id: number) => void;
  onGoSalon: () => void;
}) {
  const { me, run } = useGame();
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const grouped = useMemo(() => {
    if (!me) return {} as Record<StatKey, CareItem[]>;
    const result: Record<StatKey, CareItem[]> = { oil: [], battery: [], maintenance: [] };
    for (const item of Object.values(me.config.care_items)) result[item.stat].push(item);
    for (const stat of me.config.stats) result[stat].sort((a, b) => a.restore - b.restore);
    return result;
  }, [me]);

  if (!me) return null;
  const balance = me.user.balance;
  const activeBoosts = me.boosts;

  const act = async (key: string, action: () => Promise<unknown>, success: string) => {
    if (busy) return;
    setBusy(key);
    try {
      await action();
      haptic("success");
      if (success) toast(success, "success");
    } catch (error) {
      haptic("error");
      toast(error instanceof ApiError ? error.message : "Compra fallida.", "error");
    } finally {
      setBusy(null);
    }
  };

  const buyCare = (item: CareItem) =>
    act(`care-${item.key}`, () => run(api.buyCare(item.key)), `${item.label} añadido al inventario.`);

  const buyBoost = (boost: BoostConfig) =>
    act(`boost-${boost.key}`, () => run(api.buyBoost(boost.key)), `${boost.label} activado.`);

  const buySlot = () =>
    act("slot", () => run(api.buySlot()), "Nueva ranura desbloqueada.");

  const craft = () =>
    act(
      "craft",
      async () => {
        const result = await run(api.craftNormal());
        if (result?.bot?.id) {
          toast(`¡${result.bot.name} ensamblado! Está en stasis.`, "success");
          onOpenBot(result.bot.id);
        }
      },
      "",
    );

  const pieceCount = me.machine_pieces;
  const piecesRequired = me.config.machines.normal.pieces_required ?? 3;

  return (
    <>
      <div>
        <p className="kicker">Suministros y mejoras</p>
        <h1 className="page-title mt-1">Tienda</h1>
        <p className="page-sub mt-1">
          Cuidados, sobrecargas de XP, ranuras y piezas de máquina. Todo se paga con Botcoins.
        </p>
      </div>

      <div className="panel flex items-center justify-between gap-2 p-3">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-lime/25 bg-lime/5 text-lime">
            <CoinIcon size={16} />
          </span>
          <div>
            <p className="kicker">Saldo disponible</p>
            <p className="mono text-[15px] font-extrabold text-lime">{formatCoins(balance)} BC</p>
          </div>
        </div>
        <Pill color="#3df0ff">{me.stats.active_bots} robots activos</Pill>
      </div>

      {me.config.stats.map((stat) => {
        const Icon = STAT_ICON[stat];
        const color = me.config.stat_labels[stat].color;
        return (
          <section key={stat}>
            <SectionTitle>
              {me.config.stat_labels[stat].label}
            </SectionTitle>
            <div className="space-y-1.5">
              {grouped[stat].map((item) => {
                const owned = me.inventory[item.key] ?? 0;
                const affordable = balance >= item.price;
                return (
                  <div key={item.key} className="shop-item">
                    <span className="shop-icon" style={{ color, borderColor: `${color}33` }}>
                      <Icon size={16} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11.5px] font-bold text-text">
                        {item.label}
                        <span className="ml-1.5 mono text-[8px] font-normal text-white/30">
                          {item.size === "small" ? "BÁSICO" : item.size === "medium" ? "MEDIO" : "COMPLETO"}
                        </span>
                      </p>
                      <p className="mono text-[8.5px] text-muted">
                        {owned > 0 ? `en inventario: ${owned}` : item.ads ? `o ${item.ads} anuncios` : "sin anuncios"}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      style={{ minWidth: 84 }}
                      disabled={!affordable || Boolean(busy)}
                      onClick={() => buyCare(item)}
                    >
                      {busy === `care-${item.key}` ? "…" : `${formatCoins(item.price)} BC`}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      <section>
        <SectionTitle right={<span className="mono text-[8px] text-cyan">solo XP</span>}>
          Sobrecargas de XP
        </SectionTitle>
        <div className="space-y-1.5">
          {Object.values(me.config.boosts).map((boost) => {
            const active = activeBoosts.find((item) => item.key === boost.key);
            return (
              <div
                key={boost.key}
                className={cn("shop-item", active && "border-cyan/25")}
                style={active ? { background: "rgba(61,240,255,.045)" } : undefined}
              >
                <span className="shop-icon text-cyan">
                  <BoltIcon size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11.5px] font-bold">
                    {boost.label}
                    <span className="ml-1.5 mono text-[8px] text-cyan/60">x{boost.multiplier} XP</span>
                  </p>
                  <p className="mono text-[8.5px] text-muted">
                    {active ? (
                      <>
                        activo · <TimeLeft seconds={active.remaining_seconds} />
                      </>
                    ) : (
                      boost.description
                    )}
                  </p>
                  {active ? (
                    <div className="mt-1">
                      <Progress
                        value={(active.remaining_seconds / (boost.duration || 1)) * 100}
                        tone="cyan"
                      />
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-xs"
                  style={{ minWidth: 84 }}
                  disabled={balance < boost.price || Boolean(busy)}
                  onClick={() => buyBoost(boost)}
                >
                  {busy === `boost-${boost.key}` ? "…" : active ? `+${formatCoins(boost.price)}` : `${formatCoins(boost.price)} BC`}
                </button>
              </div>
            );
          })}
        </div>
        <p className="mt-1.5 text-center text-[9px] text-white/30">
          Las sobrecargas solo aceleran el XP. La producción de Botcoins se cuida con aceite, batería y mantenimiento.
        </p>
      </section>

      <section>
        <SectionTitle>Ranuras del taller</SectionTitle>
        <div className="panel p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="kicker">Slots actuales</p>
              <p className="mono mt-0.5 text-[20px] font-black">
                {me.user.slots}
                <span className="text-[10px] text-muted"> / {me.config.max_slots}</span>
              </p>
            </div>
            <div className="flex gap-1">
              {Array.from({ length: me.config.max_slots }, (_, index) => (
                <span
                  key={index}
                  className="h-6 w-3.5 rounded-sm border"
                  style={{
                    borderColor: index < me.user.slots ? "rgba(182,255,46,.4)" : "rgba(255,255,255,.08)",
                    background: index < me.user.slots ? "rgba(182,255,46,.18)" : "transparent",
                  }}
                />
              ))}
            </div>
          </div>
          {me.next_slot_price ? (
            <button
              type="button"
              className="btn btn-primary btn-block mt-3"
              disabled={balance < me.next_slot_price || Boolean(busy)}
              onClick={buySlot}
            >
              {busy === "slot"
                ? "Ampliando…"
                : `Ampliar a ${me.user.slots + 1} slots · ${formatCoins(me.next_slot_price)} BC`}
            </button>
          ) : (
            <div className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.02] py-2 text-[10px] text-muted">
              <LockIcon size={11} /> Taller al máximo ({me.config.max_slots} slots)
            </div>
          )}
          <p className="mt-1.5 text-center text-[9px] text-white/30">
            Cada ranura alberga un robot minando. Los robots en stasis no ocupan ranura.
          </p>
        </div>
      </section>

      <section>
        <SectionTitle right={<span className="mono text-[8px]">{pieceCount}/{piecesRequired} piezas</span>}>
          Ensamblaje
        </SectionTitle>
        <div className="panel scan-card p-3">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-lime/25 bg-lime/5 text-lime">
              <RadarIcon size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-bold">Piezas de máquina normal</p>
              <p className="mt-0.5 text-[10px] leading-relaxed text-muted">
                Reúne {piecesRequired} piezas (recompensa del día 7) para ensamblar un robot{" "}
                <span className="text-lime">Poco Común</span> garantizado, listo para activar.
              </p>
            </div>
          </div>
          <div className="mt-2.5">
            <Progress value={(Math.min(pieceCount, piecesRequired) / piecesRequired) * 100} />
          </div>
          <button
            type="button"
            className="btn btn-primary btn-block mt-2.5"
            disabled={pieceCount < piecesRequired || Boolean(busy)}
            onClick={craft}
          >
            {busy === "craft" ? "Ensamblando…" : `Ensamblar robot · ${piecesRequired} piezas`}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-block mt-1"
            onClick={onGoSalon}
          >
            Conseguir más piezas en el Salón <PlusIcon size={12} />
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2">
        <StatTile label="Gasto cuidado" value="240–1.350" hint="BC por ítem" />
        <StatTile label="Impuesto retiro" value={`${me.withdrawal.fee_percent}%`} hint={`mín. ${formatCoins(me.withdrawal.threshold)} BC`} />
      </div>

      <div className="panel-flat flex items-start gap-2 p-3">
        <GiftIcon size={15} className="mt-0.5 shrink-0 text-amber" />
        <p className="text-[10px] leading-relaxed text-muted">
          Los ítems se guardan en el inventario. Puedes aplicarlos desde la ficha de cada robot. El cuidado
          perfecto (los tres al 100%) paga un extra de{" "}
          <span className="text-amber">{Math.round((me.config.pristine_bonus - 1) * 100)}%</span> y da XP extra.
        </p>
      </div>

      <p className="mono text-center text-[8px] uppercase tracking-[0.2em] text-white/20">
        Precios fijados por el sindicato de chatarreros · {formatDecimal(me.user.balance / 1000)}k BC en caja
      </p>
    </>
  );
}
