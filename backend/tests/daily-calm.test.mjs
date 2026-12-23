import test from "node:test";
import assert from "node:assert/strict";

import { CALM_LINES } from "../src/calm-lines.ts";
import { calmDayDue, calmLineIndex, calmMessage, CALM_REPEAT_DAYS, isCalmTime } from "../src/reminders.ts";

const day = (start, n) => {
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

test("about 120 calm lines, none repeated, no button words", () => {
  assert.ok(CALM_LINES.length >= 110, `${CALM_LINES.length} lines`);
  assert.equal(new Set(CALM_LINES).size, CALM_LINES.length);
  for (const line of CALM_LINES) {
    assert.ok(line.length <= 90, line);
    assert.doesNotMatch(line, /miss you|come back|cure|heal|anxiety|depress/i, line);
  }
});

test("a device gets no line twice within 60 days", () => {
  const sent = [];
  for (let n = 0; n < CALM_REPEAT_DAYS; n += 1) {
    const on = day("2027-01-01", n);
    const i = calmLineIndex(on, sent);
    assert.ok(!sent.some((item) => item.i === i), `repeat on ${on}`);
    sent.push({ i, on });
    if (sent.length > 60) sent.shift();
  }
  // The same day picks the same line again (a retried send).
  assert.equal(calmLineIndex("2027-03-10", sent), calmLineIndex("2027-03-10", sent));
});

test("3 a week means Mon, Wed and Fri; quiet hours 07:00 to 22:30", () => {
  // 2027-01-04 is a Monday.
  const due = [0, 1, 2, 3, 4, 5, 6].map((n) => calmDayDue("3week", day("2027-01-04", n)));
  assert.deepEqual(due, [true, false, true, false, true, false, false]);
  assert.equal(calmDayDue("daily", "2027-01-05"), true);
  assert.equal(calmDayDue(undefined, "2027-01-05"), true);
  assert.equal(isCalmTime("07:00"), true);
  assert.equal(isCalmTime("22:30"), true);
  assert.equal(isCalmTime("06:59"), false);
  assert.equal(isCalmTime("22:31"), false);
  assert.equal(isCalmTime("nope"), false);
});

test("the message opens Home and carries no action", () => {
  const message = calmMessage("2027-01-04", 3);
  assert.deepEqual(message, { title: "Inner Pause", body: CALM_LINES[3], tag: "calm-2027-01-04", url: "/" });
});
