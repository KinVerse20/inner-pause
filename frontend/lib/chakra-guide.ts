import type { ChakraId } from "@/lib/types";

// The seven energy centres: a reading space for people who want to know
// more. Knowledge drawn from Kinverse's chakra guide
// (feature/practice-guided-breathing-mindspace), rewritten in our voice
// (DESIGN_SYSTEM.md §14: human, calm, plain, second person, no dashes, no
// jargon left unexplained). Always optional; chakra information supports
// the Pause, it never becomes it (DESIGN_SYSTEM.md §9).

export interface ChakraGuideEntry {
  id: ChakraId;
  /** Display name, e.g. "Heart". */
  name: string;
  /** Our own association line (data/chakras.ts "meaning"). */
  theme: string;
  /** Traditional color, used only as a small accent and a soft wash. */
  color: string;
  frequencyHz: number;
  about: string;
  off: string;
  pause: string;
}

export const CHAKRA_GUIDE: ChakraGuideEntry[] = [
  {
    id: "crown",
    name: "Crown",
    theme: "Peace and feeling present",
    color: "#8d64bd",
    frequencyHz: 963,
    about: "The crown is about peace. It is about feeling part of something bigger than yourself.",
    off: "You may feel lost, or not sure what you want in life.",
    pause: "Sleep Pauses use 963 Hz, a high, soft tone that helps you let go of the day.",
  },
  {
    id: "third-eye",
    name: "Third eye",
    theme: "Clear thinking and trusting yourself",
    color: "#6665bd",
    frequencyHz: 852,
    about: "The third eye is about seeing things clearly and trusting yourself.",
    off: "You may think the same thing again and again, or find it hard to decide.",
    pause: "852 Hz linked to the third eye and clarity. Focus Pauses use it.",
  },
  {
    id: "throat",
    name: "Throat",
    theme: "Speaking and being honest",
    color: "#4499c7",
    frequencyHz: 741,
    about: "The throat is about your voice. It is about saying what you feel and being heard.",
    off: "You may find it hard to speak, or say things in anger.",
    pause: "A Pause at 741 Hz helps you speak calmly.",
  },
  {
    id: "heart",
    name: "Heart",
    theme: "Love, kindness and balance",
    color: "#4eaa75",
    frequencyHz: 639,
    about: "The heart is about love. It is about being kind to others and to yourself.",
    off: "You may feel lonely, or sad about something you lost.",
    pause: "Calm Pauses use 639 Hz, a warm tone that helps you relax.",
  },
  {
    id: "solar-plexus",
    name: "Solar plexus",
    theme: "Confidence and strength",
    color: "#d4a128",
    frequencyHz: 528,
    about: "The solar plexus is about inner strength. It is about believing in yourself and making your own choices.",
    off: "You may doubt yourself, and small things may feel like too much.",
    pause: "Confidence Pauses use 528 Hz to help you feel strong.",
  },
  {
    id: "sacral",
    name: "Sacral",
    theme: "Feelings and creativity",
    color: "#d7823d",
    frequencyHz: 417,
    about: "The sacral is about your feelings. It is about letting them out and being open to change.",
    off: "Your feelings may seem stuck, or you may feel nothing at all.",
    pause: "Release Pauses use 417 Hz to help you let go.",
  },
  {
    id: "root",
    name: "Root",
    theme: "Feeling safe and steady",
    color: "#c45b5b",
    frequencyHz: 396,
    about: "The root is about feeling safe and steady, with your feet on the ground.",
    off: "Life may feel too fast, and you may not feel safe.",
    pause: "396 Hz linked to the root and feeling steady. Reset Pauses use it, and the Pause for Overall Wellbeing starts here too.",
  },
];

export function findChakra(id: string | null | undefined): ChakraGuideEntry | undefined {
  return CHAKRA_GUIDE.find((entry) => entry.id === id);
}

/** "Heart Chakra" / "Heart chakra" / "Heart" → "heart". */
export function chakraIdFromName(name: string | null | undefined): ChakraId | undefined {
  if (!name) return undefined;
  const short = name.replace(/\s*chakra$/i, "").trim().toLowerCase();
  return CHAKRA_GUIDE.find((entry) => entry.name.toLowerCase() === short)?.id;
}

export const CHAKRA_INTRO =
  "In old traditions, the body has seven chakras, or energy centres. Each one is linked to a feeling and a sound frequency. Every Pause uses one of them.";

export const CHAKRA_NOTE = "These are old, traditional ideas. Inner Pause is not medical care.";
