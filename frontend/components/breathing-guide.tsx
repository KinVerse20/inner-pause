"use client";

import { useEffect, useRef, useState } from "react";

import { IconFeather } from "@/components/pause-icons";
import { BREATH_IN_SECONDS, BREATH_OUT_SECONDS, breathCountAt, type BreathCount } from "@/lib/breath-count";
import { STAGES, journeyAt, type JourneySegment } from "@/lib/breath-journey";

// The Pause's guide (lib/breath-journey.ts): one voice, one line at a
// time, never a ticking number. The gentle thoughts are not the guide:
// they have their own card below the controls (ThoughtCard). Above it, where you are on the journey.
// During breathing it says in or out and counts breaths, not seconds; the
// Harmony Form grows and settles with each breath (breathVisual).
//
// Deliberately not an aria-live region: announcing every line during a
// calm session would be noisy for screen-reader users.

/** How the Harmony Form should move right now: its class and how long the move takes. */
export function breathVisual(journey: JourneySegment[], elapsed: number, playing: boolean) {
  const { step } = journeyAt(journey, elapsed);
  if (!playing || (step.kind !== "in" && step.kind !== "out")) return { className: "harmony-breath--rest", seconds: 2.5 };
  return { className: step.kind === "in" ? "harmony-breath--in" : "", seconds: step.seconds };
}

// The breathing exercise (a button under Play): instead of the guide's
// lines, a plain count, 4 seconds in and 6 out, round after round. It runs
// on its own clock while the Pause plays, and starts again from "Breathe in"
// whenever it's turned on or the Pause resumes. Minimising the player and
// opening it again carries on where it was (kept here, outside the screen).
let kept: { pauseId: string; startedAt: number; elapsedAt: number } | null = null;

/** The count right now, or null when the exercise isn't running. `elapsed`: the Pause clock, to tell a pause in between. */
export function useBreathCount(running: boolean, pauseId: string, elapsed: number): BreathCount | null {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const elapsedRef = useRef(elapsed);
  const ranRef = useRef(false);
  useEffect(() => {
    elapsedRef.current = elapsed;
  });

  useEffect(() => {
    if (!running) {
      // Turned off or paused here (not a screen just opening): start afresh next time.
      if (ranRef.current) kept = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStartedAt(null);
      return;
    }
    ranRef.current = true;
    const start = Date.now();
    // Same Pause, played on all along while the screen was closed (its clock
    // moved as far as the real one): carry on. Paused meanwhile: start again.
    const carryOn = kept !== null && kept.pauseId === pauseId && Math.abs((start - kept.startedAt) / 1000 - (elapsedRef.current - kept.elapsedAt)) < 3;
    if (!carryOn) kept = { pauseId, startedAt: start, elapsedAt: elapsedRef.current };
    setStartedAt(kept!.startedAt);
    setNow(start);
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, [running, pauseId]);

  if (!running || startedAt === null) return null;
  return breathCountAt(Math.max(0, now - startedAt) / 1000);
}

/** The Harmony Form during the exercise: grows over the in breath, settles over the out. */
export function countVisual(count: BreathCount) {
  return count.phase === "in" ? { className: "harmony-breath--in", seconds: BREATH_IN_SECONDS } : { className: "", seconds: BREATH_OUT_SECONDS };
}

/** In place of the guide's lines while the exercise runs. */
export function BreathCountdown({ count }: { count: BreathCount }) {
  return (
    <section aria-label="Breathing exercise, 4 seconds in and 6 out" className="grid w-full max-w-[20rem] justify-items-center gap-1 text-center">
      <p className="ds-label uppercase tracking-[0.14em]" style={{ color: "var(--ds-on-navy-muted)" }}>
        Breathing exercise · breath {count.breath}
      </p>
      <div className="grid min-h-[4.5rem] place-items-center" aria-hidden="true">
        <p className="text-[1.3rem] font-semibold tracking-[-0.01em]" style={{ color: "var(--ds-on-navy)" }}>
          {count.phase === "in" ? "Breathe in" : "Breathe out"}
        </p>
        <p className="ds-num text-[2rem] font-semibold leading-none" style={{ color: "#C4B5FD" }}>
          {count.count}
        </p>
      </div>
    </section>
  );
}

/** `listening`: the guided voice reads it aloud, so the words step back and say eyes closed is fine. */
export function BreathingGuide({ journey, elapsed, playing, listening = false }: { journey: JourneySegment[]; elapsed: number; playing: boolean; listening?: boolean }) {
  const now = journeyAt(journey, elapsed);
  const { step } = now;
  // A key per segment, so each new line settles in on its own.
  const key = `${now.start}`;

  return (
    <section aria-label="Guided Pause" className="grid w-full max-w-[20rem] justify-items-center gap-3 text-center">
      <div className="grid justify-items-center gap-1.5" aria-hidden="true">
        <p className="ds-label uppercase tracking-[0.14em]" style={{ color: "var(--ds-on-navy-muted)" }}>
          {STAGES[now.stageIndex]?.label}
        </p>
        <span className="flex gap-1.5">
          {STAGES.map((stage, index) => (
            <span
              key={stage.id}
              className="h-1.5 rounded-full transition-[width,background-color] duration-700"
              style={{
                width: index === now.stageIndex ? "1.1rem" : "0.375rem",
                background: index <= now.stageIndex ? "#C4B5FD" : "rgba(248,250,252,0.18)",
              }}
            />
          ))}
        </span>
      </div>

      {listening && playing ? (
        <p className="ds-caption" style={{ color: "var(--ds-on-navy-muted)" }}>
          Close your eyes if you like. The voice will guide you.
        </p>
      ) : null}
      <div className="grid min-h-[4.5rem] place-items-center transition-opacity duration-700" style={{ opacity: listening && playing ? 0.55 : 1 }}>
        {!playing ? (
          <p className="text-[0.95rem]" style={{ color: "var(--ds-on-navy-muted)" }}>
            Paused. Take your time.
          </p>
        ) : step.kind === "in" || step.kind === "out" ? (
          <div key={key} className="ds-settle grid justify-items-center gap-1">
            <p className="text-[1.3rem] font-semibold tracking-[-0.01em]" style={{ color: "var(--ds-on-navy)" }}>
              {step.kind === "in" ? "Breathe in" : "Breathe out"}
            </p>
            <p className="ds-caption ds-num" style={{ color: "var(--ds-on-navy-muted)" }}>
              {step.breath} of {step.of}
            </p>
          </div>
        ) : step.kind === "cue" ? (
          <p key={key} className="ds-settle text-[1.05rem] leading-7" style={{ color: "var(--ds-on-navy)" }}>
            {step.text}
          </p>
        ) : null}
      </div>
    </section>
  );
}

// A gentle thought to hold, in its own place, so it never reads as the
// guide telling you what to do. It keeps its space while empty, and fades
// in and out instead of popping, so nothing on the screen jumps.
export function ThoughtCard({ journey, elapsed, playing, listening = false }: { journey: JourneySegment[]; elapsed: number; playing: boolean; listening?: boolean }) {
  const { step } = journeyAt(journey, elapsed);
  const showing = playing && step.kind === "reminder";
  // The latest thought so far stays in place while it fades out.
  let text = "";
  for (const segment of journey) {
    if (segment.start > elapsed) break;
    if (segment.step.kind === "reminder") text = segment.step.text;
  }

  // Folds away between thoughts, so it never leaves an empty gap under the
  // controls; opening and closing glide (grid rows 0fr to 1fr).
  return (
    <div
      aria-hidden={!showing}
      className="grid w-full max-w-[20rem] transition-[grid-template-rows,opacity] duration-700 ease-out motion-reduce:transition-none"
      style={{ gridTemplateRows: showing ? "1fr" : "0fr", opacity: showing ? (listening ? 0.55 : 1) : 0 }}
    >
      <div className="overflow-hidden">
        <figure
          className="mt-5 flex items-center gap-3 rounded-[var(--ds-radius-lg)] px-4 py-3 text-left"
          style={{ background: "rgba(196,181,253,0.08)", boxShadow: "inset 0 0 0 1px rgba(196,181,253,0.16)" }}
        >
          <IconFeather className="h-4 w-4 shrink-0" style={{ color: "#C4B5FD" }} />
          <blockquote className="text-[0.95rem] italic leading-6" style={{ color: "#DDD6FE" }}>
            &ldquo;{text}&rdquo;
          </blockquote>
        </figure>
      </div>
    </div>
  );
}
