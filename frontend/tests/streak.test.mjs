import test from "node:test";
import assert from "node:assert/strict";

import { STREAK_DAY_SECONDS, streakDays, streakNote, streakOf } from "../lib/streak.ts";

const NOW = new Date(2026, 11, 23, 15, 0);
const key = (daysAgo) => { const d = new Date(2026, 11, 23 - daysAgo); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const days = (...ago) => new Set(ago.map(key));

test("a day counts once a minute was listened to, across its Pauses", () => {
  const set = streakDays([
    { durationSeconds: 600, listenedByDay: { [key(0)]: 30 } },
    { durationSeconds: 600, listenedByDay: { [key(0)]: 30, [key(1)]: 20 } },
  ]);
  assert.ok(set.has(key(0)));
  assert.ok(!set.has(key(1)), "20 seconds isn't a day");
  assert.equal(STREAK_DAY_SECONDS, 60);
});

test("older untimed records count the day they were finished", () => {
  const set = streakDays([{ durationSeconds: 600, completedAt: new Date(2026, 11, 20, 9).toISOString() }, { durationSeconds: 600 }]);
  assert.deepEqual([...set], [key(3)]);
});

test("days in a row", () => {
  const s = streakOf(days(0, 1, 2, 3), NOW);
  assert.equal(s.days, 4);
  assert.equal(s.doneToday, true);
  assert.equal(streakNote(s), "Done for today. See you tomorrow.");
});

test("today not done yet isn't a miss", () => {
  const s = streakOf(days(1, 2, 3), NOW);
  assert.equal(s.days, 3);
  assert.equal(s.doneToday, false);
  assert.equal(streakNote(s), "A Pause today keeps it going.");
});

test("one missed day keeps it going", () => {
  assert.equal(streakOf(days(0, 2, 3), NOW).days, 3);
  assert.equal(streakOf(days(2, 3), NOW).days, 2, "yesterday missed, today still open");
  assert.equal(streakOf(days(0, 2, 4, 6), NOW).days, 4, "every other day");
});

test("two missed days in a row start it again", () => {
  assert.equal(streakOf(days(0, 3, 4), NOW).days, 1);
  const broken = streakOf(days(3, 4), NOW);
  assert.equal(broken.days, 0);
  assert.equal(streakNote(broken), "Start again today. Every Pause counts.");
});

test("nothing yet", () => {
  const s = streakOf(new Set(), NOW);
  assert.equal(s.days, 0);
  assert.equal(s.started, false);
  assert.equal(streakNote(s), "Your first Pause starts your streak.");
});

test("the week: last 7 days, oldest first, today last", () => {
  const s = streakOf(days(0, 2, 6, 7), NOW);
  assert.equal(s.week.length, 7);
  assert.equal(s.week.at(-1).day, key(0));
  assert.deepEqual(s.week.map((d) => d.done), [true, false, false, false, true, false, true]);
});
