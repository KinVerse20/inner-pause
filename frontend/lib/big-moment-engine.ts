import type { BigMomentMode } from "@inner-pause/shared";
import { composeRightNowPause, type PauseDefinition } from "@/lib/pause-engine";
import type { PauseCategoryId } from "@/lib/pause-categories";
import { buildBigMomentPlaybackCues } from "@/lib/session-content";

// Big Moments compose by reusing composeRightNowPause's chakra/frequency/
// audio selection for a category — the actual sound framework mapping is
// never re-invented here (docs/TECHNICAL_ARCHITECTURE.md §5's "reusing this
// same PauseDefinition shape") — and overriding only the mode-specific
// fields (title, duration, Arrive rule) per docs/PRODUCT_FLOW.md §12-§14.
export type { BigMomentMode };

export interface SituationOption {
  id: string;
  label: string;
  /** One calm line on what this Pause helps with. */
  subtitle?: string;
  categoryId: PauseCategoryId;
}

// Mode-specific situations. The first five per mode are the compact,
// immediately-understandable set shown by default (docs/PRODUCT_FLOW.md
// §11); the rest appear behind "More moments" (progressive disclosure).
// Wording and breadth come from Kinverse's ready-made moments
// (lib/phase-one-data.ts on feature/practice-guided-breathing-mindspace);
// each maps to one of our six Right Now categories by its emotions, so the
// sound framework is unchanged. Ids already stored on Moment records keep
// their meaning.
const SITUATIONS: Record<BigMomentMode, SituationOption[]> = {
  before: [
    { id: "interview", label: "Interview or presentation", subtitle: "Go in calm and confident", categoryId: "confidence" },
    { id: "difficult-conversation", label: "A difficult conversation", subtitle: "Stay calm and speak clearly", categoryId: "calm" },
    { id: "big-event", label: "A big event", subtitle: "Feel steady before it begins", categoryId: "confidence" },
    { id: "exam", label: "Exam or important test", subtitle: "Feel less pressure and focus", categoryId: "focus" },
    { id: "big-decision", label: "A big decision", subtitle: "Think clearly", categoryId: "focus" },
    { id: "future-worry", label: "Anxious about the future", subtitle: "Come back to today", categoryId: "calm" },
    { id: "first-day", label: "A first day", subtitle: "Start something new calmly", categoryId: "confidence" },
    { id: "appointment", label: "An important appointment", subtitle: "Feel calm before it", categoryId: "calm" },
    { id: "performance", label: "A performance", subtitle: "Feel ready", categoryId: "confidence" },
    { id: "meeting-people", label: "Meeting new people", subtitle: "Feel relaxed and open", categoryId: "confidence" },
    { id: "travel-change", label: "Travel or a new place", subtitle: "Feel calm in a new place", categoryId: "calm" },
    { id: "sleep-before-event", label: "Sleep before an important day", subtitle: "Stop thinking about tomorrow", categoryId: "sleep" },
    { id: "something-else", label: "Something else", subtitle: "Get ready, whatever it is", categoryId: "confidence" },
  ],
  during: [
    { id: "feeling-overwhelmed", label: "Everything feels too much", subtitle: "Slow down", categoryId: "reset" },
    { id: "difficult-conversation", label: "In the middle of an argument", subtitle: "Pause before you reply", categoryId: "calm" },
    { id: "racing-mind", label: "My mind won't stop", subtitle: "Slow your thoughts", categoryId: "calm" },
    { id: "important-meeting", label: "An important meeting", subtitle: "Stay calm and focused", categoryId: "focus" },
    { id: "anger-now", label: "Anger is rising", subtitle: "Cool down before you act", categoryId: "calm" },
    { id: "work-overwhelm", label: "Overwhelmed at work", subtitle: "Find the next small step", categoryId: "reset" },
    { id: "cannot-focus", label: "Unable to focus", subtitle: "Come back to one thing", categoryId: "focus" },
    { id: "lonely-now", label: "Feeling alone", subtitle: "Feel less alone", categoryId: "calm" },
    { id: "rejected-now", label: "Feeling rejected", subtitle: "Feel a little lighter", categoryId: "release" },
    { id: "confidence-now", label: "Confidence has dropped", subtitle: "Feel strong again", categoryId: "confidence" },
    { id: "unsettled-now", label: "Feeling unsettled", subtitle: "Feel steady again", categoryId: "calm" },
    { id: "grief-now", label: "A wave of grief", subtitle: "It is okay to feel sad", categoryId: "release" },
    { id: "cannot-speak", label: "Unable to speak up", subtitle: "Find your words slowly", categoryId: "confidence" },
    { id: "waiting-for-something", label: "Waiting for something", subtitle: "Make waiting easier", categoryId: "calm" },
    { id: "something-else", label: "Something else", subtitle: "Stay calm, whatever it is", categoryId: "calm" },
  ],
  after: [
    { id: "argument", label: "Just had a fight", subtitle: "Calm down before you decide", categoryId: "release" },
    { id: "something-went-wrong", label: "Something did not work out", subtitle: "Believe in yourself again", categoryId: "reset" },
    { id: "result-rejection", label: "Experienced rejection", subtitle: "Be kind to yourself", categoryId: "release" },
    { id: "made-mistake", label: "Made a mistake", subtitle: "One mistake is not who you are", categoryId: "reset" },
    { id: "bad-news", label: "Received difficult news", subtitle: "Take time to feel it", categoryId: "calm" },
    { id: "difficult-conversation", label: "A conversation went badly", subtitle: "Let go of what you could not say", categoryId: "release" },
    { id: "embarrassed", label: "Feeling embarrassed", subtitle: "It will feel smaller soon", categoryId: "release" },
    { id: "loss", label: "Experienced a loss", subtitle: "Take your time to heal", categoryId: "release" },
    { id: "betrayal", label: "Trust was broken", subtitle: "You do not have to carry it alone", categoryId: "release" },
    { id: "something-else", label: "Something else", subtitle: "Feel like yourself again", categoryId: "release" },
  ],
};

/** How many situations a mode shows before "More moments". */
export const SITUATIONS_SHOWN_FIRST = 5;

// Fallback category when no situation is selected at all (Skip) — still a
// deterministic default per mode, never AI-chosen (docs/PRODUCT_FLOW.md §7).
const DEFAULT_CATEGORY: Record<BigMomentMode, PauseCategoryId> = {
  before: "confidence",
  during: "calm",
  after: "release",
};

// docs/PRODUCT_FLOW.md §12-§14 duration ranges — one concrete default per
// mode, same "app chooses, never asks" rule as Right Now.
// Founder's call, 16 Dec 2026: Happening now 3 minutes (enough to step away
// and slow down), Coming up 5 (fits the wait before it), Just happened 7
// (coming down takes longer). Anyone needing longer gets "5 more minutes" at
// the end (MOMENT_EXTRA_SECONDS).
export const MODE_DURATION_SECONDS: Record<BigMomentMode, number> = {
  before: 5 * 60,
  during: 3 * 60,
  after: 7 * 60,
};

/** "5 more minutes" at the end of a Moment's Pause. */
export const MOMENT_EXTRA_SECONDS = 5 * 60;

// docs/PRODUCT_FLOW.md §13: "During skips Arrive by rule." Now every Moment
// starts at once: the sound and clock run from the first tap.
// Coming up and Just happened offer letting it out inside the running
// Pause (components/let-it-out.tsx), never as a step before it.
const MODE_REQUIRES_ARRIVE: Record<BigMomentMode, boolean> = {
  before: false,
  during: false,
  after: false,
};

const MODE_TITLE: Record<BigMomentMode, string> = {
  before: "Get Ready",
  during: "Stay Steady",
  after: "Come Back to Yourself",
};

export function getSituationOptions(mode: BigMomentMode): SituationOption[] {
  return SITUATIONS[mode];
}

export function findSituation(mode: BigMomentMode, situationId: string): SituationOption | undefined {
  return SITUATIONS[mode].find((option) => option.id === situationId);
}

export function composeBigMomentPause(
  mode: BigMomentMode,
  options: { situationId?: string | null; categoryId?: PauseCategoryId } = {},
): PauseDefinition {
  const situation = options.situationId ? findSituation(mode, options.situationId) : undefined;
  const categoryId = options.categoryId ?? situation?.categoryId ?? DEFAULT_CATEGORY[mode];
  const base = composeRightNowPause(categoryId);
  // Centered dot, never a dash, in user-facing copy (DESIGN_SYSTEM.md §14).
  const title = situation && situation.id !== "something-else" ? `${situation.label} · ${MODE_TITLE[mode]}` : MODE_TITLE[mode];
  const requiresArrive = MODE_REQUIRES_ARRIVE[mode];

  return {
    ...base,
    pauseType: "big-moment",
    momentMode: mode,
    outcomeId: undefined,
    title,
    durationSeconds: MODE_DURATION_SECONDS[mode],
    requiresArrive,
    // No Arrive and no transition copy: an empty array makes the player's
    // transition advance immediately rather than waiting out the Ground
    // Pause's brief "Get comfortable" (§13: near-zero friction).
    arrivalGuidance: requiresArrive ? base.arrivalGuidance : [],
    // Mode-toned playback content (docs/PRODUCT_FLOW.md §7), not the
    // underlying Right Now category's cues — Before/During/After each have
    // their own duration and emotional job, so their cues do too.
    playbackCues: buildBigMomentPlaybackCues(mode, base.chakraName, base.frequencyLabel),
  };
}
