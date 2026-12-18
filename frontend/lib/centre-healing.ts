import type { CardChakraId, PauseCategoryId } from "@inner-pause/shared";

// What each frequency works on, and how that helps, in one place: the player
// shows it while a centre plays, and Tell, the cards, Practice and the Guide
// say the same thing. Traditional associations in plain words
// (DESIGN_SYSTEM.md §14: calm, second person, no dashes, no claims of cure).

export interface CentreHealing {
  /** Short name: "Heart". */
  name: string;
  hz: number;
  /** What this centre works on: "Hurt, grief and loneliness". */
  healing: string;
  /** How it helps you, one sentence. */
  helps: string;
}

export const CENTRE_HEALING: Record<CardChakraId, CentreHealing> = {
  root: {
    name: "Root",
    hz: 396,
    healing: "Fear, worry and feeling unsafe",
    helps: "Helps you feel safe and steady again.",
  },
  sacral: {
    name: "Sacral",
    hz: 417,
    healing: "Stuck feelings, guilt and feeling nothing",
    helps: "Helps you let feelings out, so you feel lighter.",
  },
  "solar-plexus": {
    name: "Solar Plexus",
    hz: 528,
    healing: "Self doubt, stress and feeling weak",
    helps: "Helps you feel strong and confident.",
  },
  heart: {
    name: "Heart",
    hz: 639,
    healing: "Hurt, sadness and loneliness",
    helps: "Helps your heart feel lighter, and helps you be kind to yourself.",
  },
  throat: {
    name: "Throat",
    hz: 741,
    healing: "Anger, and things you could not say",
    helps: "Helps you say what you feel, calmly.",
  },
  "third-eye": {
    name: "Third Eye",
    hz: 852,
    healing: "Thinking too much",
    helps: "Helps your mind become quiet, so you can think clearly.",
  },
  crown: {
    name: "Crown",
    hz: 963,
    healing: "Feeling lost, restless or alone",
    helps: "Helps you feel peaceful and let the day go.",
  },
};

export function centreHealing(chakraId: string | undefined | null): CentreHealing | undefined {
  return chakraId ? CENTRE_HEALING[chakraId as CardChakraId] : undefined;
}

// The six Home cards: when to reach for each, and how to use it. Shown on
// the card's "Get comfortable" screen, so a first time listener knows what
// to do before anything plays.
export interface CardUse {
  /** When this Pause is for. */
  when: string;
  /** How to listen. */
  how: string;
}

export const CARD_USE: Record<PauseCategoryId, CardUse> = {
  sleep: {
    when: "At night, if you cannot fall asleep.",
    how: "Lie down, keep the volume low and let it play.",
  },
  reset: {
    when: "After a hard day, for a fresh start.",
    how: "Sit or stand still. Breathe slowly with the circle.",
  },
  focus: {
    when: "Before work or study, if you cannot focus.",
    how: "Sit straight, press play and keep your phone face down.",
  },
  confidence: {
    when: "Before an interview, a presentation or a hard talk.",
    how: "Sit straight and breathe slowly while it plays.",
  },
  calm: {
    when: "Any time you feel worried or tense.",
    how: "Sit in a quiet place. Close your eyes and breathe out slowly.",
  },
  release: {
    when: "If something is hurting you and you want to let it go.",
    how: "Breathe out through your mouth and relax your shoulders.",
  },
};

/** The Pause for Overall Wellbeing, in one line: its first screen and the Guide say this. */
export const ALL_CENTRES_SUMMARY =
  "Music for all seven chakras, one after another, from Root to Crown. It helps your whole body and mind feel calm and balanced.";
