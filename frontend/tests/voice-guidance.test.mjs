import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { programmes } from "../lib/programme-data.ts";
import { PAUSE_LINES } from "../lib/session-content.ts";
import { VOICE_GUIDANCE } from "../lib/voice-manifest.ts";
import { normaliseLine, voiceKey } from "../lib/voice-key.ts";
import { CALM_LINES, CLOSING_LINE, SHARED_SPOKEN_LINES, WELCOME_LINES, buildVoiceSchedule, ownLines } from "../lib/voice-schedule.ts";

// Spoken guidance: every line the voice can say has a clip in both voices,
// so changing the words without remaking the voice
// (scripts/make-voice-guidance.ts) fails here.
for (const gender of ["female", "male"]) {
  const set = VOICE_GUIDANCE[gender];
  test(`every spoken line has a ${gender} clip (${set.voice}) on disk`, { skip: set.keys.length ? false : "no voice clips made yet" }, () => {
    const known = new Set(set.keys);
    const practice = programmes.flatMap((programme) => programme.days.map((day) => day.exercise));
    for (const line of [...SHARED_SPOKEN_LINES, ...PAUSE_LINES, ...practice]) {
      const key = voiceKey(line);
      assert.ok(known.has(key), `no ${set.voice} clip for: ${line}`);
      assert.ok(fs.existsSync(new URL(`../public/audio/voice/${set.voice.toLowerCase()}/${key}.mp3`, import.meta.url)), `missing file for: ${line}`);
    }
  });
}

test("the same words always map to the same clip, curly quotes and spacing aside", () => {
  assert.equal(voiceKey("You’re here."), voiceKey("You're here."));
  assert.equal(voiceKey("  Let   go. "), voiceKey("Let go."));
  assert.equal(normaliseLine("“Hi”"), '"Hi"');
});

test("a 20 minute Pause speaks the agreed schedule: welcome, every 2 minutes, goodbye", () => {
  const own = ["Own one.", "Own two.", "Own three."];
  const schedule = buildVoiceSchedule(1200, own);
  assert.deepEqual(schedule, [
    { at: 0, text: WELCOME_LINES[0] },
    { at: 5, text: WELCOME_LINES[1] },
    { at: 120, text: "Own one." },
    { at: 240, text: CALM_LINES[0] },
    { at: 360, text: CALM_LINES[1] },
    { at: 480, text: "Own two." },
    { at: 600, text: CALM_LINES[2] },
    { at: 720, text: CALM_LINES[3] },
    { at: 840, text: "Own three." },
    { at: 960, text: CALM_LINES[4] },
    { at: 1080, text: CALM_LINES[5] },
    { at: 1170, text: CLOSING_LINE },
  ]);
});

test("short Pauses stay mostly quiet, and lines never crowd each other", () => {
  for (const total of [60, 180, 300, 600, 1800]) {
    const schedule = buildVoiceSchedule(total, ["Own."]);
    assert.equal(schedule.at(-1).text, CLOSING_LINE);
    for (let index = 2; index < schedule.length; index += 1) {
      assert.ok(schedule[index].at - schedule[index - 1].at >= 30, `${total}s: lines ${index - 1} and ${index} too close`);
    }
    assert.ok(schedule.length <= 3 + Math.floor(total / 120), `${total}s: too many lines`);
  }
  assert.equal(buildVoiceSchedule(120, []).length, 3);
});

test("a Pause's own lines never include the frequency label", () => {
  const own = ownLines([
    { kind: "chakra", lines: ["Root · 396 Hz"] },
    { kind: "guidance", lines: ["Soften your jaw."] },
    { kind: "quote", lines: ["Soften your jaw."] },
  ]);
  assert.deepEqual(own, ["Soften your jaw."]);
});

test("a slowed clock (locked phone) still says the 2-minute line; a skip doesn't", async () => {
  const { lineDue, lateAllowed } = await import("../lib/voice-schedule.ts");
  const schedule = buildVoiceSchedule(600, ["Own line."]);
  const at120 = schedule.find((line) => line.at === 120);
  // Ordinary play, ticks a minute apart: the clock moved 60 s in 60 s of real time.
  assert.equal(lineDue(schedule, 100, 160, lateAllowed(60, 60)), at120);
  // Ticks 5 s apart, just past the line: still said.
  assert.equal(lineDue(schedule, 118, 125, lateAllowed(7, 7)), at120);
  // Skip frequency: the clock jumped 60 s in under a second, past the line: not said.
  assert.equal(lineDue(schedule, 100, 160, lateAllowed(60, 0.5)), null);
  // A skip that lands right on a line still says it.
  assert.equal(lineDue(schedule, 100, 121, lateAllowed(21, 0.5)), at120);
});
