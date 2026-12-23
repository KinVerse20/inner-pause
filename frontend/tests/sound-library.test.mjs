import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

import { BUILT_IN_SOUNDS, DEFAULT_BUILT_IN_SOUND, RECORDED_FREQUENCIES, findBuiltInSound, playableSound, soundUrlFor } from "../lib/sound-library.ts";

// What the player says is what plays: a tuned recording only at its own
// frequency, never a near one.

test("a tuned recording plays only at exactly its frequency", () => {
  const ambient = findBuiltInSound("deep-ambient");
  assert.equal(soundUrlFor(ambient, 396), "/audio/chakras/396/ambient_396Hz.mp3");
  assert.equal(soundUrlFor(ambient, 432), null, "no 432 recording: not the 417 one");
  assert.equal(soundUrlFor(ambient, null), null);
});

test("a tuned choice with no recording at this frequency plays Rain", () => {
  assert.equal(playableSound("deep-ambient", 432, false).id, "rain");
  assert.equal(playableSound("deep-ambient", 432, true).id, "rain", "several centres, one with no recording");
  assert.equal(playableSound("deep-ambient", 528, false).id, "deep-ambient");
  // Made in the app, so any frequency and several centres work.
  assert.equal(playableSound("frequency-only", 7.83, false).id, "frequency-only");
});

test("Deep ambient, Singing bowls and Piano play in Pauses with several centres", () => {
  assert.equal(playableSound("deep-ambient", 528, true).id, "deep-ambient");
  assert.equal(playableSound("deep-ambient", null, true).id, "deep-ambient");
  assert.equal(playableSound("singing-bowls", 963, true).id, "singing-bowls");
  assert.equal(playableSound("soft-piano", 432, false).id, "soft-piano");
});

test("the music list: Singing bowls and Piano in; Binaural, Mindspace and Bilateral calm out", () => {
  const ids = BUILT_IN_SOUNDS.map((sound) => sound.id);
  assert.ok(ids.includes("singing-bowls") && ids.includes("soft-piano"));
  for (const gone of ["binaural-focus", "mindspace", "bilateral-calm", "tuned-piano"]) assert.ok(!ids.includes(gone), gone);
  assert.equal(findBuiltInSound("binaural-focus")?.id, "deep-ambient");
  assert.equal(findBuiltInSound("mindspace")?.id, "deep-ambient");
  assert.equal(findBuiltInSound("bilateral-calm")?.id, "deep-ambient");
  assert.equal(findBuiltInSound("tuned-piano")?.id, "soft-piano");
});

test("a new user starts with Deep ambient; Rain only stands in where it has no file", () => {
  assert.equal(DEFAULT_BUILT_IN_SOUND, "deep-ambient");
  assert.equal(playableSound(undefined, 417, false).id, "deep-ambient");
  assert.equal(playableSound(undefined, null, true).id, "deep-ambient");
  assert.equal(playableSound(undefined, 432, false).id, "rain");
});

test("retired sounds play their replacement", () => {
  assert.equal(findBuiltInSound("forest")?.id, "rainforest");
  assert.equal(findBuiltInSound("tuned-forest")?.id, "rainforest");
  assert.equal(findBuiltInSound("tuned-rain")?.id, "rain");
  assert.equal(findBuiltInSound("piano")?.id, "soft-piano");
  assert.equal(findBuiltInSound("gong")?.id, "rain");
  assert.equal(findBuiltInSound("bell")?.id, "rain");
  assert.equal(findBuiltInSound("nonsense"), undefined);
});

test("every sound's file exists, at every recorded frequency", () => {
  for (const sound of BUILT_IN_SOUNDS) {
    if (sound.url) assert.ok(existsSync(new URL(`../public${sound.url}`, import.meta.url)), sound.url);
    if (sound.tunedFile) {
      for (const hz of RECORDED_FREQUENCIES) {
        const url = soundUrlFor(sound, hz);
        assert.ok(existsSync(new URL(`../public${url}`, import.meta.url)), url);
      }
    }
  }
});
