"use client";

import { useEffect, type ReactNode } from "react";

import { cn } from "@/lib/format";
import { XIcon } from "@/components/icons";

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  tone?: "default" | "lime" | "amber" | "cyan";
}

export function Sheet({ open, onClose, title, subtitle, children, footer, tone = "default" }: SheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="overlay" onClick={onClose} role="presentation">
      <div
        className={cn("sheet", tone !== "default" && `sheet-${tone}`)}
        role="dialog"
        aria-modal="true"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-handle" />
        <div className="sheet-head">
          <div>
            {title ? <h2 className="text-[17px] font-extrabold tracking-tight">{title}</h2> : null}
            {subtitle ? <p className="mt-0.5 text-[11px] leading-snug text-muted">{subtitle}</p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <XIcon size={15} />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer ? <div className="sheet-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-3">
      <h3 className="section-title flex-1">{children}</h3>
      {right ? <div className="shrink-0">{right}</div> : null}
    </div>
  );
}

interface StatRowProps {
  label: string;
  short: string;
  color: string;
  value: number;
  critical: number;
  optimal: number;
  compact?: boolean;
}

export function StatRow({ label, short, color, value, critical, optimal, compact }: StatRowProps) {
  const isCritical = value < critical;
  const isOptimal = value >= optimal;
  return (
    <div className="stat-row" title={`${label}: ${value.toFixed(1)}%`}>
      <span className="stat-label" style={{ color: isCritical ? "var(--danger)" : undefined }}>
        <span
          className="inline-block h-1.5 w-1.5 rounded-full"
          style={{ background: color, boxShadow: `0 0 6px ${color}` }}
        />
        {compact ? short : label}
      </span>
      <div className={cn("stat-bar", isCritical && "critical")}>
        <div
          className="stat-fill"
          style={{ width: `${Math.max(0, Math.min(100, value))}%`, color }}
        />
      </div>
      <span
        className="stat-value"
        style={{ color: isCritical ? "var(--danger)" : isOptimal ? color : "var(--text)" }}
      >
        {Math.round(value)}%
      </span>
    </div>
  );
}

export function Progress({
  value,
  tone = "lime",
  className,
}: {
  value: number;
  tone?: "lime" | "amber" | "cyan" | "danger";
  className?: string;
}) {
  const palette: Record<string, string> = {
    lime: "linear-gradient(90deg,#b6ff2e,#3df0ff)",
    amber: "linear-gradient(90deg,#ffb020,#ff4f9a)",
    cyan: "linear-gradient(90deg,#3df0ff,#b6ff2e)",
    danger: "linear-gradient(90deg,#ff5f6d,#ffb020)",
  };
  return (
    <div className={cn("progress-track", className)}>
      <span style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: palette[tone] }} />
    </div>
  );
}

export function Pill({
  children,
  color,
  className,
}: {
  children: ReactNode;
  color?: string;
  className?: string;
}) {
  return (
    <span
      className={cn("chip", className)}
      style={color ? { color, borderColor: `${color}55`, background: `${color}14` } : undefined}
    >
      {children}
    </span>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string; badge?: number }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={cn("segmented-item", option.value === value && "active")}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.badge ? <span className="segmented-badge">{option.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon?: ReactNode;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      {icon ? <div style={{ color: "var(--lime)" }}>{icon}</div> : null}
      <div>
        <p className="text-[13px] font-bold text-text">{title}</p>
        {text ? <p className="mt-1 text-[11px] leading-relaxed text-muted">{text}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <span
      className="inline-block animate-spin rounded-full border-2 border-current border-t-transparent"
      style={{ width: size, height: size, opacity: 0.8 }}
    />
  );
}

export function StatTile({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="stat-tile">
      <div className="value">{value}</div>
      <div className="label">{label}</div>
      {hint ? <div className="mt-1 text-[9px] leading-tight text-white/35">{hint}</div> : null}
    </div>
  );
}
