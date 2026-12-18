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

export const WELCOME_LINES = ["Welcome. Take a moment to settle in.", "Close your eyes, or look gently down."] as const;
/** The second welcome line follows the first after this long. */
const SECOND_WELCOME_AT = 5;
export const CALM_LINES = [
  "Let your shoulders drop and relax.",
  "Notice your breath, coming and going on its own.",
  "Thoughts will come and go. Let them pass.",
  "If your mind wanders, that's all right. Come back to the sound.",
  "Just listen. There's nothing else to do right now.",
  "Rest here. Let the music do the work.",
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

/**
 * A Pause longer than `guidedSeconds`, or one that plays until it's stopped:
 * the voice guides the first part and then leaves the music to it. No "open
 * your eyes": the listener may be asleep, or working.
 */
export function buildLongVoiceSchedule(guidedSeconds: number, own: string[]): SpokenLine[] {
  return buildVoiceSchedule(guidedSeconds + 2 * VOICE_EVERY_SECONDS, own).filter((line) => line.at <= guidedSeconds && line.text !== CLOSING_LINE);
}

/** Every line the voice can say outside a Pause's own words. */
export const SHARED_SPOKEN_LINES: string[] = [...WELCOME_LINES, ...CALM_LINES, CLOSING_LINE];

/** After a jump (Skip frequency), a line is said only if the Pause reached it this recently. */
export const LATE_SECONDS = 3;
/**
 * In ordinary play a line is said this late at most. A locked phone or a
 * background tab slows the Pause clock's ticks (to one a minute in Chrome),
 * and a 3-second limit then skipped most 2-minute lines (founder, 17 Dec 2026).
 */
const LATE_WHILE_PLAYING_SECONDS = 75;

/** The line whose time was just reached, between two readings of the clock. */
export function lineDue(schedule: SpokenLine[], from: number, to: number, lateSeconds = LATE_SECONDS): SpokenLine | null {
  let due: SpokenLine | null = null;
  for (const line of schedule) {
    if (line.at > from && line.at <= to && to - line.at <= lateSeconds) due = line;
  }
  return due;
}

/**
 * How late a line may still be said: generous when the Pause clock moved
 * no faster than real time (ordinary play, however slow the ticks), strict
 * when it jumped ahead (Skip frequency), so a skipped part isn't spoken.
 */
export function lateAllowed(elapsedMoved: number, wallSecondsPassed: number) {
  return elapsedMoved <= wallSecondsPassed + 2 ? LATE_WHILE_PLAYING_SECONDS : LATE_SECONDS;
}
