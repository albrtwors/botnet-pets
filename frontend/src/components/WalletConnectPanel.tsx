"use client";

import { useEffect, useMemo, useState } from "react";
import {
  THEME,
  TonConnectUIProvider,
  useTonAddress,
  useTonConnectModal,
  useTonConnectUI,
  useTonWallet,
} from "@tonconnect/ui-react";
import { QRCodeSVG } from "qrcode.react";

import {
  CheckIcon,
  ChevronIcon,
  CopyIcon,
  QrIcon,
  TonIcon,
  WalletIcon,
} from "@/components/icons";
import { Spinner } from "@/components/ui";
import { cn, shortAddress } from "@/lib/format";
import { haptic } from "@/lib/telegram";

const TON_ADDRESS_RE = /^(?:[EU]Q[A-Za-z0-9_\-]{46}|-?[01]:[0-9a-fA-F]{64})$/;

export function isTonAddress(value: string): boolean {
  return TON_ADDRESS_RE.test(value.trim());
}

function manifestUrl(): string {
  if (typeof window === "undefined") return "";
  return `${window.location.origin.replace(/\/$/, "")}/tonconnect-manifest.json`;
}

function copy(value: string) {
  if (typeof navigator === "undefined" || !navigator.clipboard) return;
  void navigator.clipboard.writeText(value).catch(() => undefined);
}

function AddressRow({ address, label }: { address: string; label?: string }) {
  return (
    <div className="wallet-address-row">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-cyan/25 bg-cyan/10 text-cyan">
        <TonIcon size={15} />
      </span>
      <div className="min-w-0 flex-1">
        {label ? <p className="kicker">{label}</p> : null}
        <p className="mono truncate text-[11px] font-bold text-text">{shortAddress(address)}</p>
        <p className="mono truncate text-[8px] text-white/30">{address}</p>
      </div>
      <button
        type="button"
        className="icon-btn"
        style={{ width: 30, height: 30, minWidth: 30 }}
        onClick={() => {
          copy(address);
          haptic("light");
        }}
        aria-label="Copiar dirección"
      >
        <CopyIcon size={12} />
      </button>
    </div>
  );
}

function Intro({ onManual }: { onManual: () => void }) {
  const { open } = useTonConnectModal();

  return (
    <>
      <div className="wallet-emblem">
        <span className="wallet-emblem-ring" />
        <WalletIcon size={34} />
      </div>

      <div className="text-center">
        <p className="kicker">Cobros en TON</p>
        <h3 className="mt-1 text-[17px] font-extrabold tracking-tight">
          Conecta tu billetera
        </h3>
        <p className="mx-auto mt-1.5 max-w-[290px] text-[10.5px] leading-relaxed text-muted">
          Retira tus Botcoins en <span className="text-cyan">TON</span> o{" "}
          <span className="text-cyan">USDT</span> desde{" "}
          <span className="text-amber">1.000.000 BC</span>. El pago se revisa y se envía a esta
          dirección.
        </p>
      </div>

      <div className="panel-inset space-y-1.5 p-2.5 text-[9px] leading-relaxed text-white/45">
        <p>
          <span className="text-text">1.</span> Conecta tu wallet TON (Tonkeeper, MyTonWallet,
          Telegram Wallet…).
        </p>
        <p>
          <span className="text-text">2.</span> Guardamos la dirección en tu cuenta para que el
          retiro llegue al lugar correcto.
        </p>
        <p>
          <span className="text-text">3.</span> La revisión manual tarda 24–72 h. Si se rechaza,
          el saldo vuelve íntegro.
        </p>
      </div>

      <button type="button" className="btn btn-primary btn-block" onClick={() => open()}>
        <TonIcon size={14} /> Conectar billetera TON
      </button>
      <button type="button" className="btn btn-ghost btn-block" onClick={onManual}>
        <WalletIcon size={12} /> Introducir dirección manualmente
      </button>
      <p className="flex items-center justify-center gap-1.5 text-center text-[8.5px] leading-relaxed text-white/25">
        <QrIcon size={11} /> En escritorio TonConnect muestra un QR para escanear con tu wallet.
      </p>
    </>
  );
}

function Connected({
  address,
  current,
  busy,
  onSave,
  onChange,
}: {
  address: string;
  current: string | null;
  busy: boolean;
  onSave: (address: string) => Promise<void>;
  onChange: () => void;
}) {
  const same = current === address;
  return (
    <>
      <div className="flex items-center justify-between">
        <div>
          <p className="kicker">Wallet detectada</p>
          <h3 className="mt-1 text-[16px] font-extrabold tracking-tight">
            {same ? "Ya está vinculada" : "Confirma tu billetera"}
          </h3>
        </div>
        <span
          className={cn(
            "chip",
            same ? "text-lime" : "text-cyan",
          )}
          style={{
            color: same ? "var(--lime)" : "var(--cyan)",
            borderColor: same ? "rgba(182,255,46,.3)" : "rgba(61,240,255,.3)",
          }}
        >
          <CheckIcon size={9} /> {same ? "CONECTADA" : "DETECTADA"}
        </span>
      </div>

      <AddressRow address={address} label="Dirección TON" />

      <div className="wallet-qr">
        <QRCodeSVG
          value={address}
          size={132}
          bgColor="#070d11"
          fgColor="#e7f2ef"
          level="M"
          includeMargin={false}
        />
        <div className="min-w-0">
          <p className="kicker">Verifica la dirección</p>
          <p className="mt-1 text-[9.5px] leading-relaxed text-white/45">
            Escanea el QR con otra wallet para comprobar que la dirección es correcta antes de
            vincularla.
          </p>
          <p className="mono mt-1 break-all text-[8px] text-white/25">{address}</p>
        </div>
      </div>

      <button
        type="button"
        className="btn btn-primary btn-block"
        onClick={() => onSave(address)}
        disabled={busy || same}
      >
        {busy ? (
          <>
            <Spinner size={13} /> Guardando…
          </>
        ) : same ? (
          <>
            <CheckIcon size={12} /> Billetera vinculada
          </>
        ) : (
          <>
            <TonIcon size={13} /> Vincular esta billetera
          </>
        )}
      </button>
      <button type="button" className="btn btn-ghost btn-block" onClick={onChange}>
        Usar otra billetera
      </button>
    </>
  );
}

function Manual({
  current,
  busy,
  onSave,
  onBack,
}: {
  current: string | null;
  busy: boolean;
  onSave: (address: string) => Promise<void>;
  onBack: () => void;
}) {
  const [address, setAddress] = useState(current ?? "");
  const [error, setError] = useState<string | null>(null);
  const valid = isTonAddress(address);

  useEffect(() => {
    setAddress(current ?? "");
    setError(null);
  }, [current]);

  const submit = async () => {
    if (!valid) {
      setError("Dirección TON inválida. Debe empezar por EQ/UQ o usar el formato 0:hex.");
      haptic("warning");
      return;
    }
    setError(null);
    await onSave(address.trim());
  };

  return (
    <>
      <button type="button" className="btn btn-ghost btn-xs w-fit" onClick={onBack}>
        <ChevronIcon size={11} className="rotate-180" /> Volver
      </button>
      <div>
        <p className="kicker">Conexión manual</p>
        <h3 className="mt-1 text-[16px] font-extrabold tracking-tight">Dirección TON</h3>
        <p className="mt-1 text-[10px] leading-relaxed text-muted">
          Pega una dirección que controles. Solo aceptamos TON; los retiros aprobados son
          irreversibles.
        </p>
      </div>
      <div>
        <label className="field-label" htmlFor="manual-ton-wallet">
          Billetera TON
        </label>
        <input
          id="manual-ton-wallet"
          className="field"
          placeholder="EQ… o 0:…"
          value={address}
          spellCheck={false}
          autoFocus
          onChange={(event) => {
            setAddress(event.target.value.trim());
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void submit();
            }
          }}
        />
        <p className={cn("mt-1.5 text-[9px] leading-relaxed", error ? "text-danger" : "text-white/30")}>
          {error ?? "Se guardará en tu cuenta y se usará en los próximos retiros."}
        </p>
      </div>
      <button
        type="button"
        className="btn btn-primary btn-block"
        onClick={submit}
        disabled={busy || !valid}
      >
        {busy ? (
          <>
            <Spinner size={13} /> Guardando…
          </>
        ) : (
          <>
            <CheckIcon size={12} /> Guardar dirección
          </>
        )}
      </button>
    </>
  );
}

function TonConnectBody({
  current,
  busy,
  onSave,
}: {
  current: string | null;
  busy: boolean;
  onSave: (address: string) => Promise<void>;
}) {
  const [tonConnectUI] = useTonConnectUI();
  const wallet = useTonWallet();
  const address = useTonAddress();
  const [manual, setManual] = useState(false);

  if (manual) {
    return (
      <Manual
        current={current}
        busy={busy}
        onSave={onSave}
        onBack={() => setManual(false)}
      />
    );
  }

  if (wallet && address) {
    return (
      <Connected
        address={address}
        current={current}
        busy={busy}
        onSave={onSave}
        onChange={() => {
          void (async () => {
            try {
              await tonConnectUI.disconnect();
            } catch {
              // already disconnected
            }
            await tonConnectUI.openModal();
          })();
        }}
      />
    );
  }

  return <Intro onManual={() => setManual(true)} />;
}

export function WalletConnectPanel({
  current,
  busy,
  onSave,
}: {
  current: string | null;
  busy: boolean;
  onSave: (address: string) => Promise<void>;
}) {
  const url = useMemo(() => manifestUrl(), []);

  if (!url) {
    return <Manual current={current} busy={busy} onSave={onSave} onBack={() => undefined} />;
  }

  return (
    <TonConnectUIProvider
      manifestUrl={url}
      restoreConnection
      language="en"
      uiPreferences={{ theme: THEME.DARK, borderRadius: "m" }}
    >
      <TonConnectBody current={current} busy={busy} onSave={onSave} />
    </TonConnectUIProvider>
  );
}
