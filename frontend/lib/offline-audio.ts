"use client";

import { getVisibleCards } from "@/lib/content-store";
import { aboutSize, isSpareFile, mixUrl, offlineMixNames, type OfflineStrength } from "@/lib/offline-files";
import { getPreferences, updatePreferences } from "@/lib/preferences-store";
import { playableRenderUrl } from "@/lib/render-format";
import MIX_SIZES from "@/lib/sound-mix-sizes.json";
import { voiceClipUrls } from "@/lib/voice-guidance";

// You → Preferences → "Use Pauses offline": saves every library sound at
// your strength (lib/offline-files.ts), the guide's voice, any sound of a
// card's own and the main screens, into the service worker's caches
// (public/sw.js), which serves them when there's no connection. Files stay
// inside the app. It's big, so it only ever starts from a tap
// (components/offline-sounds.tsx); the download carries on while you move
// around the app, and what's already saved is never fetched twice.

// Must match public/sw.js's AUDIO_CACHE and PAGE_CACHE.
const AUDIO_CACHE = "innerpause-v3-audio";
const PAGE_CACHE = "innerpause-v3-pages";
const AT_ONCE = 3;
/** Roughly, for the files whose size isn't listed. */
const VOICE_CLIP_BYTES = 27_000;
const CARD_SOUND_BYTES = 3_000_000;

// The screens a Pause can need offline, besides each card's own screen.
const OFFLINE_PAGES = ["/", "/pause/player", "/practice", "/journey", "/tell", "/moments", "/profile", "/profile/preferences"];

export const offlineSupported = () => typeof window !== "undefined" && "caches" in window;

interface OfflineFile {
  url: string;
  bytes: number;
}

function filesFor(strength: OfflineStrength): OfflineFile[] {
  const sizes = MIX_SIZES as Record<string, number>;
  const preferences = getPreferences();
  const files = offlineMixNames(sizes, strength).map((name) => ({ url: mixUrl(name), bytes: sizes[name] }));
  for (const url of voiceClipUrls(preferences.voiceGender ?? "female")) files.push({ url, bytes: VOICE_CLIP_BYTES });
  // A card's own sound (Admin), the file it would play right now.
  const own = new Set<string>();
  for (const card of getVisibleCards()) {
    for (const sound of card.sounds) {
      const rendering = preferences.soundToneLayerEnabled ? sound.tunedUrl : sound.plainUrl;
      own.add(rendering ? playableRenderUrl(rendering) : sound.url);
    }
  }
  for (const url of own) files.push({ url, bytes: CARD_SOUND_BYTES });
  return files;
}

// Keyed by path, the way the service worker looks files up.
const pathOf = (url: string) => new URL(url, window.location.href).pathname;

async function missingFiles(strength: OfflineStrength) {
  const cache = await caches.open(AUDIO_CACHE);
  const stored = new Set((await cache.keys()).map((request) => new URL(request.url).pathname));
  return filesFor(strength).filter((file) => !stored.has(pathOf(file.url)));
}

/** What's left to download for a strength, in words ("About 110 MB"), or null when it's all here. */
export async function offlineDownloadSize(strength: OfflineStrength): Promise<string | null> {
  if (!offlineSupported()) return null;
  const missing = await missingFiles(strength);
  return missing.length ? aboutSize(missing.reduce((sum, file) => sum + file.bytes, 0)) : null;
}

// Saves the main screens (moving around inside the app doesn't load pages
// in a way the service worker keeps), plus the scripts and styles they
// load — fetched through the service worker, which keeps every /_next/ file.
async function savePages(signal: AbortSignal) {
  const cache = await caches.open(PAGE_CACHE);
  const paths = [...OFFLINE_PAGES, ...getVisibleCards().map((card) => `/pause/${card.id}`)];
  const assets = new Set<string>();
  for (const path of paths) {
    const response = await fetch(path, { signal });
    if (!response.ok) continue;
    await cache.put(path, response.clone());
    const html = await response.text();
    for (const match of html.matchAll(/["'](\/_next\/static\/[^"']+\.(?:js|css))["']/g)) assets.add(match[1]);
  }
  await Promise.all([...assets].map((url) => fetch(url, { signal }).catch(() => undefined)));
}

async function saveSounds(strength: OfflineStrength, signal: AbortSignal, onProgress: (share: number) => void) {
  const cache = await caches.open(AUDIO_CACHE);
  const waiting = await missingFiles(strength);
  const total = waiting.reduce((sum, file) => sum + file.bytes, 0);
  let done = 0;
  const worker = async () => {
    for (let file = waiting.shift(); file; file = waiting.shift()) {
      // no-store: this copy is the one that's kept, no need for a second in the browser's own cache.
      const response = await fetch(file.url, { signal, cache: "no-store" });
      // A card's own sound that's gone isn't worth stopping for.
      if (!response.ok && file.url.startsWith("/audio/mixes-v2/")) throw new Error(`${response.status}`);
      if (response.ok) await cache.put(pathOf(file.url), response);
      signal.throwIfAborted();
      done += file.bytes;
      onProgress(total ? done / total : 1);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

async function removeSpareSounds(strength: OfflineStrength) {
  const cache = await caches.open(AUDIO_CACHE);
  for (const request of await cache.keys()) {
    if (isSpareFile(new URL(request.url).pathname, strength)) await cache.delete(request);
  }
}

// ---- The download, shared by every screen ----

export interface OfflineDownload {
  status: "idle" | "downloading" | "failed";
  strength: OfflineStrength | null;
  /** 0 to 1. */
  share: number;
  message: string;
}

const IDLE: OfflineDownload = { status: "idle", strength: null, share: 0, message: "" };
let download = IDLE;
let running: AbortController | null = null;
const listeners = new Set<() => void>();

const publish = (next: OfflineDownload) => {
  download = next;
  listeners.forEach((listener) => listener());
};

export const getOfflineDownload = () => download;
export const getServerOfflineDownload = () => IDLE;
export function subscribeOfflineDownload(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function reasonFor(error: unknown) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "You are offline. Connect to the internet and try again.";
  if (error instanceof DOMException && error.name === "QuotaExceededError") return "Your phone does not have enough free space. Make some space and try again.";
  return "The download stopped. Try again. It will continue from where it stopped.";
}

/** Saves everything for a strength, then removes the strength kept before. Resolves true once it's all here. */
export async function downloadForOffline(strength: OfflineStrength): Promise<boolean> {
  if (!offlineSupported()) {
    publish({ ...IDLE, status: "failed", message: "This browser cannot save sounds for offline use." });
    return false;
  }
  running?.abort();
  const mine = new AbortController();
  running = mine;
  updatePreferences({ offlineEnabled: true });
  publish({ status: "downloading", strength, share: 0, message: "" });
  try {
    // Asks the browser not to clear these files when space runs low.
    await navigator.storage?.persist?.().catch(() => false);
    await savePages(mine.signal);
    await saveSounds(strength, mine.signal, (share) => {
      if (running === mine) publish({ status: "downloading", strength, share, message: "" });
    });
    mine.signal.throwIfAborted();
    updatePreferences({ offlineTone: strength, offlineToneDeclined: undefined });
    await removeSpareSounds(strength);
    publish(IDLE);
    return true;
  } catch (error) {
    if (mine.signal.aborted) return false;
    publish({ status: "failed", strength, share: download.share, message: reasonFor(error) });
    return false;
  } finally {
    if (running === mine) running = null;
  }
}

/** Once everything has been saved: quietly adds what's new since (a new sound, a new version's screens). */
export async function topUpOffline() {
  const { offlineEnabled, offlineTone } = getPreferences();
  if (!offlineSupported() || !offlineEnabled || !offlineTone || running) return;
  const mine = new AbortController();
  running = mine;
  try {
    await savePages(mine.signal);
    await saveSounds(offlineTone, mine.signal, () => {});
  } catch {
    // Offline, or interrupted: the next visit carries on.
  } finally {
    if (running === mine) running = null;
  }
}

/** Frees the space: stops any download, and removes every stored sound (played ones included) and saved screen. */
export async function clearOfflineSounds() {
  running?.abort();
  running = null;
  updatePreferences({ offlineEnabled: false, offlineTone: undefined, offlineToneDeclined: undefined });
  publish(IDLE);
  if (!offlineSupported()) return;
  await caches.delete(AUDIO_CACHE);
  await caches.delete(PAGE_CACHE);
}
