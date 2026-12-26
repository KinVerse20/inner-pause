import type { BigMomentMode } from "@/lib/big-moment-engine";
import type { PauseCategoryId } from "@/lib/pause-categories";
import type { BuiltInSkillId } from "@inner-pause/shared";

// The shared session-aware content layer (docs/PRODUCT_FLOW.md §7): one
// content model reused by Right Now, the Ground Pause, Big Moments, and
// Practice — never a second content system, never a quote feed, never a
// gratitude or reminder module. Content is sparse, pre-authored, and
// deterministic; the only thing composers vary is which small set of
// authored lines applies to their context (docs/PRODUCT_FLOW.md §7's four
// roles plus gentle reminders).

export type PlaybackCueKind = "guidance" | "quote" | "chakra" | "gratitude" | "reminder";

export interface PlaybackCue {
  kind: PlaybackCueKind;
  /** One line normally; chakra cues may use two (label + short detail). */
  lines: string[];
}

// Themes are keyed by the same ids already used for Right Now outcomes and
// Practice skills — "confidence" deliberately means the same thing in both,
// since they're thematically identical (§7: "reuse... rather than a
// separate content system per surface").
export type ThemeId = PauseCategoryId | Exclude<BuiltInSkillId, "confidence">;

// Two short guidance lines per theme: an opening tone and a closing tone.
// Tone only, not a locked script (docs/PRODUCT_FLOW.md §7) — small and
// deliberately not exhaustive ("do not build a large content library").
const THEME_GUIDANCE: Record<ThemeId, [string, string]> = {
  sleep: ["Let the day go quiet now.", "There's nowhere else you need to be."],
  reset: ["Nothing needs to be solved right now.", "Let your mind rest for a while."],
  focus: ["One thing at a time is enough.", "Everything else can wait."],
  confidence: ["You don't need the perfect answer.", "You are more capable than you think."],
  calm: ["Nothing needs fixing right now.", "Let your breath slow down by itself."],
  release: ["Notice what you're holding on to.", "You can let it go, a little at a time."],
  "self-trust": ["You know more than you think.", "You can trust your own judgment."],
  uncertainty: ["You don't need to see the whole path to take the next step.", "Not knowing yet is okay."],
  "emotional-regulation": ["This feeling can pass through you.", "You can feel this and still stay steady."],
  "letting-go": ["You can set this down for now.", "Holding on tighter won't make it lighter."],
  presence: ["Right now, nothing else is asked of you.", "Just be here, as you are."],
  "self-compassion": ["Be gentle with yourself right now.", "You don't have to earn rest or kindness."],
};

// One short, original contextual line per theme (docs/PRODUCT_FLOW.md §7's
// second role) — never a quote feed, shown only when it's this session's
// selected theme.
const THEME_QUOTES: Record<ThemeId, string> = {
  sleep: "Rest doesn't have to be earned.",
  reset: "You can always start again.",
  focus: "Clear thinking comes when you slow down.",
  confidence: "You can feel unsure and still speak up.",
  calm: "You can feel calmer before you have all the answers.",
  release: "What you're carrying can get lighter.",
  "self-trust": "You don't need anyone's permission to trust yourself.",
  uncertainty: "Some things only become clear once you start.",
  "emotional-regulation": "Strong feelings are signals, not orders.",
  "letting-go": "You don't have to take everything with you.",
  presence: "For now, let go of yesterday and tomorrow.",
  "self-compassion": "Be as kind to yourself as you are to others.",
};

// Themes where an appreciation cue genuinely fits the emotional register —
// role 4 is "occasional... only where contextually appropriate"
// (docs/PRODUCT_FLOW.md §7), not universal. Sleep/focus/confidence stay
// guidance-and-quote only; the more reflective themes occasionally include one.
const GRATITUDE_ELIGIBLE_THEMES: ThemeId[] = ["reset", "calm", "release", "presence", "letting-go", "self-compassion"];

const GRATITUDE_CUES = [
  "What felt good today?",
  "What's one thing you're glad happened?",
  "Notice something you usually overlook.",
] as const;

// Very low frequency by design (docs/PRODUCT_FLOW.md §7 role 5) — never
// guilt-based, never toxic positivity, never telling the user how to feel.
const GENTLE_REMINDERS = [
  "Take your time.",
  "It's okay to pause.",
  "You don't have to figure everything out right now.",
  "You can come back to this when you're ready.",
  "Let today be enough for today.",
] as const;

const BIG_MOMENT_GUIDANCE: Record<BigMomentMode, [string, string]> = {
  before: ["Whatever happens next, you can handle it.", "You don't need to be perfect. Just be there."],
  during: ["Stay with yourself.", "This will pass."],
  after: ["It's over now.", "Let your body know it can relax now."],
};

function hashString(input: string): number {
  let hash = 0;
  for (let index = 0; index < input.length; index += 1) {
    hash = (hash * 31 + input.charCodeAt(index)) >>> 0;
  }
  return hash;
}

// Deterministic, not random and not AI: the same seed always produces the
// same pick, so a specific theme's gratitude line is stable and testable,
// while different themes/modes naturally land on different lines.
function pickDeterministic<T>(items: readonly T[], seed: string): T {
  return items[hashString(seed) % items.length];
}

// Content role 3 (docs/PRODUCT_FLOW.md §7): derived entirely from data the
// composer already has (chakraName/frequencyLabel), not a separately
// authored bank — one compact line, the same information the player used
// to show permanently in its header, now surfaced only occasionally.
export function buildChakraCue(chakraName: string, frequencyLabel: string): PlaybackCue {
  return { kind: "chakra", lines: [`${chakraName.replace(" Chakra", "")} · ${frequencyLabel}`] };
}

function gratitudeCueFor(theme: ThemeId): PlaybackCue | null {
  if (!GRATITUDE_ELIGIBLE_THEMES.includes(theme)) return null;
  return { kind: "gratitude", lines: [pickDeterministic(GRATITUDE_CUES, `gratitude:${theme}`)] };
}

// Right Now / Practice cue sequence: opening guidance, then either the
// theme's contextual line or (only for eligible themes) an appreciation
// cue, then an occasional chakra cue, closing on guidance so the Pause
// Player's closing beat (which reuses the last cue) always reads as
// guidance, never as a bare chakra label.
export function buildThemePlaybackCues(theme: ThemeId, chakraName: string, frequencyLabel: string): PlaybackCue[] {
  const [opening, closing] = THEME_GUIDANCE[theme];
  const secondSlot = gratitudeCueFor(theme) ?? { kind: "quote" as const, lines: [THEME_QUOTES[theme]] };
  return [
    { kind: "guidance", lines: [opening] },
    secondSlot,
    buildChakraCue(chakraName, frequencyLabel),
    { kind: "guidance", lines: [closing] },
  ];
}

// Used for admin-created cards that don't author their own lines — calm,
// outcome-neutral guidance that suits any Pause.
export const GENERIC_GUIDANCE_LINES = ["Let your breathing lead.", "Nothing needs to be solved right now.", "Take one last slow breath."];

// Admin-authored cards (/admin → Cards): their own guidance lines, in
// order, with the chakra cue placed before the last line so the Pause
// still closes on guidance, never on a bare chakra label.
export function buildGuidanceLinePlaybackCues(lines: string[], chakraName: string, frequencyLabel: string): PlaybackCue[] {
  const guidance: PlaybackCue[] = lines.map((line) => ({ kind: "guidance", lines: [line] }));
  if (guidance.length < 2) return [...guidance, buildChakraCue(chakraName, frequencyLabel)];
  return [...guidance.slice(0, -1), buildChakraCue(chakraName, frequencyLabel), guidance[guidance.length - 1]];
}

// Big Moments — Before/After: same shape as the theme sequence above, but
// mode-toned rather than outcome-toned, matching §12/§14's distinct copy
// from Right Now. During (§13) is near-zero friction by rule: a single
// steadying line, no chakra cue, no rotation.
const DURING_MIDDLE = "Feel your feet on the ground. You're here.";
const GROUND_LINES = ["Notice your breath.", "Let your shoulders soften.", "Take one last slow breath."] as const;

/** Every line a Pause's own words can be, for the spoken guidance (scripts/make-voice-guidance.ts). */
// Daily routines (26 Dec 2026, lib/routines.ts): each routine's own words,
// spoken between the shared calm lines.
export const ROUTINE_GUIDANCE = {
  morning: ["Think of one small thing you would like from today. Hold it gently.", "Breathe in fresh air. Let your body wake up slowly."],
  afternoon: ["Let go of the morning. Breathe out slowly, and soften your face."],
  evening: ["Let today go, one breath at a time. There is nothing more to do tonight.", "Feel your body grow heavy and warm. You can rest now."],
} as const;

export const PAUSE_LINES: string[] = [
  ...Object.values(THEME_GUIDANCE).flat(),
  ...Object.values(THEME_QUOTES),
  ...GRATITUDE_CUES,
  ...GENTLE_REMINDERS,
  ...Object.values(BIG_MOMENT_GUIDANCE).flat(),
  ...GENERIC_GUIDANCE_LINES,
  DURING_MIDDLE,
  ...GROUND_LINES,
  ...Object.values(ROUTINE_GUIDANCE).flat(),
];

export function buildBigMomentPlaybackCues(mode: BigMomentMode, chakraName: string, frequencyLabel: string): PlaybackCue[] {
  const [opening, closing] = BIG_MOMENT_GUIDANCE[mode];
  if (mode === "during") {
    // Three minutes now, so a middle beat to come back to the body.
    return [{ kind: "guidance", lines: [opening] }, { kind: "guidance", lines: [DURING_MIDDLE] }, { kind: "guidance", lines: [closing] }];
  }
  // "release" is always gratitude-eligible (see GRATITUDE_ELIGIBLE_THEMES),
  // so After always gets one reflective beat plus the chakra cue; Before
  // gets just the chakra cue.
  const middle: PlaybackCue[] =
    mode === "after"
      ? [gratitudeCueFor("release") as PlaybackCue, buildChakraCue(chakraName, frequencyLabel)]
      : [buildChakraCue(chakraName, frequencyLabel)];
  return [{ kind: "guidance", lines: [opening] }, ...middle, { kind: "guidance", lines: [closing] }];
}

// The Ground Pause: immersive and brief by design (§7), so no chakra cue
// and no gratitude — just breath-focused guidance, closing on a gentle
// reminder on a small, deterministic minority of days rather than never or
// always (§7 role 5's "very low frequency," not zero and not constant).
export function buildGroundPlaybackCues(dayOfMonth: number): PlaybackCue[] {
  const closing: PlaybackCue =
    dayOfMonth % 5 === 0
      ? { kind: "reminder", lines: [pickDeterministic(GENTLE_REMINDERS, `ground:${dayOfMonth}`)] }
      : { kind: "guidance", lines: [GROUND_LINES[2]] };
  return [
    { kind: "guidance", lines: [GROUND_LINES[0]] },
    { kind: "guidance", lines: [GROUND_LINES[1]] },
    closing,
  ];
}
