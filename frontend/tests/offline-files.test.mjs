import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";

import { aboutSize, isSpareFile, mixUrl, offlineMixNames } from "../lib/offline-files.ts";
import { BUILT_IN_SOUNDS, RECORDED_FREQUENCIES, mixUrlFor, plainMixUrl } from "../lib/sound-library.ts";

const sizes = JSON.parse(readFileSync(new URL("../lib/sound-mix-sizes.json", import.meta.url), "utf8"));
const onDisk = (url) => new URL(`../public${url}`, import.meta.url);

test("every sound, chakra and strength has its file, at the listed size", () => {
  for (const sound of BUILT_IN_SOUNDS) {
    for (const hz of RECORDED_FREQUENCIES) {
      for (const tone of ["off", "soft", "balanced", "clear"]) {
        const url = mixUrlFor(sound, hz, tone);
        assert.ok(url, `${sound.id} ${hz} ${tone}`);
        assert.ok(existsSync(onDisk(url)), url);
      }
    }
    const plain = plainMixUrl(sound);
    if (plain) assert.ok(existsSync(onDisk(plain)), plain);
  }
  for (const [name, bytes] of Object.entries(sizes)) assert.equal(statSync(onDisk(mixUrl(name))).size, bytes, name);
});

test("what's saved for a strength is everything a Pause can play at it", () => {
  for (const strength of ["soft", "balanced", "clear"]) {
    const saved = new Set(offlineMixNames(sizes, strength).map(mixUrl));
    for (const sound of BUILT_IN_SOUNDS) {
      for (const hz of RECORDED_FREQUENCIES) assert.ok(saved.has(mixUrlFor(sound, hz, strength)), `${sound.id} ${hz}`);
      if (plainMixUrl(sound)) assert.ok(saved.has(plainMixUrl(sound)), sound.id);
    }
    const others = ["soft", "balanced", "clear"].filter((item) => item !== strength);
    for (const url of saved) assert.ok(!others.some((other) => url.endsWith(`_${other}.m4a`)), url);
    const total = [...saved].reduce((sum, url) => sum + statSync(onDisk(url)).size, 0);
    assert.ok(total < 115e6, `${total}`);
  }
});

test("only another strength, or a recording no longer played, is cleared", () => {
  assert.equal(isSpareFile("/audio/mixes-v2/rain_528_balanced.m4a", "clear"), true);
  assert.equal(isSpareFile("/audio/mixes-v2/rain_528_clear.m4a", "clear"), false);
  assert.equal(isSpareFile("/audio/mixes-v2/rain_off.m4a", "clear"), false);
  assert.equal(isSpareFile("/audio/mixes-v2/deep-ambient_528.m4a", "clear"), false);
  assert.equal(isSpareFile("/audio/chakras/528/piano_528Hz.mp3", "clear"), true);
  assert.equal(isSpareFile("/audio/voice/amy/02418db9.mp3", "clear"), false);
});

test("sizes in plain words", () => {
  assert.equal(aboutSize(111_800_000), "About 110 MB");
  assert.equal(aboutSize(51_000_000), "About 50 MB");
  assert.equal(aboutSize(300_000), "About 1 MB");
});
