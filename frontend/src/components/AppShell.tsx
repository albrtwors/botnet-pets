"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { BotDetailSheet } from "@/components/BotDetailSheet";
import { Navbar } from "@/components/Navbar";
import { Topbar } from "@/components/Topbar";
import { WithdrawSheet } from "@/components/WithdrawSheet";
import { BotsView } from "@/components/views/BotsView";
import { RewardsView } from "@/components/views/RewardsView";
import { SalonView } from "@/components/views/SalonView";
import { ShopView } from "@/components/views/ShopView";
import { SocialView } from "@/components/views/SocialView";
import { useGame } from "@/providers/GameProvider";

export type TabKey = "bots" | "shop" | "rewards" | "social" | "salon";

const TABS: TabKey[] = ["bots", "shop", "rewards", "social", "salon"];
const TAB_KEY = "botnet_pets_tab";

export function AppShell() {
  const { me, live, loading, authError, refresh, retry } = useGame();
  const [tab, setTab] = useState<TabKey>("bots");
  const [botId, setBotId] = useState<number | null>(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [focusWallet, setFocusWallet] = useState(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(TAB_KEY) as TabKey | null;
      if (stored && TABS.includes(stored)) setTab(stored);
    } catch {
      // ignore storage failures
    }
  }, []);

  const changeTab = useCallback((next: TabKey) => {
    setTab(next);
    try {
      window.localStorage.setItem(TAB_KEY, next);
    } catch {
      // ignore
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const openWallet = useCallback(() => {
    setFocusWallet(true);
    setWalletOpen(true);
  }, []);

  const openWithdraw = useCallback(() => {
    setFocusWallet(false);
    setWithdrawOpen(true);
  }, []);

  const badges = useMemo(() => {
    const result: Partial<Record<TabKey, number | "dot">> = {};
    if (!me) return result;
    if (me.daily.can_claim) result.rewards = "dot";
    if (me.free_roll_available) result.salon = "dot";
    else if (me.machine_pieces >= 3) result.salon = "dot";
    const needsCare = live.bots.some(
      (bot) => bot.status === "active" && bot.liveCareState === "critical",
    );
    if (needsCare) result.bots = 1;
    return result;
  }, [me, live.bots]);

  if (loading && !me) {
    return (
      <>
        <div className="app-bg" />
        <div className="app-frame">
          <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 px-6">
            <div className="relative flex h-20 w-20 items-center justify-center">
              <span className="absolute inset-0 rounded-[26px] border border-lime/25 bg-lime/5" />
              <span className="absolute inset-0 rounded-[26px] border border-cyan/10" style={{ transform: "rotate(12deg)" }} />
              <span className="font-mono text-2xl font-black text-lime">BP</span>
            </div>
            <div className="text-center">
              <p className="kicker">Iniciando taller</p>
              <h1 className="mt-1 text-lg font-extrabold tracking-tight">BOTNET PETS</h1>
            </div>
            <div className="loader-ring" />
            <div className="w-52">
              <div className="loading-bar">
                <span />
              </div>
            </div>
            <p className="max-w-[240px] text-center text-[11px] leading-relaxed text-muted">
              Sincronizando tus robots con la red de minería…
            </p>
          </div>
        </div>
      </>
    );
  }

  if (!me) {
    return (
      <>
        <div className="app-bg" />
        <div className="app-frame">
          <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-5 px-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-danger/40 bg-danger/10 text-danger">
              <span className="font-mono text-lg font-black">!</span>
            </div>
            <div>
              <p className="kicker">Acceso restringido</p>
              <h1 className="mt-1 text-xl font-extrabold">No pudimos abrir el taller</h1>
              <p className="mt-2 max-w-[290px] text-[12px] leading-relaxed text-muted">
                {authError ||
                  "Abre Botnet Pets desde Telegram para validar tu identidad. Si estás en desarrollo, activa NEXT_PUBLIC_DEV_AUTH."}
              </p>
            </div>
            <button type="button" className="btn btn-primary w-full max-w-[240px]" onClick={retry}>
              Reintentar conexión
            </button>
            <p className="mono text-[9px] text-white/25">
              BOTNET PETS · PROTOCOLO DE MINERÍA v1.0
            </p>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="app-bg" />
      <div className="app-frame">
        <Topbar
          me={me}
          balance={live.balance}
          hourly={live.hourly}
          onWallet={openWallet}
          onWithdraw={openWithdraw}
        />

        <main className="app-main">
          {tab === "bots" && (
            <div key="bots" className="page-enter space-y-5">
              <BotsView
                onOpenBot={(id) => setBotId(id)}
                onGoShop={() => changeTab("shop")}
                onGoSalon={() => changeTab("salon")}
                onRefresh={refresh}
              />
            </div>
          )}
          {tab === "shop" && (
            <div key="shop" className="page-enter space-y-5">
              <ShopView onOpenBot={(id) => setBotId(id)} onGoSalon={() => changeTab("salon")} />
            </div>
          )}
          {tab === "rewards" && (
            <div key="rewards" className="page-enter space-y-5">
              <RewardsView onGoShop={() => changeTab("shop")} />
            </div>
          )}
          {tab === "social" && (
            <div key="social" className="page-enter space-y-5">
              <SocialView />
            </div>
          )}
          {tab === "salon" && (
            <div key="salon" className="page-enter space-y-5">
              <SalonView
                onGoBots={() => changeTab("bots")}
                onOpenBot={(id) => {
                  setBotId(id);
                  changeTab("bots");
                }}
              />
            </div>
          )}
        </main>

        <Navbar tab={tab} onChange={changeTab} badges={badges} />

        <BotDetailSheet botId={botId} onClose={() => setBotId(null)} />
        <WithdrawSheet
          open={walletOpen || withdrawOpen}
          focusWallet={focusWallet}
          onClose={() => {
            setWalletOpen(false);
            setWithdrawOpen(false);
          }}
        />
      </div>
    </>
  );
}
