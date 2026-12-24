import test from "node:test";
import assert from "node:assert/strict";

import { isOpen, isShortPlay, lengthLabel, playForSlot, splitEvenly, stillFits, stopNow, totalSeconds, withPlayFor } from "../lib/play-for.ts";

const stops = (n) => Array.from({ length: n }, (_, i) => ({ chakraId: `c${i}`, hz: 100 + i, feelings: [], seconds: 1 }));
const pause = (n) => ({ durationSeconds: 600, blocks: stops(n) });
const sum = (blocks) => blocks.reduce((total, block) => total + block.seconds, 0);

test("a timed Pause is shared evenly, to the second", () => {
  for (const total of [300, 600, 1800, 3600]) {
    for (const n of [1, 2, 3, 4, 7]) {
      const timed = withPlayFor(pause(n), total);
      assert.equal(sum(timed.blocks), total);
      assert.ok(Math.max(...timed.blocks.map((b) => b.seconds)) - Math.min(...timed.blocks.map((b) => b.seconds)) < n);
    }
  }
  assert.deepEqual(splitEvenly(stops(3), 600).map((b) => b.seconds), [200, 200, 200]);
  assert.deepEqual(withPlayFor(pause(3), 3600).blocks.map((b) => b.seconds), [1200, 1200, 1200]);
});

test("until I stop: 5 minutes each, round and round, with no end", () => {
  const open = withPlayFor(pause(7), "open");
  assert.equal(isOpen(open), true);
  assert.equal(totalSeconds(open), Infinity);
  assert.equal(stopNow(open, 0).index, 0);
  assert.equal(stopNow(open, 299).index, 0);
  assert.equal(stopNow(open, 300).index, 1);
  assert.equal(stopNow(open, 2100).index, 0, "back to the first after 35 minutes");
  assert.equal(stopNow(open, 8 * 3600).index, Math.floor((8 * 3600) / 300) % 7);
  assert.equal(stopNow(open, 2150).startsAt, 2100);
});

test("10 minutes to an hour, part way: carries on, the rest shared by those left", () => {
  const ten = withPlayFor(pause(3), 600);
  const hour = withPlayFor(ten, 3600, 250);
  assert.equal(stopNow(hour, 250).index, 1, "same chakra");
  assert.equal(stopNow(hour, 250).startsAt, 200);
  assert.equal(sum(hour.blocks), 3600);
  assert.deepEqual(hour.blocks.map((b) => b.seconds), [200, 50 + 1675, 1675]);
});

test("to and from until I stop, the chakra playing never jumps", () => {
  const ten = withPlayFor(pause(4), 600);
  for (const at of [10, 149, 151, 400, 590]) {
    const before = stopNow(ten, at).index;
    const open = withPlayFor(ten, "open", at);
    assert.equal(stopNow(open, at).index, before);
    assert.equal(stopNow(open, at + 300).index, (before + 1) % 4);
  }
  const open = withPlayFor(pause(7), "open");
  for (const at of [30, 700, 1650, 2700]) {
    const before = stopNow(open, at).index;
    const hour = withPlayFor(open, 3600, at);
    assert.equal(stopNow(hour, at).index, before, `at ${at}`);
    assert.equal(sum(hour.blocks), 3600);
    assert.equal(stopNow(hour, 3599).index, 6);
  }
});

test("a single chakra", () => {
  const single = { durationSeconds: 600 };
  assert.equal(withPlayFor(single, 1800, 100).durationSeconds, 1800);
  assert.equal(totalSeconds(withPlayFor(single, "open", 100)), Infinity);
  assert.equal(totalSeconds(withPlayFor(withPlayFor(single, "open", 100), 1800, 900)), 1800);
  assert.equal(stopNow(single, 5), null);
});

test("what can be chosen", () => {
  assert.equal(stillFits(600, 100), true);
  assert.equal(stillFits(600, 590), false);
  assert.equal(stillFits(600, 1200), false);
  assert.equal(stillFits("open", 99999), true);
  assert.equal(playForSlot({ pauseType: "right-now", outcomeId: "sleep" }), "sleep");
  assert.equal(playForSlot({ pauseType: "right-now" }), "other");
  assert.equal(playForSlot({ pauseType: "center-pause", blocks: stops(7) }), "wellbeing");
  assert.equal(playForSlot({ pauseType: "center-pause" }), null, "Ground Pause");
  assert.equal(playForSlot({ pauseType: "practice" }), null);
  assert.equal(playForSlot({ pauseType: "big-moment" }), null);
  assert.equal(lengthLabel(600), "10 min");
  assert.equal(lengthLabel(3600), "1 hr");
  assert.equal(lengthLabel(29100), "8 hr 5 min");
});

test("5 minutes: three chakras get 100 seconds each, free without the Pass", () => {
  const five = withPlayFor(pause(3), 300);
  assert.equal(five.durationSeconds, 300);
  assert.deepEqual(five.blocks.map((b) => b.seconds), [100, 100, 100]);
  assert.equal(totalSeconds(five), 300);
  assert.deepEqual([300, 600, 1800, 3600, "open"].map(isShortPlay), [true, true, false, false, false]);
  assert.equal(stillFits(300, 200), true);
  assert.equal(stillFits(300, 250), false);
  // Changed to 5 minutes after 2 minutes: the time left is shared by the one playing and those to come.
  const later = withPlayFor(withPlayFor(pause(3), 600), 300, 120);
  assert.equal(sum(later.blocks), 300);
});
