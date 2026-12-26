import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { ROUTINE_GUIDANCE } from "../lib/session-content.ts";
import { VOICE_GUIDANCE } from "../lib/voice-manifest.ts";
import { voiceKey } from "../lib/voice-key.ts";
import { buildVoiceSchedule } from "../lib/voice-schedule.ts";
import { ROUTINE_IDS, isRoutineId } from "../lib/routine-ids.ts";

// Daily routines (26 Dec 2026): morning 5, afternoon 3, evening 10 minutes.
const LENGTH = { morning: 300, afternoon: 180, evening: 600 };

test("three routines, and only those open a Pause", () => {
  assert.deepEqual([...ROUTINE_IDS], ["morning", "afternoon", "evening"]);
  assert.equal(isRoutineId("night"), false);
  assert.deepEqual(Object.keys(ROUTINE_GUIDANCE).sort(), [...ROUTINE_IDS].sort());
});

test("every routine line is spoken, in both voices", () => {
  for (const line of Object.values(ROUTINE_GUIDANCE).flat()) {
    const key = voiceKey(line);
    for (const gender of ["female", "male"]) {
      const set = VOICE_GUIDANCE[gender];
      assert.ok(set.keys.includes(key), `${gender} has "${line}"`);
      assert.ok(fs.existsSync(new URL(`../public/audio/voice/${set.voice.toLowerCase()}/${key}.mp3`, import.meta.url)), `${set.voice} clip for "${line}"`);
    }
  }
});

test("each routine's own words come up in its Pause", () => {
  for (const id of ROUTINE_IDS) {
    const own = [...ROUTINE_GUIDANCE[id]];
    const said = buildVoiceSchedule(LENGTH[id], own).map((line) => line.text);
    assert.ok(said.includes(own[0]), `${id} says its own line`);
  }
});
