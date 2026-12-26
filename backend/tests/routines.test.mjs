import test from "node:test";
import assert from "node:assert/strict";

import { isRoutineId, kindOn, ROUTINE_IDS, routineMessage, routineNearCalm } from "../src/reminders.ts";

test("three routines, each opening its own Pause", () => {
  assert.deepEqual([...ROUTINE_IDS], ["morning", "afternoon", "evening"]);
  for (const id of ROUTINE_IDS) {
    const message = routineMessage(id, "2026-12-26");
    assert.equal(message.url, `/routine/${id}`);
    assert.equal(message.tag, `routine-${id}-2026-12-26`);
    assert.equal(message.title, "Inner Pause");
  }
  assert.equal(isRoutineId("night"), false);
});

test("routines are on by default, but the main switch wins", () => {
  assert.equal(kindOn({ enabled: true }, "routine"), true);
  assert.equal(kindOn({ enabled: false }, "routine"), false);
  assert.equal(kindOn({ enabled: true, kinds: { routine: false } }, "routine"), false);
});

test("daily calm stays quiet when a routine is within the hour", () => {
  assert.equal(routineNearCalm({ morning: "07:30" }, "08:15"), true);
  assert.equal(routineNearCalm({ morning: "07:30" }, "08:30"), false);
  assert.equal(routineNearCalm({ evening: "23:50" }, "00:20"), true, "across midnight");
  assert.equal(routineNearCalm({}, "13:00"), false);
  assert.equal(routineNearCalm(undefined, "13:00"), false);
});
