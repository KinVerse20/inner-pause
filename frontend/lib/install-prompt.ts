"use client";

// Installing Inner Pause as an app (docs/COMMERCIAL_PLAN.md C5). Android
// Chrome (and desktop Chrome/Edge) offer a real install prompt through the
// beforeinstallprompt event, which can fire before the page is ready for
// it, so it's caught here as soon as this module loads. iPhone Safari has no
// prompt: people add it from the Share menu.

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    notify();
  });
}

export const canPromptInstall = () => deferred !== null;
export const justInstalled = () => installed;

export function subscribeInstall(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Shows the browser's install prompt. Resolves true if they installed. */
export async function promptInstall() {
  const event = deferred;
  if (!event) return false;
  deferred = null;
  await event.prompt();
  const choice = await event.userChoice;
  if (choice.outcome === "accepted") installed = true;
  notify();
  return choice.outcome === "accepted";
}

/** Already running as the installed app (opened from the home screen). */
export function isStandalone() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export type InstallPlatform = "ios" | "android" | "desktop";

export function installPlatform(): InstallPlatform {
  if (typeof window === "undefined") return "desktop";
  const agent = window.navigator.userAgent;
  // iPadOS reports itself as a Mac; a touch screen gives it away.
  if (/iphone|ipad|ipod/i.test(agent) || (/macintosh/i.test(agent) && window.navigator.maxTouchPoints > 1)) return "ios";
  if (/android/i.test(agent)) return "android";
  return "desktop";
}

/** Opened inside an app's own browser (an Instagram or Facebook ad), where installing isn't possible. */
export function inAppBrowser(): "instagram" | "facebook" | null {
  if (typeof window === "undefined") return null;
  const agent = window.navigator.userAgent;
  if (/instagram/i.test(agent)) return "instagram";
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(agent)) return "facebook";
  return null;
}

/** On iPhone: which browser. Safari, and since iOS 16.4 Chrome, Edge and Firefox, can add to the Home Screen. */
export function iosBrowser(): "safari" | "chrome" | "edge" | "firefox" | "other" {
  const agent = typeof window === "undefined" ? "" : window.navigator.userAgent;
  if (/CriOS/i.test(agent)) return "chrome";
  if (/EdgiOS/i.test(agent)) return "edge";
  if (/FxiOS/i.test(agent)) return "firefox";
  if (/Safari/i.test(agent) && !/GSA|OPiOS|YaBrowser/i.test(agent)) return "safari";
  return "other";
}

/** The iOS version (16.4 as 16.4), or null when it isn't iOS or can't be read. */
export function iosVersion(): number | null {
  const match = typeof window === "undefined" ? null : window.navigator.userAgent.match(/OS (\d+)[_.](\d+)/);
  return match ? Number(`${match[1]}.${match[2]}`) : null;
}

/**
 * How Inner Pause can be installed here:
 * - "installed": already open as the app
 * - "prompt": the browser's own Install button (Android, desktop Chrome/Edge)
 * - "ios-safari": Share, then Add to Home Screen
 * - "ios-other": Chrome/Edge/Firefox on iOS 16.4+: the Share button in the address bar, then Add to Home Screen
 * - "ios-open-safari": an iPhone browser that can't add it: open in Safari first
 * - "in-app": Instagram/Facebook's browser: open in Chrome or Safari first
 * - "android-menu": Android without the prompt (yet): the browser menu
 * - "desktop": a computer without the prompt: open on the phone
 */
export type InstallMethod = "installed" | "prompt" | "ios-safari" | "ios-other" | "ios-open-safari" | "in-app" | "android-menu" | "desktop";

export function installMethod(): InstallMethod {
  if (isStandalone()) return "installed";
  if (inAppBrowser()) return "in-app";
  if (canPromptInstall()) return "prompt";
  const platform = installPlatform();
  if (platform === "ios") {
    const browser = iosBrowser();
    if (browser === "safari") return "ios-safari";
    const version = iosVersion();
    return browser !== "other" && (version === null || version >= 16.4) ? "ios-other" : "ios-open-safari";
  }
  return platform === "android" ? "android-menu" : "desktop";
}

/**
 * Android only: a link that opens this page in Chrome from inside Instagram
 * (an intent URL). iPhone has no such link: people use the ••• menu.
 */
export function openInChromeUrl(url: string) {
  const parsed = new URL(url);
  return `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
}

const DISMISS_KEY = "inner-pause:install-dismissed-at";
const DISMISS_DAYS = 7;

/** "Not now" on an install card: it stays away for a week. */
export function dismissInstall() {
  try {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    // Storage blocked: it shows again next time.
  }
}

export function installDismissed(now = Date.now()) {
  try {
    const at = Number(window.localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(at) && at > 0 && now - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

const SOURCE_KEY = "inner-pause:install-source";

/** Keeps the ad's utm_* tags from the first visit, so sign up can record where people came from. */
export function rememberSource(search: string) {
  try {
    const params = new URLSearchParams(search);
    // The ad's tags, and Meta's click id (fbclid) so a sign up can be matched to the ad.
    const tags = Object.fromEntries([...params].filter(([key]) => key.startsWith("utm_") || key === "fbclid").map(([key, value]) => [key, value.slice(0, 500)]));
    if (Object.keys(tags).length && !window.localStorage.getItem(SOURCE_KEY)) {
      window.localStorage.setItem(SOURCE_KEY, JSON.stringify({ ...tags, landedAt: new Date().toISOString() }));
    }
  } catch {
    // Storage blocked: nothing to remember.
  }
}

export function readSource(): Record<string, string> | null {
  try {
    const raw = window.localStorage.getItem(SOURCE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : null;
  } catch {
    return null;
  }
}
