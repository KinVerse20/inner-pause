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
    helps: "Brings you back into your body, so you feel steady and safe again.",
  },
  sacral: {
    name: "Sacral",
    hz: 417,
    healing: "Stuck feelings, guilt and numbness",
    helps: "Lets your feelings move again, so you feel more alive and open.",
  },
  "solar-plexus": {
    name: "Solar Plexus",
    hz: 528,
    healing: "Self doubt, overwhelm and feeling powerless",
    helps: "Rebuilds your inner strength, so you can act with confidence.",
  },
  heart: {
    name: "Heart",
    hz: 639,
    healing: "Hurt, grief and loneliness",
    helps: "Softens what feels heavy, so you can be kind to yourself and feel connected.",
  },
  throat: {
    name: "Throat",
    hz: 741,
    healing: "Frustration, anger and words held back",
    helps: "Clears what you've been holding in, so you can speak and listen with ease.",
  },
  "third-eye": {
    name: "Third Eye",
    hz: 852,
    healing: "Overthinking and a racing mind",
    helps: "Quiets the mental noise, so you can see clearly and trust yourself.",
  },
  crown: {
    name: "Crown",
    hz: 963,
    healing: "Feeling lost, restless or disconnected",
    helps: "Opens a sense of space and peace, so you can let the day go.",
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
    when: "For when your mind won't switch off at night.",
    how: "Lie down, lower the volume and let it play to the end. It fades out slowly, so it won't wake you.",
  },
  reset: {
    when: "For a fresh start after a hard moment, a long meeting or a bad morning.",
    how: "Sit or stand still, feel your feet on the ground and breathe with the circle.",
  },
  focus: {
    when: "For before work or study, when your thoughts keep jumping around.",
    how: "Sit upright, put your phone face down after you press play and follow your breath.",
  },
  confidence: {
    when: "For before an interview, a presentation or a hard conversation.",
    how: "Sit tall, shoulders back, and breathe slowly into your belly as it plays.",
  },
  calm: {
    when: "For when you feel tense, anxious or on edge.",
    how: "Find a quiet spot, close your eyes if you can and let your out breath be longer than your in breath.",
  },
  release: {
    when: "For when something is weighing on you and you want to let it go.",
    how: "Breathe out through your mouth and let your shoulders drop each time you breathe out.",
  },
};

/** The all centres Pause, in one line: the bar's Pause button and the Guide say this. */
export const ALL_CENTRES_SUMMARY =
  "A Pause for all seven centres, root to crown, one minute each. It works through fear, stuck feelings, self doubt, hurt, words held back, overthinking and restlessness, one after another, so you finish feeling balanced from head to toe.";
