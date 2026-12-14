// Who operates Inner Pause and how to reach them, plus the Inner Pause Pass
// offer: shown in the app (Pass screen, legal pages, error messages) and
// used by the server (payment amount), so both always agree.

export const APP_NAME = "Inner Pause";
export const OPERATOR_NAME = "Yogesh Yadav";
export const SUPPORT_EMAIL = "yogeshyadavcsk@gmail.com";
export const OPERATOR_COUNTRY = "India";

/** The date the Terms, Privacy Policy and Refund policy last changed. */
export const LEGAL_UPDATED = "14 December 2026";

/**
 * The Inner Pause Pass (docs/COMMERCIAL_PLAN.md): one year of every Pause,
 * paid once a year, nothing renews by itself. PASS_PRICE_INR is what's
 * charged, inclusive of applicable taxes. While the launch offer runs it is
 * below PASS_LIST_PRICE_INR, which the Pass page shows struck out; ending the
 * offer means setting PASS_PRICE_INR to the list price.
 */
export const PASS_LIST_PRICE_INR = 2000;
export const PASS_PRICE_INR = 1000;
export const PASS_DURATION_DAYS = 365;

/**
 * There's no free version. A new account gets ONE free Pause (founder,
 * 14 Dec), then the Pass. Accounts made before that keep the trial they were
 * promised: TRIAL_DAYS days of everything from their first Pause.
 */
export const TRIAL_DAYS = 3;
export const FREE_PAUSES = 1;
/**
 * The free Pause may be started again (a download failed, the phone died)
 * within this many hours of first starting it, and swapped for a different
 * Pause at most FREE_PAUSE_ATTEMPTS times in all, until it's listened to the
 * end.
 */
export const FREE_PAUSE_RETRY_HOURS = 24;
export const FREE_PAUSE_ATTEMPTS = 3;

export type PassStatus = "none" | "active" | "expired";

/**
 * The free trial. "pause": one free Pause (every account made since 14 Dec).
 * "days": TRIAL_DAYS of everything from the first Pause (older accounts).
 */
export type TrialKind = "pause" | "days";

export interface TrialState {
  kind: TrialKind;
  days: number;
  /** When the first (free) Pause started; null until then. */
  startedAt: string | null;
  /** "days": when the days end (startedAt + days); null until they start. Always null for "pause". */
  endsAt: string | null;
  /** "pause": the Pause that is the free one, once started. */
  pauseId: string | null;
  /** "pause": when the free Pause was listened to the end; then it's used. */
  completedAt: string | null;
  /** "pause": how many more times a different Pause may become the free one. */
  attemptsLeft: number;
  /** "pause": the free Pause can't be used on this account (already used on this device or email). */
  blocked: boolean;
}

/** A signed-in user's Pass, as the server reports it. */
export interface PassState {
  status: PassStatus;
  /** True for an earlier lifetime Pass (never ends; no longer sold). */
  lifetime: boolean;
  /** When the Pass ends or ended; null for lifetime or never bought. */
  expiresAt: string | null;
  trial: TrialState;
}

/**
 * Whether the trial can still be used. "days": not started yet, or within its
 * days. "pause": the free Pause isn't listened to the end yet, and it can
 * still be started (again) or swapped for another. The server decides; the
 * app uses the same rule to show the right screen.
 */
export function trialIsOpen(trial: TrialState, now = Date.now()) {
  if (trial.kind === "days") return !trial.endsAt || Date.parse(trial.endsAt) > now;
  if (trial.blocked || trial.completedAt) return false;
  if (!trial.startedAt) return true;
  return trial.attemptsLeft > 0 || Date.parse(trial.startedAt) + FREE_PAUSE_RETRY_HOURS * 60 * 60 * 1000 > now;
}

/** A trial that hasn't started, for a signed-out visitor or before the server answers. */
export const FRESH_TRIAL: TrialState = {
  kind: "pause",
  days: 0,
  startedAt: null,
  endsAt: null,
  pauseId: null,
  completedAt: null,
  attemptsLeft: FREE_PAUSE_ATTEMPTS,
  blocked: false,
};
