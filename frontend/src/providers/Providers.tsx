"use client";

import type { ReactNode } from "react";

import { AdProvider } from "@/providers/AdProvider";
import { GameProvider } from "@/providers/GameProvider";
import { ToastProvider } from "@/providers/ToastProvider";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <GameProvider>
        <AdProvider>{children}</AdProvider>
      </GameProvider>
    </ToastProvider>
  );
}
