import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { JOURNEY_LINES, buildJourney } from "../lib/breath-journey.ts";
import { PAUSE_LINES } from "../lib/session-content.ts";
import { VOICE_GUIDANCE } from "../lib/voice-manifest.ts";
import { normaliseLine, voiceKey } from "../lib/voice-key.ts";

// Spoken guidance: every line the guide can show has a clip, so changing
// the words without remaking the voice (scripts/make-voice-guidance.ts) fails here.
// Until the real voice is made the manifest is empty and the voice stays off.
const voiceMade = VOICE_GUIDANCE.keys.length > 0;
test("every guide line and Pause line has a voice clip on disk", { skip: voiceMade ? false : "no voice clips made yet" }, () => {
  const known = new Set(VOICE_GUIDANCE.keys);
  for (const line of [...JOURNEY_LINES, ...PAUSE_LINES]) {
    const key = voiceKey(line);
    assert.ok(known.has(key), `no clip for: ${line} (run scripts/make-voice-guidance.ts)`);
    assert.ok(fs.existsSync(new URL(`../public/audio/voice/${key}.mp3`, import.meta.url)), `missing file for: ${line}`);
  }
});

test("the same words always map to the same clip, curly quotes and spacing aside", () => {
  assert.equal(voiceKey("You’re here."), voiceKey("You're here."));
  assert.equal(voiceKey("  Let   go. "), voiceKey("Let go."));
  assert.notEqual(voiceKey("Breathe in"), voiceKey("Breathe out"));
  assert.equal(normaliseLine("“Hi”"), '"Hi"');
});

test("a 10 minute Pause has something spoken in every stage", () => {
  const journey = buildJourney(600, PAUSE_LINES.slice(0, 2));
  const spokenStages = new Set(journey.filter((segment) => segment.step.kind === "cue" || segment.step.kind === "reminder" || segment.step.kind === "in").map((segment) => segment.stage));
  assert.deepEqual([...spokenStages].sort(), ["arrive", "breathe", "notice", "rest", "return", "soften"]);
});
