"use client";

import { FRESH_TRIAL, trialIsOpen, type PassState as ServerPassState, type TrialState } from "@inner-pause/shared";

// The Inner Pause Pass (docs/COMMERCIAL_PLAN.md): one year of every Pause,
// paid a year at a time; no free version, only a trial: one free Pause for
// accounts made since 14 Dec, TRIAL_DAYS days from the first Pause for older ones. The Pass and the trial are held on the user's account on the
// server (backend/src/pass-store.ts); this keeps the server's answer for the
// signed-in account (setServerPass), refreshed on every app load.
//
// In development only, a local toggle (the DEV panels) can also activate a
// Pass, so free/active/expired gating is testable without paying.
const PASS_KEY = "inner-pause:dev-has-pass";
const PASS_ACTIVATED_AT_KEY = "inner-pause:pass-activated-at";
const SERVER_PASS_KEY = "inner-pause:pass";
const EVENT_NAME = "inner-pause:entitlements-change";
const devPassAllowed = process.env.NODE_ENV !== "production";


export type PassState = "free" | "active" | "expired";

const isBrowser = () => typeof window !== "undefined";

function readActivatedAt(): number | null {
  if (!isBrowser()) return null;
  const raw = window.localStorage.getItem(PASS_ACTIVATED_AT_KEY);
  if (!raw) return null;
  const ms = Number(raw);
  return Number.isFinite(ms) ? ms : null;
}

// When the account's Pass ends, as the server last reported it: never
// (Infinity) for an earlier lifetime Pass, else its end date.
function readServerExpiry(): number | null {
  const stored = readStoredPass();
  if (stored?.lifetime) return Number.POSITIVE_INFINITY;
  const ms = stored?.expiresAt ? Date.parse(stored.expiresAt) : NaN;
  return Number.isFinite(ms) ? ms : null;
}

// The later of the account's Pass and (development only) the dev toggle,
// which grants a lifetime Pass like the real one.
function latestExpiry(): number | null {
  const devActivatedAt = devPassAllowed ? readActivatedAt() : null;
  const candidates = [readServerExpiry(), devActivatedAt === null ? null : Number.POSITIVE_INFINITY].filter(
    (value): value is number => value !== null,
  );
  return candidates.length ? Math.max(...candidates) : null;
}

export function getPassState(): PassState {
  const expiry = latestExpiry();
  if (expiry === null) return "free";
  return Date.now() < expiry ? "active" : "expired";
}

/** When the Pass ends; null for an earlier lifetime Pass or none. */
export function getPassExpiresAt(): string | null {
  const expiry = latestExpiry();
  return expiry === null || !Number.isFinite(expiry) ? null : new Date(expiry).toISOString();
}

export function hasLifetimePass(): boolean {
  return latestExpiry() === Number.POSITIVE_INFINITY;
}

/** Records the server's Pass for the signed-in account (null when signed out). */
export function setServerPass(pass: ServerPassState | null | undefined) {
  if (!isBrowser()) return;
  if (pass) {
    const stored: StoredPass = { lifetime: Boolean(pass.lifetime), expiresAt: pass.expiresAt, trial: pass.trial };
    window.localStorage.setItem(SERVER_PASS_KEY, JSON.stringify(stored));
  } else window.localStorage.removeItem(SERVER_PASS_KEY);
  window.dispatchEvent(new Event(EVENT_NAME));
}

interface StoredPass {
  lifetime?: boolean;
  expiresAt?: string | null;
  trial?: TrialState;
}

function readStoredPass(): StoredPass | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(SERVER_PASS_KEY);
    return raw ? (JSON.parse(raw) as StoredPass) : null;
  } catch {
    return null;
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The trial as the server last reported it; a fresh one (one free Pause) when it hasn't yet. */
export function getTrial(): TrialState {
  const trial = readStoredPass()?.trial;
  // Stored by an app version before the free Pause: no kind means "days".
  if (trial && typeof trial.days === "number" && !trial.kind) return { ...FRESH_TRIAL, ...trial, kind: "days" };
  return trial && trial.kind ? trial : FRESH_TRIAL;
}

/** The first Pause has started the trial. */
export function trialStarted(): boolean {
  return Boolean(getTrial().startedAt);
}

/** The trial can still be used (shared trialIsOpen). */
export function trialOpen(now = Date.now()): boolean {
  return trialIsOpen(getTrial(), now);
}

/** Whole days left, counting today (3, 2, 1), once started; 0 when over; null before it starts. */
export function trialDaysLeft(now = Date.now()): number | null {
  const { endsAt } = getTrial();
  if (!endsAt) return null;
  const left = Date.parse(endsAt) - now;
  return left <= 0 ? 0 : Math.ceil(left / DAY_MS);
}

// Never gates on anything but the computed state above — history/Journal/
// Highlights themselves are never touched by expiry (§36's "never delete
// or hide earned history").
export function hasActivePass(): boolean {
  return getPassState() === "active";
}

function write(activatedAtMs: number | null, flagValue: boolean) {
  if (!isBrowser()) return;
  if (activatedAtMs === null) window.localStorage.removeItem(PASS_ACTIVATED_AT_KEY);
  else window.localStorage.setItem(PASS_ACTIVATED_AT_KEY, String(activatedAtMs));
  window.localStorage.setItem(PASS_KEY, flagValue ? "true" : "false");
  window.dispatchEvent(new Event(EVENT_NAME));
}

// Dev-only: activates a (lifetime) Pass.
export function activateDevPass() {
  write(Date.now(), true);
}

export function clearPass() {
  write(null, false);
}

// Back-compat wrapper for existing callers (components/journey-screen.tsx):
// true activates a fresh Pass, false clears it.
export function setDevHasPass(value: boolean) {
  if (value) activateDevPass();
  else clearPass();
}

export function subscribeEntitlements(callback: () => void) {
  if (!isBrowser()) return () => {};
  window.addEventListener(EVENT_NAME, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(EVENT_NAME, callback);
    window.removeEventListener("storage", callback);
  };
}
