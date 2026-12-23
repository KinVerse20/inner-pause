// A Pause as a short guided journey, not a metronome. It arrives, softens
// the body part by part, finds the breath, breathes together in counted
// rounds whose out-breath slowly lengthens, rests in stillness (with the
// Pause's own words), then comes gently back. It fits any length: short
// Pauses keep the arc and trim the middle.
//
// Pure, so it's tested without a player (tests/breath-journey.test.mjs).
// components/breathing-guide.tsx shows it; the Harmony Form breathes with it.

export type JourneyStage = "arrive" | "soften" | "notice" | "breathe" | "rest" | "return";

export const STAGES: Array<{ id: JourneyStage; label: string }> = [
  { id: "arrive", label: "Arriving" },
  { id: "soften", label: "Softening" },
  { id: "notice", label: "Noticing" },
  { id: "breathe", label: "Breathing together" },
  { id: "rest", label: "Resting" },
  { id: "return", label: "Coming back" },
];

export type JourneyStep =
  | { kind: "cue"; text: string }
  /** A gentle reminder line, given its own quiet moment. */
  | { kind: "reminder"; text: string }
  | { kind: "quiet" }
  | { kind: "in" | "out"; seconds: number; breath: number; of: number };

export interface JourneySegment {
  stage: JourneyStage;
  start: number;
  end: number;
  step: JourneyStep;
}

const ARRIVE = [
  "Welcome. Take a moment to settle in.",
  "Find a way of sitting or lying that feels steady.",
  "Close your eyes, or look gently down.",
  "Notice the sound around you. Nothing else needs you right now.",
];

const SOFTEN = [
  "Soften your forehead, and the space between your eyes.",
  "Let your jaw loosen. Your tongue can rest.",
  "Let your shoulders drop and relax.",
  "Feel your arms grow heavy. Let your hands rest open.",
  "Notice your breath, coming and going on its own.",
  "Let your belly be soft. Nothing to hold in.",
  "Feel the weight of your legs, and whatever is holding you up.",
];
// For a short Pause: the same journey down the body, in fewer steps.
const SOFTEN_SHORT = [SOFTEN[0], SOFTEN[2], SOFTEN[5], SOFTEN[6]];

const NOTICE = [
  "Now notice where you feel your breath most.",
  "Maybe the cool air at your nose, and the warm air leaving.",
  "Or the rise of your chest, the gentle swell of your belly.",
];

const ROUNDS: Array<{ intro: string; inhale: number; exhale: number; breaths: number }> = [
  { intro: "Let's breathe together. In for four, out for four.", inhale: 4, exhale: 4, breaths: 4 },
  { intro: "Lovely. Now let the out breath grow a little longer.", inhale: 4, exhale: 6, breaths: 5 },
  { intro: "Slower still. A long, easy breath out.", inhale: 4, exhale: 7, breaths: 5 },
];

// The gentle reminders that have always come with the music.
const REMINDERS = [
  "Nothing needs to be solved right now.",
  "Let your shoulders soften.",
  "You can meet this moment gently.",
  "Thoughts will come and go. Let them pass.",
  "Just listen. There's nothing else to do right now.",
];

const REST_LINES = [
  "Let the breath find its own pace now.",
  "If your mind wanders, that's all right. Come back to the sound.",
  "Rest here. Let the music do the work.",
];

/** The Pause's own words and the gentle reminders, taking turns. */
function reminderPool(pauseLines: string[]) {
  const own = pauseLines.filter((line) => line.trim());
  const pool: string[] = [];
  for (let index = 0; index < Math.max(own.length, REMINDERS.length); index++) {
    if (own[index]) pool.push(own[index]);
    if (REMINDERS[index]) pool.push(REMINDERS[index]);
  }
  return pool;
}

const RETURN = [
  "Begin to let your breath grow a little deeper.",
  "Wiggle your fingers and toes.",
  "Notice the room around you, the sounds beyond this one.",
  "When you're ready, gently open your eyes.",
];

/** What's said aloud at each breath (lib/voice-guidance.ts speaks the first breaths of a round). */
export const BREATH_WORDS = { in: "Breathe in", out: "Breathe out" } as const;

/** Every line the journey can show, for the spoken guidance (scripts/make-voice-guidance.ts). */
export const JOURNEY_LINES: string[] = [
  ...ARRIVE,
  ...SOFTEN,
  ...NOTICE,
  ...ROUNDS.map((round) => round.intro),
  ...REMINDERS,
  ...REST_LINES,
  ...RETURN,
  BREATH_WORDS.in,
  BREATH_WORDS.out,
];

const CUE_SECONDS = 8;
const REMINDER_SECONDS = 9;
const REST_LINE_SECONDS = 12;
const REST_QUIET_SECONDS = 14;

/**
 * Builds the journey for a Pause of this length. `restLines` are the Pause's
 * own words. `staysResting`: the guided start of a longer Pause, which ends
 * in quiet and stays there instead of coming back.
 */
export function buildJourney(totalSeconds: number, restLines: string[] = [], options: { staysResting?: boolean } = {}): JourneySegment[] {
  const total = Math.max(60, Math.floor(totalSeconds));
  const short = total < 300;
  const segments: JourneySegment[] = [];
  let t = 0;
  const cue = (stage: JourneyStage, text: string, seconds = CUE_SECONDS) => {
    segments.push({ stage, start: t, end: t + seconds, step: { kind: "cue", text } });
    t += seconds;
  };
  // Reminders come about once a minute: after each stage and between rounds.
  const pool = reminderPool(restLines);
  let next = 0;
  const takeReminder = () => pool[next++ % pool.length];
  const remind = (stage: JourneyStage) => {
    segments.push({ stage, start: t, end: t + REMINDER_SECONDS, step: { kind: "reminder", text: takeReminder() } });
    t += REMINDER_SECONDS;
  };

  const arrive = short ? ARRIVE.slice(0, 2).concat(ARRIVE[3]) : ARRIVE;
  const soften = short ? SOFTEN_SHORT : SOFTEN;
  const notice = short ? NOTICE.slice(0, 2) : NOTICE;
  const returnLines = options.staysResting ? [] : short ? [RETURN[0], RETURN[2], RETURN[3]] : RETURN;
  const returnSeconds = returnLines.length * CUE_SECONDS;

  for (const line of arrive) cue("arrive", line);
  remind("arrive");
  for (const line of soften) cue("soften", line, 9);
  remind("soften");
  for (const line of notice) cue("notice", line);

  // Breathing rounds take what's left after a fair share for resting.
  const middle = total - t - returnSeconds;
  const breatheBudget = short ? middle * 0.7 : middle * 0.55;
  const breatheEnd = t + breatheBudget;
  for (const [index, round] of ROUNDS.entries()) {
    const cycle = round.inhale + round.exhale;
    const isLast = index === ROUNDS.length - 1;
    const room = breatheEnd - t - 6;
    if (room < cycle * 2) break;
    // The last round stretches to fill the breathing time; the others keep their count.
    const breaths = isLast ? Math.max(2, Math.floor(room / cycle)) : Math.min(round.breaths, Math.floor(room / cycle));
    cue("breathe", round.intro, 6);
    for (let breath = 1; breath <= breaths; breath++) {
      segments.push({ stage: "breathe", start: t, end: t + round.inhale, step: { kind: "in", seconds: round.inhale, breath, of: breaths } });
      t += round.inhale;
      segments.push({ stage: "breathe", start: t, end: t + round.exhale, step: { kind: "out", seconds: round.exhale, breath, of: breaths } });
      t += round.exhale;
    }
    remind("breathe");
  }

  // Rest: the Pause's own words, each followed by quiet, until it's time to come back.
  const restEnd = total - returnSeconds;
  // Rest carries on through the same reminders, with a few lines of its own.
  let restIndex = 0;
  while (t < restEnd) {
    const text = restIndex % 3 === 1 ? REST_LINES[Math.floor(restIndex / 3) % REST_LINES.length] : takeReminder();
    restIndex += 1;
    const lineEnd = Math.min(restEnd, t + REST_LINE_SECONDS);
    segments.push({ stage: "rest", start: t, end: lineEnd, step: { kind: "reminder", text } });
    t = lineEnd;
    if (t >= restEnd) break;
    const quietEnd = Math.min(restEnd, t + REST_QUIET_SECONDS);
    segments.push({ stage: "rest", start: t, end: quietEnd, step: { kind: "quiet" } });
    t = quietEnd;
  }

  for (const line of returnLines) cue("return", line);
  if (options.staysResting) segments.push({ stage: "rest", start: t, end: Infinity, step: { kind: "quiet" } });
  return segments;
}

/** Where the journey is at this moment. Past the end, it stays on the last step. */
export function journeyAt(journey: JourneySegment[], elapsedSeconds: number) {
  const at = Math.max(0, elapsedSeconds);
  const segment = journey.find((item) => at >= item.start && at < item.end) ?? journey[journey.length - 1];
  return { ...segment, stageIndex: STAGES.findIndex((stage) => stage.id === segment.stage) };
}

/** The guided voice speaks the first this many breaths of each round, then lets you breathe on your own. */
export const SPOKEN_BREATHS = 2;

/**
 * What the guided voice says, and when (founder, 23 Dec 2026): every line
 * of the guide as it appears, and "Breathe in", "Breathe out" for the first
 * breaths of each round, so the Pause can be followed with eyes closed.
 */
export function journeySchedule(journey: JourneySegment[]): Array<{ at: number; text: string }> {
  const lines: Array<{ at: number; text: string }> = [];
  for (const segment of journey) {
    const { step } = segment;
    if (step.kind === "cue" || step.kind === "reminder") lines.push({ at: segment.start, text: step.text });
    else if ((step.kind === "in" || step.kind === "out") && step.breath <= SPOKEN_BREATHS) lines.push({ at: segment.start, text: BREATH_WORDS[step.kind] });
  }
  return lines;
}
