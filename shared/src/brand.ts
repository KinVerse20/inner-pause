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
/**
 * The trial: two free Pauses, each counted once it has played this long.
 * From 16 Dec 2026 they were one Sleep and one Calm; since 23 Dec they're
 * any two Pauses. The two slots keep their first names ("sleep" is the
 * first, "calm" the second), so accounts that used one keep it used.
 */
export const FREE_PAUSE_KINDS = ["sleep", "calm"] as const;
export type FreePauseKind = (typeof FREE_PAUSE_KINDS)[number];
export const FREE_PAUSES = FREE_PAUSE_KINDS.length;
export const FREE_PAUSE_COUNT_SECONDS = 10;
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
  /** "pause": the free Sleep and Calm Pauses; null until that one starts. */
  free?: Partial<Record<FreePauseKind, FreeKindState | null>>;
}

export interface FreeKindState {
  /** The Pause (its record id in the app) that is this kind's free one. */
  pauseId: string;
  startedAt: string;
  /** When it passed FREE_PAUSE_COUNT_SECONDS: from then on it's used (it may still be finished). */
  countedAt: string | null;
}

/**
 * Whether a free Pause of this kind may play: not counted yet, or this very
 * Pause, counted, within FREE_PAUSE_RETRY_HOURS of starting (to finish it).
 */
export function freeKindPlayable(trial: TrialState, kind: FreePauseKind, pauseId: string | null = null, now = Date.now()) {
  if (trial.kind !== "pause" || trial.blocked || (trial.completedAt && !trial.free)) return false;
  const state = trial.free?.[kind];
  if (!state?.countedAt) return true;
  return state.pauseId === pauseId && Date.parse(state.startedAt) + FREE_PAUSE_RETRY_HOURS * 60 * 60 * 1000 > now;
}

/**
 * Which free slot a Pause would use: the one it already holds, else an
 * unused one, else one started but not counted yet (it's swapped for this
 * Pause). Null when both are counted, or the trial isn't the free-Pause kind.
 */
export function freeSlotFor(trial: TrialState, pauseId: string | null = null): FreePauseKind | null {
  if (trial.kind !== "pause" || trial.blocked || (trial.completedAt && !trial.free)) return null;
  const free = trial.free ?? {};
  if (pauseId) {
    const held = FREE_PAUSE_KINDS.find((kind) => free[kind]?.pauseId === pauseId);
    if (held) return held;
  }
  return FREE_PAUSE_KINDS.find((kind) => !free[kind]) ?? FREE_PAUSE_KINDS.find((kind) => !free[kind]?.countedAt) ?? null;
}

/** Signed out, only a 5-minute Calm Pause plays (once on a device), to hear it before signing up. */
export const GUEST_PAUSE_SECONDS = 300;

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
  if (trial.blocked) return false;
  // Before 16 Dec: one free Pause, listened to the end.
  if (!trial.free) return !trial.completedAt;
  return FREE_PAUSE_KINDS.some((kind) => !trial.free?.[kind]?.countedAt);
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
  free: { sleep: null, calm: null },
};
