"use client";

export interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    user?: {
      id: number;
      first_name?: string;
      last_name?: string;
      username?: string;
      photo_url?: string;
      language_code?: string;
    };
    start_param?: string;
  };
  ready: () => void;
  expand: () => void;
  close: () => void;
  colorScheme: "light" | "dark";
  themeParams: Record<string, string>;
  isExpanded: boolean;
  viewportStableHeight: number;
  setHeaderColor: (color: string) => void;
  setBackgroundColor: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  disableVerticalSwipes?: () => void;
  enableClosingConfirmation?: () => void;
  openTelegramLink: (url: string) => void;
  openLink: (url: string) => void;
  openInvoice?: (url: string, callback?: (status: string) => void) => void;
  shareToStory?: (url: string, params?: object) => void;
  HapticFeedback?: {
    impactOccurred: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
    notificationOccurred: (type: "error" | "success" | "warning") => void;
    selectionChanged: () => void;
  };
  version?: string;
  platform?: string;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

export function getWebApp(): TelegramWebApp | null {
  if (typeof window === "undefined") return null;
  return window.Telegram?.WebApp ?? null;
}

export function initTelegram(): TelegramWebApp | null {
  const webApp = getWebApp();
  if (!webApp) return null;
  try {
    webApp.ready();
    webApp.expand();
    webApp.setHeaderColor("#070a0d");
    webApp.setBackgroundColor("#070a0d");
    webApp.setBottomBarColor?.("#070a0d");
    webApp.disableVerticalSwipes?.();
  } catch {
    // Older clients may not support every method.
  }
  return webApp;
}

export const DEV_AUTH = process.env.NEXT_PUBLIC_DEV_AUTH === "1";
export const DEV_INIT_DATA = `dev:${process.env.NEXT_PUBLIC_DEV_TELEGRAM_ID || "100001"}:${
  process.env.NEXT_PUBLIC_DEV_USERNAME || "neo_rider"
}:${process.env.NEXT_PUBLIC_DEV_FIRST_NAME || "Neo"}`;

export function getInitData(): string {
  const webApp = getWebApp();
  if (webApp?.initData) return webApp.initData;
  if (DEV_AUTH) return DEV_INIT_DATA;
  return "";
}

export function isInsideTelegram(): boolean {
  const webApp = getWebApp();
  return Boolean(webApp?.initData);
}

export function haptic(
  type: "success" | "error" | "warning" | "light" | "medium" | "selection" = "light",
) {
  const haptics = getWebApp()?.HapticFeedback;
  if (!haptics) return;
  try {
    if (type === "success" || type === "error" || type === "warning") {
      haptics.notificationOccurred(type);
    } else if (type === "selection") {
      haptics.selectionChanged();
    } else {
      haptics.impactOccurred(type);
    }
  } catch {
    // ignore
  }
}

export function openTelegramLink(url: string) {
  const webApp = getWebApp();
  if (webApp) {
    webApp.openTelegramLink(url);
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export function shareInvite(link: string, text: string) {
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
  openTelegramLink(shareUrl);
}

export async function openInvoice(url: string): Promise<string> {
  const webApp = getWebApp();
  if (webApp?.openInvoice) {
    return new Promise((resolve) => {
      webApp.openInvoice!(url, (status) => resolve(status));
    });
  }
  window.open(url, "_blank", "noopener,noreferrer");
  return "opened_external";
}

export function getStartParam(): string | null {
  return getWebApp()?.initDataUnsafe?.start_param ?? null;
}
