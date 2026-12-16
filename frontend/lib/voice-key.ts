// The file name of a spoken line: a short hash of its words, so the same
// line always maps to the same clip (public/audio/voice/<key>.mp3). Shared
// by the player (lib/voice-guidance.ts) and scripts/make-voice-guidance.ts.

/** Words as they're compared: curly quotes straightened, spaces collapsed. */
export function normaliseLine(text: string) {
  return text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
}

/** FNV-1a, 32 bit, as 8 hex digits. */
export function voiceKey(text: string) {
  let hash = 0x811c9dc5;
  for (const char of normaliseLine(text)) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}
