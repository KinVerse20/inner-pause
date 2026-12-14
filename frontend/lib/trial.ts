"use client";

import { useSyncExternalStore } from "react";
import type { PassState } from "@inner-pause/shared";

import { getAccount, subscribeAccount } from "@/lib/account-store";
import { apiFetch } from "@/lib/api";
import { hasActivePass, setServerPass, subscribeEntitlements, trialOpen, trialStarted } from "@/lib/entitlements";

// The trial (docs/COMMERCIAL_PLAN.md C2): no free version, so a Pause needs
// an account, and then the Pass or the free days. The 3 free days start
// when the listener confirms their first Pause; the server is the one that
// decides (backend/src/pass-store.ts).

export type PauseAccess = "ok" | "sign-in" | "pass";

/**
 * Whether a Pause may start: with the Pass, or while the free days are open
 * (or not yet started). One already playing is never cut off when the days
 * end (the player doesn't ask again for the Pause the session holds).
 */
export function pauseAccess(): PauseAccess {
  if (hasActivePass()) return "ok";
  if (!getAccount()) return "sign-in";
  return trialOpen() ? "ok" : "pass";
}

/**
 * Everything else the app does (writing in the journal, telling it what's
 * on your mind, the Return to Me check in) sits behind the Pass too: open
 * during the free days (and before they start), closed once they're over.
 * Reading what you already saved is never closed (§36).
 */
export function appAccess(): PauseAccess {
  if (hasActivePass()) return "ok";
  if (!getAccount()) return "sign-in";
  return trialOpen() ? "ok" : "pass";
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

/** The first Pause on a new account: it starts the free days, after a confirm. */
export function trialNotStarted() {
  return !hasActivePass() && Boolean(getAccount()) && !trialStarted();
}

export type TrialStart = "ok" | "used-up" | "sign-in" | "offline";

/**
 * Starts the free days, once the listener has confirmed their first Pause.
 * "ok" to play it; "used-up" when the days are already over (started on
 * another device, say); "offline" when the server couldn't be reached, so
 * nothing starts and nothing plays.
 */
export async function startTrial(): Promise<TrialStart> {
  if (!trialNotStarted()) return "ok";
  try {
    const response = await apiFetch("/api/pass/trial", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (response.status === 401) return "sign-in";
    if (!response.ok && response.status !== 402) return "offline";
    const { pass } = (await response.json()) as { pass: PassState };
    setServerPass(pass);
    return response.ok ? "ok" : "used-up";
  } catch {
    return "offline";
  }
}
