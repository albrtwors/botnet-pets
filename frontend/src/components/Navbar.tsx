"use client";

import {
  BotIcon,
  GiftIcon,
  ShopIcon,
  SparkIcon,
  UsersIcon,
} from "@/components/icons";
import type { TabKey } from "@/components/AppShell";
import { cn } from "@/lib/format";

const ITEMS: Array<{
  key: TabKey;
  label: string;
  icon: typeof BotIcon;
}> = [
  { key: "bots", label: "Bots", icon: BotIcon },
  { key: "shop", label: "Tienda", icon: ShopIcon },
  { key: "rewards", label: "Premios", icon: GiftIcon },
  { key: "social", label: "Social", icon: UsersIcon },
  { key: "salon", label: "Salón", icon: SparkIcon },
];

interface NavbarProps {
  tab: TabKey;
  onChange: (tab: TabKey) => void;
  badges: Partial<Record<TabKey, number | "dot">>;
}

export function Navbar({ tab, onChange, badges }: NavbarProps) {
  return (
    <nav className="navbar" aria-label="Navegación principal">
      <div className="navbar-inner">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const badge = badges[item.key];
          return (
            <button
              key={item.key}
              type="button"
              className={cn("nav-item", tab === item.key && "active")}
              onClick={() => onChange(item.key)}
              aria-current={tab === item.key ? "page" : undefined}
            >
              <Icon size={19} />
              <span>{item.label}</span>
              {badge === "dot" ? (
                <span className="nav-badge dot" />
              ) : badge ? (
                <span className="nav-badge">{badge > 9 ? "9+" : badge}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
