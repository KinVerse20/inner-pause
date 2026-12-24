"use client";

import { FREE_PAUSE_RETRY_HOURS } from "@inner-pause/shared";

// Signed out, one 5-minute Calm Pause plays (founder, 23 Dec 2026), so a
// visitor hears the app before signing up. It's kept on this device only:
// once it has played 10 seconds it's used (the same rule as the free
// Pauses), and it can still be finished within FREE_PAUSE_RETRY_HOURS.
// Nothing here goes to the server.

const KEY = "inner-pause:guest-pause";

interface GuestPause {
  pauseId: string;
  countedAt: number;
}

const listeners = new Set<() => void>();

function read(): GuestPause | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as GuestPause | null;
    return value && typeof value.pauseId === "string" && typeof value.countedAt === "number" ? value : null;
  } catch {
    return null;
  }
}

/** Whether the guest Calm Pause may play: not heard yet, or this very one being finished. */
export function guestPauseOpen(pauseId: string | null = null, now = Date.now()) {
  if (typeof window === "undefined") return true;
  const used = read();
  if (!used) return true;
  return Boolean(pauseId) && used.pauseId === pauseId && used.countedAt + FREE_PAUSE_RETRY_HOURS * 60 * 60 * 1000 > now;
}

/** It has played 10 seconds: used on this device from now on (it may still be finished). */
export function countGuestPause(pauseId: string) {
  if (read()) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ pauseId, countedAt: Date.now() }));
  } catch {}
  listeners.forEach((listener) => listener());
}

export function guestPauseUsed() {
  return typeof window !== "undefined" && Boolean(read());
}

export function subscribeGuestPause(callback: () => void) {
  listeners.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) callback();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}
