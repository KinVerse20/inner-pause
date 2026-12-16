// When the voice speaks in a Pause (founder, 16 Dec 2026): a short welcome,
// then one line every 2 minutes, then a closing line 30 seconds before the
// end; the music does the rest. The 2-minute lines take turns: the Pause's
// own line first, then two calm lines shared by every Pause, and so on.
// The on-screen guide (lib/breath-journey.ts) is unchanged.
//
// Pure, so it's tested without a player (tests/voice-guidance.test.mjs).

import type { PlaybackCue } from "@/lib/session-content";

export const VOICE_EVERY_SECONDS = 120;
/** The closing line comes this long before the end. */
const CLOSING_BEFORE_END_SECONDS = 30;
/** No 2-minute line closer than this to the closing one. */
const MIN_GAP_SECONDS = 30;

export const WELCOME_LINES = ["Welcome. Let yourself arrive.", "Let your eyes close, or rest your gaze softly downward."] as const;
/** The second welcome line follows the first after this long. */
const SECOND_WELCOME_AT = 5;
export const CALM_LINES = [
  "Let your shoulders drop away from your ears.",
  "Notice your chest, rising and falling on its own.",
  "There is room around every thought.",
  "If your mind wanders, that's all right. Come back to the sound.",
  "Stay with the sound. Return to yourself.",
  "Rest here, held by the sound.",
] as const;
export const CLOSING_LINE = "When you're ready, gently open your eyes.";

export interface SpokenLine {
  at: number;
  text: string;
}

/** A Pause's own lines, as the voice uses them: its words, never the frequency label. */
export function ownLines(cues: PlaybackCue[]) {
  const lines = cues.filter((cue) => cue.kind !== "chakra").map((cue) => cue.lines[0]?.trim()).filter((line): line is string => Boolean(line));
  return [...new Set(lines)];
}

/** What the voice says, and when, in a Pause of this length. */
export function buildVoiceSchedule(totalSeconds: number, own: string[]): SpokenLine[] {
  const total = Math.max(60, Math.floor(totalSeconds));
  // Even a 1-minute Pause leaves room after the welcome.
  const closingAt = Math.max(total - CLOSING_BEFORE_END_SECONDS, SECOND_WELCOME_AT + MIN_GAP_SECONDS);
  const lines: SpokenLine[] = [
    { at: 0, text: WELCOME_LINES[0] },
    { at: SECOND_WELCOME_AT, text: WELCOME_LINES[1] },
  ];
  let ownIndex = 0;
  let calmIndex = 0;
  for (let slot = 1; slot * VOICE_EVERY_SECONDS <= closingAt - MIN_GAP_SECONDS; slot += 1) {
    const useOwn = (slot - 1) % 3 === 0 && own.length > 0;
    const text = useOwn ? own[ownIndex++ % own.length] : CALM_LINES[calmIndex++ % CALM_LINES.length];
    lines.push({ at: slot * VOICE_EVERY_SECONDS, text });
  }
  lines.push({ at: closingAt, text: CLOSING_LINE });
  return lines;
}

/** Every line the voice can say outside a Pause's own words. */
export const SHARED_SPOKEN_LINES: string[] = [...WELCOME_LINES, ...CALM_LINES, CLOSING_LINE];
