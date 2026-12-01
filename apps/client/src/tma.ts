interface SafeAreaInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    user?: { id: number; first_name: string; username?: string; language_code?: string };
    start_param?: string;
  };
  safeAreaInset?: SafeAreaInsets;
  contentSafeAreaInset?: SafeAreaInsets;
  isFullscreen?: boolean;
  onEvent?: (eventType: string, cb: () => void) => void;
  ready: () => void;
  expand: () => void;
  requestFullscreen?: () => void;
  disableVerticalSwipes?: () => void;
  lockOrientation?: (orientation: "portrait" | "landscape") => void;
  enableClosingConfirmation?: () => void;
  disableClosingConfirmation?: () => void;
  openInvoice?: (url: string, cb?: (status: string) => void) => void;
  openTelegramLink?: (url: string) => void;
  HapticFeedback?: {
    impactOccurred: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
    notificationOccurred: (type: "error" | "success" | "warning") => void;
    selectionChanged: () => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

export function getWebApp(): TelegramWebApp | null {
  return window.Telegram?.WebApp ?? null;
}

function syncTelegramSafeAreas(tg: TelegramWebApp): void {
  const root = document.documentElement.style;
  if (tg.safeAreaInset) {
    root.setProperty("--tg-safe-area-inset-top", `${tg.safeAreaInset.top}px`);
    root.setProperty("--tg-safe-area-inset-bottom", `${tg.safeAreaInset.bottom}px`);
  }
  if (tg.contentSafeAreaInset) {
    root.setProperty("--tg-content-safe-area-inset-top", `${tg.contentSafeAreaInset.top}px`);
    root.setProperty("--tg-content-safe-area-inset-bottom", `${tg.contentSafeAreaInset.bottom}px`);
  }
  root.setProperty("--tg-min-safe-top", tg.isFullscreen ? "56px" : "46px");
}

export function initTma(): void {
  const tg = getWebApp();
  if (!tg) return;
  tg.ready();
  tg.expand();
  syncTelegramSafeAreas(tg);
  try {
    tg.onEvent?.("safeAreaChanged", () => syncTelegramSafeAreas(tg));
    tg.onEvent?.("contentSafeAreaChanged", () => syncTelegramSafeAreas(tg));
    tg.onEvent?.("fullscreenChanged", () => syncTelegramSafeAreas(tg));
    tg.disableVerticalSwipes?.();
    tg.lockOrientation?.("portrait");
    tg.requestFullscreen?.();
    requestAnimationFrame(() => syncTelegramSafeAreas(tg));
    window.setTimeout(() => syncTelegramSafeAreas(tg), 180);
  } catch {
    // Older Telegram clients ignore unsupported Bot API 8.0 calls
  }
}

export function getInitData(): string {
  return getWebApp()?.initData ?? "";
}

export function getStartParam(): string | undefined {
  return getWebApp()?.initDataUnsafe?.start_param;
}

export function getTelegramLanguageCode(): string | undefined {
  return getWebApp()?.initDataUnsafe?.user?.language_code;
}

export function hapticSelect(): void {
  getWebApp()?.HapticFeedback?.selectionChanged();
}

export function hapticImpact(style: "light" | "medium" | "heavy" = "medium"): void {
  getWebApp()?.HapticFeedback?.impactOccurred(style);
}

export function hapticNotify(type: "success" | "error" | "warning"): void {
  getWebApp()?.HapticFeedback?.notificationOccurred(type);
}

export function setClosingConfirmation(enabled: boolean): void {
  const tg = getWebApp();
  if (!tg) return;
  if (enabled) tg.enableClosingConfirmation?.();
  else tg.disableClosingConfirmation?.();
}

export function openTelegramInvoice(url: string, onDone?: (status: string) => void): void {
  const tg = getWebApp();
  if (tg?.openInvoice) {
    tg.openInvoice(url, onDone);
  } else {
    window.open(url, "_blank");
  }
}

export function shareLink(url: string, text: string): void {
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  const tg = getWebApp();
  if (tg?.openTelegramLink) tg.openTelegramLink(shareUrl);
  else window.open(shareUrl, "_blank");
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for restricted Telegram WebView contexts
  }
  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.opacity = "0";
    el.style.left = "-9999px";
    document.body.appendChild(el);
    el.select();
    el.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}
