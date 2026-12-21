// Built-in sound library — Kinverse's sound experiences
// (lib/phase-one-data.ts + lib/revised-audio.ts on
// feature/practice-guided-breathing-mindspace), files under
// public/audio/sounds/. A Pause plays one of these when its card has no
// admin-uploaded sound; the frequency is then layered underneath as a soft
// undertone at the chosen strength (Soft / Balanced / Clear).

export type BuiltInSoundId =
  | "rain"
  | "rainforest"
  | "waves"
  | "wind"
  | "deep-ambient"
  | "binaural-focus"
  | "mindspace"
  | "bilateral-calm"
  | "tuned-piano"
  | "frequency-only";

export type SoundGroup = "nature" | "headphones" | "tuned" | "frequency";

export interface BuiltInSound {
  id: BuiltInSoundId;
  group: SoundGroup;
  label: string;
  copy: string;
  /** Stereo effects that only work on headphones. */
  headphoneOnly?: boolean;
  /** Null for the sounds made in the app (Frequency only, Binaural) and for tuned recordings (see tunedFile). */
  url: string | null;
  /**
   * Kinverse's healing-player mixes, recorded at each chakra frequency
   * (public/audio/chakras/<hz>/<file>_<hz>Hz.mp3). The frequency is already
   * in the recording, so no undertone is layered on top. Offered only when
   * the Pause's frequency is one of RECORDED_FREQUENCIES exactly.
   */
  tunedFile?: "piano" | "ambient";
  /**
   * Made in the app at the Pause's own frequency (lib/use-tone-layer.ts):
   * "tone" is the frequency on its own, "binaural" puts it in the left ear
   * and a few hertz above it in the right.
   */
  generated?: "tone" | "binaural";
}

/** The frequencies the tuned recordings exist at (public/audio/chakras/<hz>/). */
export const RECORDED_FREQUENCIES = [396, 417, 528, 639, 741, 852, 963];

/** Whether a recording tuned to exactly `frequencyHz` exists. */
export function hasTunedRecording(frequencyHz: number | null) {
  return frequencyHz !== null && RECORDED_FREQUENCIES.includes(frequencyHz);
}

/**
 * The file to play for a sound in a Pause at `frequencyHz`. A tuned
 * recording plays only at its own frequency, never a near one, so what the
 * player says is what you hear; null when there's none (or the sound is
 * made in the app).
 */
export function soundUrlFor(sound: BuiltInSound | undefined, frequencyHz: number | null): string | null {
  if (!sound) return null;
  if (!sound.tunedFile) return sound.url;
  if (frequencyHz === null || !hasTunedRecording(frequencyHz)) return null;
  return `/audio/chakras/${frequencyHz}/${sound.tunedFile}_${frequencyHz}Hz.mp3`;
}

/**
 * What actually plays: one ready-made file with the frequency already in it
 * (public/audio/mixes-v2, scripts/make-sound-mixes.py), so the phone plays an
 * ordinary track and it carries on with the screen locked. Null when there
 * is none: a frequency set by hand in Admin, where the sound plays on its
 * own (plainMixUrl) and the tone is made live.
 */
export function mixUrlFor(sound: BuiltInSound | undefined, frequencyHz: number | null, tone: UndertoneLevel | "off"): string | null {
  if (!sound) return null;
  if (!sound.tunedFile && !sound.generated && tone === "off") return plainMixUrl(sound);
  if (frequencyHz === null || !hasTunedRecording(frequencyHz)) return null;
  if (sound.tunedFile) return `${MIXES}/${sound.id}_${frequencyHz}.m4a`;
  return `${MIXES}/${sound.id}_${frequencyHz}_${tone === "off" ? "balanced" : tone}.m4a`;
}

/** The sound on its own, without the frequency. */
export function plainMixUrl(sound: BuiltInSound | undefined): string | null {
  return sound?.url ? `${MIXES}/${sound.id}_off.m4a` : null;
}

const MIXES = "/audio/mixes-v2";

/**
 * Whether a sound can play in a Pause at `frequencyHz`: a tuned recording
 * needs a file at that frequency. With several centres and no one frequency
 * given, it fits: every centre's frequency has its own file (one file per
 * centre, swapped without a gap since 21 Dec 2026).
 */
export function soundFits(sound: BuiltInSound, frequencyHz: number | null, severalFrequencies: boolean) {
  if (!sound.tunedFile) return true;
  return frequencyHz === null ? severalFrequencies : hasTunedRecording(frequencyHz);
}

// Every sound carries only the Pause's frequency: the Deep ambient and
// Mindspace files had a 174 Hz drone of their own, taken out (27 Nov).
export const BUILT_IN_SOUNDS: BuiltInSound[] = [
  { id: "rain", group: "nature", label: "Rain", copy: "Soft, steady rain", url: "/audio/sounds/rain.m4a" },
  { id: "rainforest", group: "nature", label: "Rainforest", copy: "Rain in a forest", url: "/audio/sounds/rainforest.m4a" },
  { id: "waves", group: "nature", label: "Ocean waves", copy: "Slow waves at the sea", url: "/audio/sounds/waves.m4a" },
  { id: "wind", group: "nature", label: "Gentle wind", copy: "Soft wind", url: "/audio/sounds/wind.m4a" },
  { id: "deep-ambient", group: "tuned", label: "Deep ambient", copy: "Deep, slow music", url: null, tunedFile: "ambient" },
  { id: "binaural-focus", group: "headphones", label: "Binaural", copy: "A slightly different tone in each ear", headphoneOnly: true, url: null, generated: "binaural" },
  { id: "mindspace", group: "headphones", label: "Mindspace", copy: "Calm music that moves from ear to ear", headphoneOnly: true, url: "/audio/sounds/mindspace.m4a" },
  { id: "bilateral-calm", group: "headphones", label: "Bilateral calm", copy: "Soft sound that moves from side to side", headphoneOnly: true, url: "/audio/sounds/bilateral-calm.m4a" },
  { id: "tuned-piano", group: "tuned", label: "Piano, tuned", copy: "Slow, soft piano", url: null, tunedFile: "piano" },
  { id: "frequency-only", group: "frequency", label: "Frequency only", copy: "Only the frequency, no music", url: null, generated: "tone" },
];

// What a new user starts with, until they choose another (founder, 21 Dec 2026).
export const DEFAULT_BUILT_IN_SOUND: BuiltInSoundId = "deep-ambient";
// What plays when the chosen sound has no file for a frequency (one set by hand in Admin).
const FALLBACK_SOUND: BuiltInSoundId = "rain";

/**
 * The sound that actually plays for a choice: a tuned recording that has no
 * file at this Pause's frequency plays Rain instead, with the frequency
 * beneath it, rather than a near frequency.
 */
export function playableSound(id: string | null | undefined, frequencyHz: number | null, severalFrequencies: boolean): BuiltInSound {
  const chosen = findBuiltInSound(id) ?? findBuiltInSound(DEFAULT_BUILT_IN_SOUND)!;
  return soundFits(chosen, frequencyHz, severalFrequencies) ? chosen : findBuiltInSound(FALLBACK_SOUND)!;
}

// Sounds taken out of the library (27 Nov), and what plays in their place
// for a Pause, a Practice day or a preference that still names them.
const RETIRED: Record<string, BuiltInSoundId> = {
  forest: "rainforest",
  "tuned-forest": "rainforest",
  "tuned-rain": "rain",
  piano: "tuned-piano",
  bell: "rain",
  gong: "rain",
};

export function findBuiltInSound(id: string | null | undefined): BuiltInSound | undefined {
  if (!id) return undefined;
  const current = RETIRED[id] ?? id;
  return BUILT_IN_SOUNDS.find((sound) => sound.id === current);
}

export type UndertoneLevel = "soft" | "balanced" | "clear";

/** Kinverse's levels were -48 / -45 / -39 dB under the ambience; raised with the recordings (18 Dec 2026). The same levels are in scripts/make-sound-mixes.py. */
export const UNDERTONE_LEVELS: Array<{ id: UndertoneLevel; label: string; gain: number }> = [
  { id: "soft", label: "Soft", gain: 0.036 },
  { id: "balanced", label: "Balanced", gain: 0.058 },
  { id: "clear", label: "Clear", gain: 0.108 },
];

export function undertoneGain(level: UndertoneLevel) {
  return UNDERTONE_LEVELS.find((item) => item.id === level)?.gain ?? 0.058;
}

/**
 * How loud a sound made in the app (Frequency only, Binaural) plays at
 * Soft, Balanced and Clear: here the frequency is all you hear, so the
 * levels sit well above the undertone's.
 */
const GENERATED_GAIN: Record<UndertoneLevel, number> = { soft: 0.054, balanced: 0.09, clear: 0.144 };

export function generatedGain(level: UndertoneLevel) {
  return GENERATED_GAIN[level] ?? GENERATED_GAIN.balanced;
}
