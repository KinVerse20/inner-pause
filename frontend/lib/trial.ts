"use client";

import { useSyncExternalStore } from "react";
import type { PassState } from "@inner-pause/shared";

import { getAccount, subscribeAccount } from "@/lib/account-store";
import { apiFetch } from "@/lib/api";
import { getTrial, hasActivePass, setServerPass, subscribeEntitlements, trialOpen, trialStarted } from "@/lib/entitlements";

// The trial (docs/COMMERCIAL_PLAN.md C2): no free version, so a Pause needs
// an account, and then the Pass or the trial. Accounts made since 14 Dec get
// ONE free Pause; older accounts keep 3 free days from their first Pause.
// The server is the one that decides (backend/src/pass-store.ts); this keeps
// the app showing the right screen.

export type PauseAccess = "ok" | "sign-in" | "pass";

/**
 * Whether a Pause may start: with the Pass, or while the trial is open (the
 * free Pause not yet listened to; the free days not over). One already
 * playing is never cut off (the player doesn't ask again for the Pause the
 * session holds).
 */
export function pauseAccess(): PauseAccess {
  if (hasActivePass()) return "ok";
  if (!getAccount()) return "sign-in";
  return trialOpen() ? "ok" : "pass";
}

/**
 * Everything else the app does (writing in the journal, telling it what's
 * on your mind, the Return to Me check in) sits behind the Pass too: open
 * while the trial is, closed once it's used. Reading what you already saved
 * is never closed (§36).
 */
export function appAccess(): PauseAccess {
  return pauseAccess();
}

function subscribeAccess(callback: () => void) {
  const offPass = subscribeEntitlements(callback);
  const offAccount = subscribeAccount(callback);
  return () => {
    offPass();
    offAccount();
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

/** An older account's first Pause: it starts the 3 free days, after a confirm. */
export function trialNotStarted() {
  return !hasActivePass() && Boolean(getAccount()) && getTrial().kind === "days" && !trialStarted();
}

/** A newer account without the Pass: every Pause asks the server first (the free Pause). */
export function needsFreePauseCheck() {
  return !hasActivePass() && Boolean(getAccount()) && getTrial().kind === "pause";
}

/** This Pause is the account's free one (to say so in the player, and to record it listened). */
export function isFreePause(pauseId: string | null | undefined) {
  if (!pauseId || hasActivePass()) return false;
  const trial = getTrial();
  return trial.kind === "pause" && trial.pauseId === pauseId && !trial.completedAt;
}

export type TrialStart = "ok" | "used-up" | "sign-in" | "offline";
/** Why the free Pause was refused: used, another account had it (device/email), or no swaps left. */
export type TrialRefusal = "used" | "device" | "email" | "attempts" | "verify-email";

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
export async function startTrial(pauseId = ""): Promise<{ result: TrialStart; reason?: TrialRefusal }> {
  try {
    const response = await apiFetch("/api/pass/trial", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pauseId, deviceId: deviceId() }),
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
 * The free Pause reached its check in: the server records it used. Tried
 * again on the next app load if it couldn't be sent (pendingFreePauseDone).
 */
const DONE_KEY = "inner-pause:free-pause-done";

export async function completeFreePause(pauseId: string) {
  try {
    window.localStorage.setItem(DONE_KEY, pauseId);
  } catch {
    // The server is told now anyway.
  }
  try {
    const response = await apiFetch("/api/pass/trial/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pauseId }),
    });
    if (!response.ok) return;
    const { pass } = (await response.json()) as { pass: PassState };
    setServerPass(pass);
    window.localStorage.removeItem(DONE_KEY);
  } catch {
    // Offline: sent again with the next app load.
  }
}

/** The free Pause `pauseId` was listened to the end (just now, or recorded by the server). */
export function freePauseFinished(pauseId: string) {
  try {
    if (window.localStorage.getItem(DONE_KEY) === pauseId) return true;
  } catch {
    // Fall back to what the server said.
  }
  const trial = getTrial();
  return trial.kind === "pause" && trial.pauseId === pauseId && Boolean(trial.completedAt);
}

/** Sends a free Pause listened while offline (called once the account is known). */
export function sendPendingFreePauseDone() {
  try {
    const pending = window.localStorage.getItem(DONE_KEY);
    if (pending && getAccount()) void completeFreePause(pending);
  } catch {
    // Nothing pending.
  }
}
