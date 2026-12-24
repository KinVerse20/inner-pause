// How long a Pause plays (founder, 18 Dec 2026; 5 minutes added 23 Dec):
// 5 minutes, 10 minutes, 30 minutes, an hour, or until you stop it. A timed Pause shares its length evenly
// between its chakras, each once. "Until I stop" gives each 5 minutes and
// goes round again. Practice and Moments keep the length they're made for.
//
// Pure, so it's tested without a player (tests/play-for.test.mjs).

import type { PauseStop } from "@inner-pause/shared";

export type PlayFor = 300 | 600 | 1800 | 3600 | "open";

export const PLAY_FOR_OPTIONS: Array<{ id: PlayFor; label: string }> = [
  { id: 300, label: "5 min" },
  { id: 600, label: "10 min" },
  { id: 1800, label: "30 min" },
  { id: 3600, label: "1 hour" },
  { id: "open", label: "Until I stop" },
];

/** What plays without the Pass, and the guided part of a longer Pause. */
export const SHORT_PLAY_SECONDS = 600;
/** Each chakra's turn when a Pause plays until it's stopped. */
export const OPEN_STOP_SECONDS = 300;

/** Lengths that play without the Pass (10 minutes or less). */
export const isShortPlay = (playFor: PlayFor) => playFor !== "open" && playFor <= SHORT_PLAY_SECONDS;

export interface Timing {
  durationSeconds: number;
  playFor?: PlayFor;
  blocks?: PauseStop[];
  /** Playing until stopped: the chakra whose turn began at `elapsed` (the rest follow from there). */
  openFrom?: { elapsed: number; index: number };
}

/** Which remembered choice a Pause uses. Null: its length is fixed. */
export type PlayForSlot = "sleep" | "wellbeing" | "other";

/** 5 minutes for every Pause until they choose another length (founder, 23 Dec 2026). */
export const DEFAULT_PLAY_FOR: Record<PlayForSlot, PlayFor> = { sleep: 300, wellbeing: 300, other: 300 };

export function playForSlot(pause: { pauseType: string; outcomeId?: string; blocks?: unknown[] }): PlayForSlot | null {
  if (pause.pauseType === "center-pause") return (pause.blocks?.length ?? 0) > 1 ? "wellbeing" : null;
  if (pause.pauseType !== "right-now") return null;
  return pause.outcomeId === "sleep" ? "sleep" : "other";
}

export const isOpen = (pause: Timing) => pause.playFor === "open";

/** The Pause's full length; Infinity when it plays until stopped. */
export const totalSeconds = (pause: Timing) => (isOpen(pause) ? Infinity : pause.durationSeconds);

/** The chakras sharing `total` evenly, in whole seconds; the last takes the remainder. */
export function splitEvenly(blocks: PauseStop[], total: number): PauseStop[] {
  const each = Math.floor(total / blocks.length);
  return blocks.map((block, index) => ({ ...block, seconds: index === blocks.length - 1 ? total - each * (blocks.length - 1) : each }));
}

/** The chakra playing at `elapsed`, when its turn began and how long it lasts. */
export function stopNow(pause: Timing, elapsed: number): { index: number; startsAt: number; seconds: number } | null {
  const blocks = pause.blocks;
  if (!blocks || blocks.length === 0) return null;
  if (isOpen(pause)) {
    const from = pause.openFrom ?? { elapsed: 0, index: 0 };
    const turns = Math.max(0, Math.floor((elapsed - from.elapsed) / OPEN_STOP_SECONDS));
    return { index: (from.index + turns) % blocks.length, startsAt: from.elapsed + turns * OPEN_STOP_SECONDS, seconds: OPEN_STOP_SECONDS };
  }
  let startsAt = 0;
  for (let index = 0; index < blocks.length; index++) {
    if (elapsed < startsAt + blocks[index].seconds || index === blocks.length - 1) return { index, startsAt, seconds: blocks[index].seconds };
    startsAt += blocks[index].seconds;
  }
  return null;
}

/** Whether `playFor` can still be chosen this far in (an hour can't become 10 minutes after 20). */
export function stillFits(playFor: PlayFor, elapsed: number) {
  return playFor === "open" || playFor - elapsed >= 60;
}

/**
 * The same Pause, playing for `playFor` in all. Already under way, it
 * carries on from the chakra it's at; the time left is shared between that
 * one and those still to come.
 */
export function withPlayFor<T extends Timing>(pause: T, playFor: PlayFor, elapsed = 0): T {
  const blocks = pause.blocks;
  const several = blocks && blocks.length > 1;
  const now = several ? stopNow(pause, elapsed) : null;
  if (playFor === "open") {
    return {
      ...pause,
      playFor,
      // Kept for what's written about the Pause until it's stopped (then its real length).
      durationSeconds: SHORT_PLAY_SECONDS,
      openFrom: { elapsed, index: now?.index ?? 0 },
      ...(several ? { blocks: blocks.map((block) => ({ ...block, seconds: OPEN_STOP_SECONDS })) } : {}),
    };
  }
  const next = { ...pause, playFor, durationSeconds: playFor, openFrom: undefined };
  if (!several || !now) return blocks?.length === 1 ? { ...next, blocks: splitEvenly(blocks, playFor) } : next;
  if (elapsed <= 0) return { ...next, blocks: splitEvenly(blocks, playFor) };
  // What's been: kept as it was, or (coming from "until I stop") folded into the turn playing now.
  const wasOpen = isOpen(pause);
  const startsAt = wasOpen ? 0 : now.startsAt;
  const left = blocks.length - now.index;
  const each = Math.floor((playFor - elapsed) / left);
  let used = startsAt;
  const retimed = blocks.map((block, index) => {
    if (index < now.index) return wasOpen ? { ...block, seconds: 0 } : block;
    const seconds = index === blocks.length - 1 ? playFor - used : index === now.index ? Math.floor(elapsed - startsAt) + each : each;
    used += seconds;
    return { ...block, seconds };
  });
  return { ...next, blocks: retimed };
}

/** "10 min", "1 hr", "8 hr 5 min". */
export function lengthLabel(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} hr${rest ? ` ${rest} min` : ""}`;
}
