"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

import { BotDetailSheet } from "@/components/BotDetailSheet";
import { Navbar } from "@/components/Navbar";
import { RobotNameSheet, type NameTarget } from "@/components/RobotNameSheet";
import { Topbar } from "@/components/Topbar";
import { WithdrawSheet } from "@/components/WithdrawSheet";
import { BotsView } from "@/components/views/BotsView";
import { RewardsView } from "@/components/views/RewardsView";
import { SalonView } from "@/components/views/SalonView";
import { ShopView } from "@/components/views/ShopView";
import { SocialView } from "@/components/views/SocialView";
import { isNamePromptDismissed } from "@/lib/naming";
import { useGame } from "@/providers/GameProvider";

export type TabKey = "bots" | "shop" | "rewards" | "social" | "salon";

const TABS: TabKey[] = ["bots", "shop", "rewards", "social", "salon"];
const TAB_KEY = "botnet_pets_tab";

export function AppShell() {
  const { me, live, loading, authError, refresh, retry } = useGame();
  const reduceMotion = useReducedMotion();
  const [tab, setTab] = useState<TabKey>("bots");
  const [botId, setBotId] = useState<number | null>(null);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [nameTarget, setNameTarget] = useState<NameTarget | null>(null);
  const promptedNames = useRef<Set<number>>(new Set());

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(TAB_KEY) as TabKey | null;
      if (stored && TABS.includes(stored)) setTab(stored);
    } catch {
      // ignore storage failures
    }
  }, []);

  useEffect(() => {
    if (!me || nameTarget || botId !== null) return;
    // The initial robot is already in the player's fleet on first open, so it
    // has no reveal. Later robots ask for a name when their reveal closes.
    const initial = me.bots.find(
      (bot) =>
        bot.is_initial &&
        bot.needs_name &&
        bot.status === "stasis" &&
        !promptedNames.current.has(bot.id) &&
        !isNamePromptDismissed(bot.id),
    );
    if (!initial) return;
    promptedNames.current.add(initial.id);
    setNameTarget({
      id: initial.id,
      name: initial.name,
      species: initial.species,
      rankColor: initial.rank_color,
      rankLabel: initial.rank_label,
    });
  }, [me, nameTarget, botId]);

  const openName = useCallback(
    (id: number) => {
      const bot = me?.bots.find((candidate) => candidate.id === id);
      if (!bot) return;
      promptedNames.current.add(bot.id);
      setNameTarget({
        id: bot.id,
        name: bot.name,
        species: bot.species,
        rankColor: bot.rank_color,
        rankLabel: bot.rank_label,
      });
    },
    [me],
  );

  const changeTab = useCallback((next: TabKey) => {
    setTab(next);
    try {
      window.localStorage.setItem(TAB_KEY, next);
    } catch {
      // ignore
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const openWithdraw = useCallback(() => {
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
          onWithdraw={openWithdraw}
        />

        <main className="app-main">
          <motion.div
            key={tab}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: reduceMotion ? 0.001 : 0.22,
              ease: "easeOut",
            }}
            className="space-y-5"
          >
            {tab === "bots" && (
              <BotsView
                onOpenBot={(id) => setBotId(id)}
                onGoShop={() => changeTab("shop")}
                onGoSalon={() => changeTab("salon")}
                onRefresh={refresh}
              />
            )}
            {tab === "shop" && (
              <ShopView onOpenBot={(id) => setBotId(id)} onGoSalon={() => changeTab("salon")} />
            )}
            {tab === "rewards" && <RewardsView onGoShop={() => changeTab("shop")} />}
            {tab === "social" && <SocialView />}
            {tab === "salon" && (
              <SalonView
                onGoBots={() => changeTab("bots")}
                onNameBot={openName}
                onOpenBot={(id) => {
                  setBotId(id);
                  changeTab("bots");
                }}
              />
            )}
          </motion.div>
        </main>

        <Navbar tab={tab} onChange={changeTab} badges={badges} />

        <BotDetailSheet botId={botId} onClose={() => setBotId(null)} />
        <RobotNameSheet target={nameTarget} onClose={() => setNameTarget(null)} />
        <WithdrawSheet open={withdrawOpen} onClose={() => setWithdrawOpen(false)} />
      </div>
    </>
  );
}
