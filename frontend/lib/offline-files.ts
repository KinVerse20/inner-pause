// Which library sounds are kept for offline use: every sound for all seven
// chakras, at one strength (Soft, Balanced or Clear), about 110 MB. All
// three strengths would be more than 200 MB. The sounds on their own, and
// the tuned recordings, don't depend on the strength. No imports, so it's
// tested directly (tests/offline-files.test.mjs).

export type OfflineStrength = "soft" | "balanced" | "clear";

export const mixUrl = (name: string) => `/audio/mixes-v2/${name}.m4a`;

/** The files (by name, from lib/sound-mix-sizes.json) kept for a strength. */
export function offlineMixNames(sizes: Record<string, number>, strength: OfflineStrength): string[] {
  return Object.keys(sizes).filter((name) => {
    const last = name.slice(name.lastIndexOf("_") + 1);
    return last === strength || (last !== "soft" && last !== "balanced" && last !== "clear");
  });
}

/** Whether a stored file can go once `strength` is the one kept: another strength, or a recording the app no longer plays. */
export function isSpareFile(pathname: string, strength: OfflineStrength): boolean {
  if (pathname.startsWith("/audio/chakras/")) return true;
  const other = pathname.match(/^\/audio\/mixes-v2\/.+_(soft|balanced|clear)\.m4a$/);
  return Boolean(other) && other![1] !== strength;
}

/** "About 110 MB". */
export function aboutSize(bytes: number): string {
  const mb = bytes / 1e6;
  return `About ${mb < 10 ? Math.max(1, Math.round(mb)) : Math.round(mb / 5) * 5} MB`;
}
