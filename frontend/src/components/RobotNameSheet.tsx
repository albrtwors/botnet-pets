"use client";

import { useEffect, useMemo, useState } from "react";

import { RobotAvatar } from "@/components/RobotAvatar";
import { CheckIcon, SparkIcon } from "@/components/icons";
import { Sheet } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { cn } from "@/lib/format";
import {
  BOT_NAME_RE,
  botNameError,
  dismissNamePrompt,
  sanitizeBotName,
} from "@/lib/naming";
import { haptic } from "@/lib/telegram";
import { useGame } from "@/providers/GameProvider";
import { useToast } from "@/providers/ToastProvider";

export interface NameTarget {
  id: number;
  name: string;
  species?: string;
  rankColor?: string;
  rankLabel?: string;
}

export function RobotNameSheet({
  target,
  onClose,
}: {
  target: NameTarget | null;
  onClose: () => void;
}) {
  const { run } = useGame();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setName(target.name);
    setError(null);
    setBusy(false);
  }, [target?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const defaultName = target?.name ?? "";
  const clean = sanitizeBotName(name).trim();
  const validation = useMemo(() => botNameError(name), [name]);
  const unchanged = clean === defaultName;
  const valid = !validation && (clean.length === 0 || (clean.length >= 2 && BOT_NAME_RE.test(clean)));

  const finish = (notify?: string) => {
    if (target) dismissNamePrompt(target.id);
    onClose();
    if (notify) toast(notify, "success");
  };

  const skip = () => {
    haptic("light");
    finish();
  };

  const save = async () => {
    if (!target || busy) return;
    if (!valid) {
      setError(validation ?? "Nombre inválido.");
      haptic("warning");
      return;
    }
    if (clean.length === 0 || unchanged) {
      finish();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await run(api.renameBot(target.id, clean));
      haptic("success");
      finish(`Ahora se llama ${clean}.`);
    } catch (err) {
      haptic("error");
      setError(err instanceof ApiError ? err.message : "No se pudo guardar el nombre.");
    } finally {
      setBusy(false);
    }
  };

  if (!target) return null;

  return (
    <Sheet
      open={Boolean(target)}
      onClose={skip}
      tone="lime"
      title={
        <span className="flex items-center gap-2">
          <SparkIcon size={16} className="text-lime" /> Nombre del robot
        </span>
      }
      subtitle="Ponle un nombre propio. Puedes cambiarlo cuando quieras desde su ficha."
    >
      <div className="space-y-4">
        <div
          className="flex items-center gap-3 rounded-2xl border p-3"
          style={{
            borderColor: `${target.rankColor ?? "#b6ff2e"}33`,
            background: `radial-gradient(120% 90% at 50% 0%, ${target.rankColor ?? "#b6ff2e"}14, transparent 62%), rgba(4,8,10,.45)`,
          }}
        >
          <RobotAvatar
            species={target.species ?? "scrap"}
            rankColor={target.rankColor ?? "#b6ff2e"}
            status="stasis"
            size={64}
          />
          <div className="min-w-0 flex-1">
            <p className="mono text-[8px] uppercase tracking-[0.18em] text-white/35">
              Nuevo robot
            </p>
            <p className="truncate text-[15px] font-extrabold" style={{ color: target.rankColor }}>
              {defaultName}
            </p>
            <p className="mono text-[9px] text-muted">{target.rankLabel ?? "Robot de taller"}</p>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="field-label !mb-0" htmlFor="robot-name">
              Nombre personalizado
            </label>
            <span className={cn("mono text-[8px]", name.length > 20 ? "text-danger" : "text-white/30")}>
              {sanitizeBotName(name).length}/20
            </span>
          </div>
          <input
            id="robot-name"
            className="field"
            placeholder={defaultName}
            value={name}
            maxLength={20}
            autoFocus
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => {
              setName(sanitizeBotName(event.target.value));
              setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void save();
              }
            }}
          />
          <p className={cn("mt-1.5 text-[9px] leading-relaxed", error ? "text-danger" : "text-white/30")}>
            {error ?? "2–20 caracteres. Si lo dejas vacío, conserva el nombre automático."}
          </p>
        </div>

        <div className="flex gap-2">
          <button type="button" className="btn btn-secondary flex-1" onClick={skip} disabled={busy}>
            Mantener {defaultName.length > 14 ? "nombre" : defaultName}
          </button>
          <button
            type="button"
            className="btn btn-primary flex-1"
            onClick={save}
            disabled={busy || Boolean(validation)}
          >
            {busy ? (
              "Guardando…"
            ) : (
              <>
                <CheckIcon size={12} /> Guardar nombre
              </>
            )}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
