"use client";

// You -> Data & Privacy (docs/PRODUCT_FLOW.md §35): "Your Inner Pause
// belongs to you." Reads/clears the existing local-first stores directly
// by key rather than adding a duplicate persistence system — deletion here
// is real, scoped to the stores this project has actually implemented
// (Journal/Highlights/Patterns/Practice/Pause/entitlements/the new You
// preference stores). The legacy pre-locked-docs onboarding/profile model
// (lib/mvp-storage.ts's "chakra-healing-mvp" key) is intentionally out of
// scope — Entry/Onboarding/Auth cleanup is a separate future pass.
import { FREE_PAUSE_COUNT_SECONDS } from "@inner-pause/shared";
import { listMomentRecords, type MomentRecord } from "@/lib/moment-storage";
import { listPatterns, type PatternRecord } from "@/lib/pattern-storage";
import { listPauseRecords, type PauseRecord } from "@/lib/pause-storage";
import { readProgrammeState, type ProgrammeState } from "@/lib/programme-storage";
import { deleteTellEntry, listTellEntries, type TellEntry } from "@/lib/tell-storage";
import { JOURNAL_BACKUP_KEY, JOURNAL_TOMBSTONES_KEY, JOURNAL_WIPE_PENDING_KEY, wipeJournalBackupWithJourney } from "@/lib/journal-sync";
import { clearAccount } from "@/lib/account-store";
import { logout } from "@/lib/auth-client";

const isBrowser = () => typeof window !== "undefined";

// The retired seven-skill Practice kept its records under these keys. No
// screen writes them any more, but a device that used it still holds them:
// they stay in the summary, the export and the delete, read as stored.
const LEGACY_PRACTICE_KEYS = {
  enrollments: "inner-pause:practice-enrollments",
  sessions: "inner-pause:practice-sessions",
  checkIns: "inner-pause:practice-checkins",
} as const;

function readLegacyPractice(key: string): unknown[] {
  if (!isBrowser()) return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const JOURNEY_DATA_KEYS = [
  "inner-pause:tell-entries",
  "inner-pause:moment-records",
  "inner-pause:pattern-records",
  "inner-pause:pattern-generation-meta",
];

const ALL_LOCAL_DATA_KEYS = [
  ...JOURNEY_DATA_KEYS,
  "inner-pause:pause-records",
  LEGACY_PRACTICE_KEYS.enrollments,
  LEGACY_PRACTICE_KEYS.sessions,
  LEGACY_PRACTICE_KEYS.checkIns,
  // The five Practice paths (lib/programme-storage.ts) and a reminder
  // subscription waiting to reach the server.
  "innerpause-practices-v1",
  "innerpause-pending-push-subscription",
  "inner-pause:dev-has-pass",
  "inner-pause:pass-activated-at",
  "inner-pause:local-account",
  "inner-pause:preferences",
  "inner-pause:notification-preferences",
  "inner-pause:calendar-connection",
  "inner-pause:dev-now-offset-ms",
  "inner-pause:feedback-entries",
  "inner-pause:pattern-analysis-consent",
  JOURNAL_BACKUP_KEY,
  JOURNAL_TOMBSTONES_KEY,
  JOURNAL_WIPE_PENDING_KEY,
];

// ---------- AI / pattern-analysis consent ----------

const CONSENT_KEY = "inner-pause:pattern-analysis-consent";

export function getPatternAnalysisConsent(): boolean {
  if (!isBrowser()) return true;
  const raw = window.localStorage.getItem(CONSENT_KEY);
  return raw === null ? true : raw === "true";
}

export function setPatternAnalysisConsent(value: boolean) {
  if (!isBrowser()) return;
  window.localStorage.setItem(CONSENT_KEY, value ? "true" : "false");
}

// ---------- What Inner Pause remembers (plain-language summary) ----------

export interface DataSummary {
  journalEntryCount: number;
  momentCount: number;
  patternCount: number;
  practiceSessionCount: number;
  pauseCount: number;
}

export function getDataSummary(): DataSummary {
  return {
    journalEntryCount: listTellEntries().length,
    momentCount: listMomentRecords().length,
    patternCount: listPatterns().length,
    // Days completed on Practice paths, plus any older skill sessions.
    practiceSessionCount:
      readProgrammeState().enrollments.reduce((sum, enrollment) => sum + enrollment.completions.length, 0) +
      readLegacyPractice(LEGACY_PRACTICE_KEYS.sessions).length,
    // Only Pauses that really played: 10 seconds, the same rule as the free
    // Pauses (opening one and leaving isn't a Pause taken).
    pauseCount: listPauseRecords().filter((record) => (record.listenedSeconds ?? (record.completedAt ? FREE_PAUSE_COUNT_SECONDS : 0)) >= FREE_PAUSE_COUNT_SECONDS).length,
  };
}

// ---------- Export ----------

interface ExportBundle {
  exportedAt: string;
  journal: TellEntry[];
  moments: MomentRecord[];
  patterns: PatternRecord[];
  pauses: PauseRecord[];
  /** The retired seven-skill Practice, as stored (empty on newer devices). */
  practice: {
    enrollments: unknown[];
    sessions: unknown[];
    checkIns: unknown[];
  };
  /** The five Practice paths: enrollments, daily check-ins, completions. */
  practicePaths: ProgrammeState;
}

export function buildExportBundle(): ExportBundle {
  return {
    exportedAt: new Date().toISOString(),
    journal: listTellEntries(),
    moments: listMomentRecords(),
    patterns: listPatterns(),
    pauses: listPauseRecords(),
    practice: {
      enrollments: readLegacyPractice(LEGACY_PRACTICE_KEYS.enrollments),
      sessions: readLegacyPractice(LEGACY_PRACTICE_KEYS.sessions),
      checkIns: readLegacyPractice(LEGACY_PRACTICE_KEYS.checkIns),
    },
    practicePaths: readProgrammeState(),
  };
}

export function exportAllDataAsFile() {
  if (!isBrowser()) return;
  const bundle = buildExportBundle();
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `inner-pause-export-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ---------- Deletion ----------

// Delete a single Journal entry — the same operation Journey's own
// Journal detail already exposes; re-exported here so Data & Privacy is a
// complete, honest surface on its own.
export function deleteJournalEntry(id: string) {
  deleteTellEntry(id);
}

export function deleteJourneyData() {
  if (!isBrowser()) return;
  // With the journal backup on, the account copy goes too.
  wipeJournalBackupWithJourney();
  for (const key of JOURNEY_DATA_KEYS) window.localStorage.removeItem(key);
}

// Whose personal data this browser holds (journal, Moments, Pauses, Practice).
// It all lives on the device, so without this a second person signing in on
// the same phone, or a brand-new account made on it, would see what the last
// person wrote (founder's feedback, 15 Dec 2026: a new account showed a
// journal entry from 2 November). Theme and sound preferences stay.
export const DATA_OWNER_KEY = "inner-pause:data-owner";

const KEPT_ON_ACCOUNT_CHANGE = new Set(["inner-pause:preferences", "inner-pause:local-account"]);

/** Removes every account's personal data from this browser, keeping its preferences. */
function clearPersonalData() {
  for (const key of ALL_LOCAL_DATA_KEYS) {
    if (!KEPT_ON_ACCOUNT_CHANGE.has(key)) window.localStorage.removeItem(key);
  }
}

function guestPauseRecords(): unknown[] {
  try {
    const records = JSON.parse(window.localStorage.getItem("inner-pause:pause-records") ?? "[]") as Array<{ guestStart?: boolean }>;
    return Array.isArray(records) ? records.filter((record) => record?.guestStart === true) : [];
  } catch {
    return [];
  }
}

/**
 * Makes this browser's personal data belong to `userId`. Data written by a
 * different account is cleared first. With no owner recorded yet (data from
 * before owners were kept), a sign in keeps it as theirs, but a new account
 * never inherits it. Returns whether anything was cleared.
 */
export function claimLocalDataFor(userId: string, options: { newAccount?: boolean } = {}) {
  if (!isBrowser() || !userId) return false;
  const owner = window.localStorage.getItem(DATA_OWNER_KEY);
  const foreign = owner ? owner !== userId : options.newAccount === true;
  // The guest Pause is kept on a new account (1 Jan 2027: "Save your Pause"):
  // only its own Pause record, from a device with no account yet. Notes, the
  // journal and everything else still go.
  const guestPauses = foreign && !owner ? guestPauseRecords() : [];
  if (foreign) clearPersonalData();
  if (guestPauses.length) window.localStorage.setItem("inner-pause:pause-records", JSON.stringify(guestPauses));
  if (owner !== userId) window.localStorage.setItem(DATA_OWNER_KEY, userId);
  return foreign;
}

export async function deleteAllLocalData() {
  if (!isBrowser()) return;
  for (const key of ALL_LOCAL_DATA_KEYS) window.localStorage.removeItem(key);
  window.localStorage.removeItem(DATA_OWNER_KEY);
  clearAccount();
  await logout().catch(() => undefined);
}
