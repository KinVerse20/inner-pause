// The streak (founder, 23 Dec 2026): days with a Pause, counted gently. A
// day counts once you listen for a minute. One missed day keeps it going;
// two missed days in a row start it again. No guilt: a broken streak just
// starts again with the next Pause.
//
// From the Pause records on this phone (lib/listening.ts keeps each day's
// listening). Pure, so it's tested directly (tests/streak.test.mjs).

import type { Listening } from "./listening";

/** A local calendar day, "2026-12-23" (as lib/listening.ts). */
function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** A day counts once this much was listened to, across its Pauses. */
export const STREAK_DAY_SECONDS = 60;

/** The local days ("2026-12-23") with enough listening to count. */
export function streakDays(records: Listening[]): Set<string> {
  const byDay = new Map<string, number>();
  for (const record of records) {
    if (record.listenedByDay) {
      for (const [day, seconds] of Object.entries(record.listenedByDay)) byDay.set(day, (byDay.get(day) ?? 0) + seconds);
    } else if (record.completedAt) {
      // Older records were never timed: a finished one counts its day.
      const day = localDateKey(new Date(record.completedAt));
      byDay.set(day, (byDay.get(day) ?? 0) + STREAK_DAY_SECONDS);
    }
  }
  return new Set([...byDay].filter(([, seconds]) => seconds >= STREAK_DAY_SECONDS - 0.5).map(([day]) => day));
}

const dayBefore = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);

export interface Streak {
  /** Days with a Pause in the run that's still going. 0 when there's none. */
  days: number;
  doneToday: boolean;
  /** Ever had a day that counts. */
  started: boolean;
  /** The last 7 days, oldest first, and whether each counts. */
  week: Array<{ day: string; done: boolean }>;
}

export function streakOf(days: Set<string>, now = new Date()): Streak {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const doneToday = days.has(localDateKey(today));
  // Today not done yet isn't a miss: there's still time.
  let cursor = doneToday ? today : dayBefore(today);
  let count = 0;
  let missedInARow = 0;
  // A run can't be longer than the days on record.
  for (let guard = 0; guard < days.size * 2 + 2; guard++) {
    if (days.has(localDateKey(cursor))) {
      count += 1;
      missedInARow = 0;
    } else {
      missedInARow += 1;
      if (missedInARow >= 2) break;
    }
    cursor = dayBefore(cursor);
  }
  const week: Streak["week"] = [];
  let day = today;
  for (let i = 0; i < 7; i++) {
    week.unshift({ day: localDateKey(day), done: days.has(localDateKey(day)) });
    day = dayBefore(day);
  }
  return { days: count, doneToday, started: days.size > 0, week };
}

/** "1 day", "4 days". */
export const daysLabel = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

/** The line under the streak. */
export function streakNote(streak: Streak) {
  if (!streak.started) return "Your first Pause starts your streak.";
  if (streak.days === 0) return "Start again today. Every Pause counts.";
  if (streak.doneToday) return "Done for today. See you tomorrow.";
  return "A Pause today keeps it going.";
}
