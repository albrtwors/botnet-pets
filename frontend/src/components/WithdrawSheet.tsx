"use client";

import { useEffect, useMemo, useState } from "react";

import {
  CheckIcon,
  ClockIcon,
  CoinIcon,
  LockIcon,
  WalletIcon,
  XIcon,
} from "@/components/icons";
import { Pill, Progress, SectionTitle, Sheet } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { cn, formatCoins, formatDateTime, shortAddress } from "@/lib/format";
import { haptic } from "@/lib/telegram";
import type { WithdrawalRecord } from "@/lib/types";
import { useGame } from "@/providers/GameProvider";
import { useToast } from "@/providers/ToastProvider";

const STATUS_META: Record<
  WithdrawalRecord["status"],
  { label: string; color: string; icon: typeof ClockIcon }
> = {
  pending: { label: "En revisión", color: "#ffb020", icon: ClockIcon },
  approved: { label: "Aprobado", color: "#47e08b", icon: CheckIcon },
  rejected: { label: "Rechazado", color: "#ff5f6d", icon: XIcon },
};

export function WithdrawSheet({
  open,
  focusWallet,
  onClose,
}: {
  open: boolean;
  focusWallet: boolean;
  onClose: () => void;
}) {
  const { me, run } = useGame();
  const { toast } = useToast();
  const [wallet, setWallet] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (open && me) {
      setWallet(me.user.wallet_address ?? "");
      setAmount("");
    }
  }, [open, me?.user.wallet_address]); // eslint-disable-line react-hooks/exhaustive-deps

  const threshold = me?.withdrawal.threshold ?? 1_000_000;
  const minAmount = me?.config.app.withdraw.min_amount ?? threshold;
  const feePct = me?.withdrawal.fee_percent ?? 5;
  const tonRate = me?.config.app.withdraw.ton_per_million ?? 12.5;
  const balance = me?.user.balance ?? 0;
  const walletSaved = Boolean(me?.user.wallet_address);
  const walletDirty = wallet.trim() !== (me?.user.wallet_address ?? "");

  const parsed = useMemo(() => {
    const raw = amount.replace(/[^\d]/g, "");
    return raw ? parseInt(raw, 10) : 0;
  }, [amount]);

  const fee = Math.floor((parsed * feePct) / 100);
  const net = Math.max(0, parsed - fee);
  const tonEstimate = (net / 1_000_000) * tonRate;
  const eligible = balance >= threshold;
  const missing = Math.max(0, threshold - balance);
  const amountValid =
    parsed >= minAmount &&
    parsed <= Math.floor(balance) &&
    net > 0 &&
    walletSaved &&
    !walletDirty;

  const saveWallet = async () => {
    if (!wallet.trim()) {
      toast("Introduce una dirección TON.", "warning");
      return;
    }
    setBusy("wallet");
    try {
      await run(api.setWallet(wallet.trim()));
      haptic("success");
      toast("Billetera TON conectada.", "success");
    } catch (error) {
      haptic("error");
      toast(error instanceof ApiError ? error.message : "Dirección inválida.", "error");
    } finally {
      setBusy(null);
    }
  };

  const requestWithdrawal = async () => {
    if (!amountValid) {
      toast(
        parsed < minAmount
          ? `El mínimo es ${formatCoins(minAmount)} BC.`
          : parsed > balance
            ? "Saldo insuficiente."
            : !walletSaved || walletDirty
              ? "Guarda la billetera antes de retirar."
              : "Importe inválido.",
        "warning",
      );
      return;
    }
    setBusy("withdraw");
    try {
      const result = await run(api.requestWithdrawal(parsed));
      setAmount("");
      haptic("success");
      toast(
        `Retiro ${result.withdrawal.reference ?? ""} solicitado. Revisión manual en 24–72 h.`,
        "success",
      );
    } catch (error) {
      haptic("error");
      toast(error instanceof ApiError ? error.message : "No se pudo solicitar el retiro.", "error");
    } finally {
      setBusy(null);
    }
  };

  if (!me) return null;
  const history = me.withdrawal.history;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      tone="amber"
      title={
        <span className="flex items-center gap-2">
          <WalletIcon size={16} className="text-amber" /> Retirar Botcoins
        </span>
      }
      subtitle="Retiro manual en TON. Se bloquea hasta 1.000.000 BC y se revisa en 24–72 h."
    >
      <div className="space-y-4">
        <div className="panel-inset p-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="kicker">Saldo retirable</p>
              <p className="mono mt-0.5 text-[20px] font-black text-amber">
                {formatCoins(balance)}
                <span className="ml-1 text-[9px] font-normal text-muted">BC</span>
              </p>
            </div>
            {eligible ? (
              <Pill color="var(--lime)">
                <CheckIcon size={9} /> HABILITADO
              </Pill>
            ) : (
              <Pill color="#ffb020">
                <LockIcon size={9} /> BLOQUEADO
              </Pill>
            )}
          </div>
          {!eligible ? (
            <>
              <div className="mt-2">
                <Progress value={(balance / threshold) * 100} tone="amber" />
              </div>
              <p className="mt-1.5 mono text-[9px] text-amber/70">
                Faltan {formatCoins(missing)} BC para desbloquear el retiro.
              </p>
            </>
          ) : (
            <p className="mt-1.5 text-[9px] leading-relaxed text-white/40">
              Comisión del {feePct}% · se retiene el importe completo hasta la revisión. Si se rechaza,
              vuelve íntegro a tu saldo.
            </p>
          )}
        </div>

        <div>
          <label className="field-label" htmlFor="ton-wallet">
            Billetera TON
          </label>
          <div className="flex gap-1.5">
            <input
              id="ton-wallet"
              className="field flex-1"
              placeholder="EQ… o UQ…"
              value={wallet}
              autoFocus={focusWallet && !walletSaved}
              onChange={(event) => setWallet(event.target.value)}
              spellCheck={false}
            />
            <button
              type="button"
              className={cn("btn btn-sm", walletDirty || !walletSaved ? "btn-primary" : "btn-secondary")}
              onClick={saveWallet}
              disabled={Boolean(busy) || (!walletDirty && walletSaved) || !wallet.trim()}
            >
              {busy === "wallet" ? "…" : walletSaved && !walletDirty ? "OK" : "Guardar"}
            </button>
          </div>
          <p className="mt-1 text-[9px] leading-relaxed text-white/30">
            Solo TON. Verifica la dirección: los retiros aprobados son irreversibles.
          </p>
        </div>

        <div>
          <label className="field-label" htmlFor="withdraw-amount">
            Importe a retirar
          </label>
          <div className="relative">
            <input
              id="withdraw-amount"
              className="field pr-14"
              inputMode="numeric"
              placeholder={formatCoins(Math.floor(balance))}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <span className="mono pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[9px] text-muted">
              BC
            </span>
          </div>
          <div className="mt-1.5 flex gap-1.5">
            {[
              { label: "Mínimo", value: minAmount },
              { label: "Mitad", value: Math.floor(balance / 2) },
              { label: "Máximo", value: Math.floor(balance) },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="btn btn-secondary btn-xs flex-1"
                onClick={() => setAmount(String(preset.value))}
                disabled={preset.value <= 0}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="mt-2 panel-inset p-2.5">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-muted">Importe</span>
              <span className="mono">{formatCoins(parsed)} BC</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[10px]">
              <span className="text-muted">Comisión ({feePct}%)</span>
              <span className="mono text-danger">−{formatCoins(fee)} BC</span>
            </div>
            <div className="mt-1 flex items-center justify-between border-t border-white/5 pt-1 text-[10px]">
              <span className="font-semibold">Recibes</span>
              <span className="mono font-bold text-lime">{formatCoins(net)} BC</span>
            </div>
            <div className="mt-0.5 flex items-center justify-between text-[9px]">
              <span className="text-white/30">≈ TON estimado</span>
              <span className="mono text-cyan/80">{tonEstimate.toFixed(4)} TON</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={requestWithdrawal}
          disabled={!eligible || !amountValid || Boolean(busy)}
        >
          {busy === "withdraw" ? (
            "Enviando solicitud…"
          ) : (
            <>
              <CoinIcon size={13} /> Solicitar retiro
            </>
          )}
        </button>
        <p className="text-center text-[9px] leading-relaxed text-white/30">
          Estimación TON orientativa a {tonRate} TON por millón. El tipo final se fija al aprobar.
        </p>

        {history.length > 0 ? (
          <div>
            <SectionTitle>Historial</SectionTitle>
            <div className="space-y-1">
              {history.map((entry) => {
                const meta = STATUS_META[entry.status];
                const Icon = meta.icon;
                return (
                  <div
                    key={entry.id}
                    className="flex items-center gap-2 rounded-lg border border-white/5 bg-white/[0.015] px-2 py-1.5"
                  >
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-lg border"
                      style={{ color: meta.color, borderColor: `${meta.color}44`, background: `${meta.color}12` }}
                    >
                      <Icon size={12} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="mono text-[10px] font-bold">{formatCoins(entry.amount)} BC</p>
                      <p className="mono text-[8px] text-white/30">
                        {formatDateTime(entry.created_at)} · {shortAddress(entry.wallet_address)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="mono text-[9.5px]" style={{ color: meta.color }}>
                        {meta.label}
                      </p>
                      <p className="mono text-[7.5px] text-white/25">
                        neto {formatCoins(entry.net_amount)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="panel-flat flex items-start gap-2 p-2.5">
          <LockIcon size={13} className="mt-0.5 shrink-0 text-amber/70" />
          <p className="text-[9px] leading-relaxed text-white/40">
            Los retiros los revisa una persona. El importe se descuenta al solicitarlo para evitar dobles
            gastos. Si se rechaza, se devuelve completo y verás el movimiento en tu historial.
          </p>
        </div>
      </div>
    </Sheet>
  );
}
