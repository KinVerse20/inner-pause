"use client";

import { useSyncExternalStore } from "react";
import { FREE_PAUSE_KINDS, freeKindPlayable, freeSlotFor, type FreePauseKind, type PassState } from "@inner-pause/shared";

import { getAccount, subscribeAccount } from "@/lib/account-store";
import { guestPauseOpen, subscribeGuestPause } from "@/lib/guest-pause";
import { variantByCode } from "@/lib/landing-variants";
import { apiFetch } from "@/lib/api";
import { getTrial, hasActivePass, setServerPass, subscribeEntitlements, trialOpen, trialStarted } from "@/lib/entitlements";

// The trial (founder, 23 Dec 2026): anyone can look around the whole app.
// Signed out, a 5-minute Calm Pause plays once (lib/guest-pause.ts), to hear
// it before signing up. A new account gets any two Pauses free, each used
// once it has played 10 seconds; then everything needs the Pass. Older
// accounts keep their 3 free days from their first Pause. The server is the
// one that decides (backend/src/pass-store.ts); this keeps the app showing
// the right screen.

export type PauseAccess = "ok" | "sign-in" | "pass";

/** What a Pause needs to know to say whether it's a free one. */
export interface PauseKindSource {
  id?: string;
  pauseType: string;
  outcomeId?: string;
  landingVariant?: string;
}

/** The free slot a Pause would use (any two Pauses, shared/src/brand.ts freeSlotFor), else null. */
export function freeKindOf(pause: PauseKindSource | null | undefined): FreePauseKind | null {
  if (!pause) return null;
  return freeSlotFor(getTrial(), pause.id ?? null);
}

/** Signed out, the Pause that plays without an account: the Home Calm Pause. */
export function isGuestPause(pause: PauseKindSource | null | undefined) {
  if (!pause || pause.pauseType !== "right-now") return false;
  // Or the Pause an ad's version of the landing page plays (lib/landing-variants.ts).
  const variant = variantByCode(pause.landingVariant);
  return pause.outcomeId === "calm" || Boolean(variant && pause.outcomeId === variant.cardId);
}

/**
 * Whether a Pause may start: with the Pass; for a new account, a Sleep or
 * Calm Pause not used yet (or the one in progress); for an older account,
 * within the free days. One already playing is never cut off (the player
 * doesn't ask again for the Pause the session holds).
 */
export function pauseAccess(pause?: PauseKindSource | null): PauseAccess {
  if (hasActivePass()) return "ok";
  if (!getAccount()) return pause && isGuestPause(pause) && guestPauseOpen(pause.id ?? null) ? "ok" : "sign-in";
  const trial = getTrial();
  if (trial.kind === "days" || pause === undefined) return trialOpen() ? "ok" : "pass";
  const kind = freeKindOf(pause);
  return kind && freeKindPlayable(trial, kind, pause?.id ?? null) ? "ok" : "pass";
}

/**
 * Everything else the app does (writing in the journal, telling it what's
 * on your mind, the Return to Me check in): an account, then open while the
 * trial is, closed once it's used. Reading what you already saved is never
 * closed (§36).
 */
export function appAccess(): PauseAccess {
  return pauseAccess();
}

function subscribeAccess(callback: () => void) {
  const offPass = subscribeEntitlements(callback);
  const offAccount = subscribeAccount(callback);
  const offGuest = subscribeGuestPause(callback);
  return () => {
    offPass();
    offAccount();
    offGuest();
  };
}

/**
 * appAccess() as React state: null on the server and the first paint (it
 * lives in this browser), then the answer, kept current as the account
 * and the Pass sync from the server.
 */
export function useAppAccess(): PauseAccess | null {
  return useSyncExternalStore(subscribeAccess, appAccess, () => null);
}

/** 30 minutes, an hour or "until I stop" come with the Pass (an invite gives it) or the older free days; a free Pause is 10 minutes. */
export function canPlayLonger() {
  return hasActivePass() || (Boolean(getAccount()) && getTrial().kind === "days" && trialOpen());
}

/** An older account's first Pause: it starts the 3 free days, after a confirm. */
export function trialNotStarted() {
  return !hasActivePass() && Boolean(getAccount()) && getTrial().kind === "days" && !trialStarted();
}

/** A newer account without the Pass: every Pause asks the server first (the 2 free Pauses). */
export function needsFreePauseCheck() {
  return !hasActivePass() && Boolean(getAccount()) && getTrial().kind === "pause";
}

/** This Pause is one of the account's two free ones (to say so in the player, and to count it at 10 seconds). */
export function isFreePause(pause: PauseKindSource | null | undefined) {
  if (!pause?.id || hasActivePass()) return false;
  const trial = getTrial();
  const kind = freeKindOf(pause);
  return trial.kind === "pause" && Boolean(kind) && trial.free?.[kind!]?.pauseId === pause.id;
}

/** This free Pause has already been counted (played 10 seconds). */
export function freePauseCounted(pause: PauseKindSource | null | undefined) {
  const kind = freeKindOf(pause);
  return Boolean(kind && getTrial().free?.[kind]?.countedAt) || pendingCount() === pause?.id;
}

/** Both free Pauses are used: the player goes on to "first Pause done" (install, then the Pass). */
export function freeTrialUsedUp() {
  const trial = getTrial();
  return trial.kind === "pause" && !hasActivePass() && !trialOpen();
}

/**
 * How a Pause shows before it's opened, for someone without the Pass:
 * "free" (while a free Pause is left), "locked" (needs the Pass, or signed
 * out, an account), or null (nothing to mark). Signed out, the Calm Pause
 * shows as free until it's been heard.
 */
export type PauseMark = "free" | "locked" | null;

function marksSnapshot() {
  if (hasActivePass()) return "pass";
  const trial = getTrial();
  if (getAccount() && trial.kind === "days") return trialOpen() ? "pass" : "closed";
  if (!getAccount()) return guestPauseOpen() ? "guest" : "closed";
  return FREE_PAUSE_KINDS.some((kind) => freeKindPlayable(trial, kind)) ? "free" : "closed";
}

const markers = new Map<string, (pause: PauseKindSource) => PauseMark>();

function markerFor(snapshot: string): (pause: PauseKindSource) => PauseMark {
  let marker = markers.get(snapshot);
  if (!marker) {
    marker =
      snapshot === "pass"
        ? () => null
        : snapshot === "closed"
          ? () => "locked"
          : snapshot === "free"
            ? () => "free"
            : (pause) => (isGuestPause(pause) ? "free" : "locked");
    markers.set(snapshot, marker);
  }
  return marker;
}

/** How each Pause shows (PauseMark), as React state (no marks on the server's first paint). */
export function usePauseMarks(): (pause: PauseKindSource) => PauseMark {
  return markerFor(useSyncExternalStore(subscribeAccess, marksSnapshot, () => "pass"));
}

export type TrialStart = "ok" | "used-up" | "sign-in" | "offline";
/** Why the free Pause was refused: used, another account had it (device/email), or no swaps left. */
export type TrialRefusal = "used" | "device" | "email" | "attempts" | "verify-email" | "not-free";

const DEVICE_KEY = "inner-pause:device-id";

/**
 * A random id for this browser, kept so one device doesn't give a free Pause
 * to account after account. Nothing about the device is read; clearing the
 * browser's data makes a new one.
 */
export function deviceId(): string {
  try {
    let id = window.localStorage.getItem(DEVICE_KEY);
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      window.localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return "";
  }
}

/**
 * Asks the server before a Pause plays without the Pass. Older accounts: it
 * starts the free days (after the confirm). Newer accounts: it makes this
 * Pause the free one (or allows it again, if it is). "ok" to play it;
 * "used-up" when the trial is used (`reason` says how); "offline" when the
 * server couldn't be reached, so nothing plays.
 */
export async function startTrial(pauseId = "", kind: FreePauseKind | null = null): Promise<{ result: TrialStart; reason?: TrialRefusal }> {
  try {
    const response = await apiFetch("/api/pass/trial", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pauseId, kind, deviceId: deviceId() }),
    });
    if (response.status === 401) return { result: "sign-in" };
    if (!response.ok && response.status !== 402) return { result: "offline" };
    const { pass, reason } = (await response.json()) as { pass: PassState; reason?: TrialRefusal };
    setServerPass(pass);
    return response.ok ? { result: "ok" } : { result: "used-up", reason };
  } catch {
    return { result: "offline" };
  }
}

/**
 * A free Pause has played 10 seconds: the server counts it (that kind is
 * used). Tried again on the next app load if it couldn't be sent.
 */
const COUNT_KEY = "inner-pause:free-pause-count";

function pendingCount(): string | null {
  try {
    return (JSON.parse(window.localStorage.getItem(COUNT_KEY) ?? "null") as { pauseId?: string } | null)?.pauseId ?? null;
  } catch {
    return null;
  }
}

export async function countFreePause(kind: FreePauseKind, pauseId: string) {
  try {
    window.localStorage.setItem(COUNT_KEY, JSON.stringify({ kind, pauseId }));
  } catch {
    // The server is told now anyway.
  }
  try {
    const response = await apiFetch("/api/pass/trial/count", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, pauseId }),
    });
    if (!response.ok) return;
    const { pass } = (await response.json()) as { pass: PassState };
    setServerPass(pass);
    window.localStorage.removeItem(COUNT_KEY);
  } catch {
    // Offline: sent again with the next app load.
  }
}

/** Sends a free Pause counted while offline (called once the account is known). */
export function sendPendingFreePauseDone() {
  try {
    const pending = JSON.parse(window.localStorage.getItem(COUNT_KEY) ?? "null") as { kind?: FreePauseKind; pauseId?: string } | null;
    if (pending?.kind && pending.pauseId && getAccount()) void countFreePause(pending.kind, pending.pauseId);
  } catch {
    // Nothing pending.
  }
}
