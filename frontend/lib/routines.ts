"use client";

import type { PauseCategoryId } from "@/lib/pause-categories";
import { composeRightNowPause, type PauseDefinition } from "@/lib/pause-engine";
import { buildChakraCue, ROUTINE_GUIDANCE } from "@/lib/session-content";
import { findBuiltInSound, soundUrlFor, type BuiltInSoundId } from "@/lib/sound-library";
import { isRoutineId, type RoutineId } from "@/lib/routine-ids";

export { isRoutineId, type RoutineId };

// Daily routines (founder, 26 Dec 2026): a morning, afternoon and evening
// Pause, each at a time the person picks on Home. The server sends a
// notification at that time (backend/src/reminders.ts routineMessage), and
// a tap opens /routine/<id>, which makes the Pause fresh and opens it at
// "Start" (a phone only plays sound after a tap). Each keeps its own length:
// short in the afternoon, longest at night. The length isn't shown anywhere.

export interface Routine {
  id: RoutineId;
  /** On Home: "Morning". */
  label: string;
  /** The Pause's name: "Clear start". */
  name: string;
  /** What it does, one line. */
  line: string;
  defaultTime: string;
  seconds: number;
  sound: BuiltInSoundId;
  /** The Home card whose centre and frequency it uses. */
  card: PauseCategoryId;
  arrival: [string, string];
}

export const ROUTINES: Routine[] = [
  {
    id: "morning",
    label: "Morning",
    name: "Clear start",
    line: "Singing bowls and a clear mind for the day ahead.",
    defaultTime: "07:30",
    seconds: 5 * 60,
    sound: "singing-bowls",
    card: "focus",
    arrival: ["Good morning.", "Sit up gently. Let the day begin slowly."],
  },
  {
    id: "afternoon",
    label: "Afternoon",
    name: "Breather",
    line: "Soft rain and a few slow breaths. Fine at a desk.",
    defaultTime: "14:00",
    seconds: 3 * 60,
    sound: "rain",
    card: "reset",
    arrival: ["Time for a short reset.", "Put down what you're holding. Rest your eyes."],
  },
  {
    id: "evening",
    label: "Evening",
    name: "Wind down",
    line: "Slow piano to let the day go before bed.",
    defaultTime: "21:30",
    seconds: 10 * 60,
    sound: "soft-piano",
    card: "sleep",
    arrival: ["The day is done.", "Get comfortable. Let your body slow down."],
  },
];

export const findRoutine = (id: string | null | undefined) => ROUTINES.find((routine) => routine.id === id);

/** A routine's Pause, made fresh each time: its sound, centre, words and length. */
export function composeRoutinePause(id: RoutineId): PauseDefinition {
  const routine = findRoutine(id)!;
  const base = composeRightNowPause(routine.card);
  const sound = findBuiltInSound(routine.sound);
  return {
    ...base,
    ...(sound
      ? {
          builtInSoundId: sound.id,
          ambientSoundUrl: soundUrlFor(sound, null) ?? undefined,
          ambientTunedUrl: undefined,
          ambientPlainUrl: undefined,
          ambientGainDb: undefined,
          ambientVolume: undefined,
        }
      : {}),
    pauseType: "routine",
    title: `${routine.label} · ${routine.name}`,
    intentLabel: routine.line,
    durationSeconds: routine.seconds,
    requiresArrive: true,
    arrivalGuidance: [...routine.arrival],
    playbackCues: [
      ...ROUTINE_GUIDANCE[id].map((line) => ({ kind: "guidance" as const, lines: [line] })),
      buildChakraCue(base.chakraName, base.frequencyLabel),
    ],
  };
}

/** "07:30" as this phone writes times: "7:30 am". */
export function formatRoutineTime(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  const date = new Date(2000, 0, 1, hours, minutes);
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

// This phone's routine times, kept here too so Home shows them at once
// (the server holds them per device, for the notification).
const STORAGE_KEY = "inner-pause:routines";
const CHANGE_EVENT = "inner-pause:routines-change";

export type RoutineTimes = Partial<Record<RoutineId, string>>;

export function readRoutineTimes(): RoutineTimes {
  if (typeof window === "undefined") return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(Object.entries(parsed).filter(([id, time]) => isRoutineId(id) && typeof time === "string" && /^\d\d:\d\d$/.test(time))) as RoutineTimes;
  } catch {
    return {};
  }
}

export function writeRoutineTimes(times: RoutineTimes) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(times));
  } catch {
    // Private mode: the server still has them.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeRoutineTimes(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
