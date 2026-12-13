const DISMISSED_KEY = "botnet_pets_named_bots";

export const BOT_NAME_RE = /^[A-Za-z0-9ÁÉÍÓÚáéíóúÑñÜü _\-.]+$/;

/** Keep control characters out and respect the server-side 20 char cap. */
export function sanitizeBotName(raw: string): string {
  return (raw || "")
    .replace(/[\u200b\x00-\x1f\x7f]/g, "")
    .replace(/\s{2,}/g, " ")
    .slice(0, 20);
}

export function botNameError(raw: string): string | null {
  const clean = sanitizeBotName(raw).trim();
  if (clean.length === 0) return null;
  if (clean.length < 2) return "Usa al menos 2 caracteres.";
  if (!BOT_NAME_RE.test(clean)) {
    return "Solo letras, números, espacios, guiones, puntos y guiones bajos.";
  }
  return null;
}

function readDismissed(): number[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(DISMISSED_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((id) => Number.isFinite(Number(id))).map(Number) : [];
  } catch {
    return [];
  }
}

export function isNamePromptDismissed(botId: number): boolean {
  return readDismissed().includes(botId);
}

export function dismissNamePrompt(botId: number): void {
  if (typeof window === "undefined") return;
  try {
    const current = readDismissed();
    if (!current.includes(botId)) {
      window.localStorage.setItem(DISMISSED_KEY, JSON.stringify([...current, botId].slice(-100)));
    }
  } catch {
    // localStorage can fail in private mode; the prompt will simply be shown again.
  }
}
