"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { IconCheck, IconLock } from "@/components/pause-icons";
import { isShortPlay, PLAY_FOR_OPTIONS, stillFits, type PlayFor } from "@/lib/play-for";
import { canPlayLonger } from "@/lib/trial";

// "Play for": 5 min, 10 min, 30 min, 1 hour or until I stop (lib/play-for.ts).
// On the screen before a Pause, and in a sheet while it plays. The longer
// ones come with the Pass: without it they show a lock and say so.

export function PlayForChoice({ value, elapsed = 0, onChoose }: { value: PlayFor | undefined; elapsed?: number; onChoose: (playFor: PlayFor) => void }) {
  const longer = canPlayLonger();
  const [needsPass, setNeedsPass] = useState(false);
  return (
    <div className="w-full">
      <div role="radiogroup" aria-label="Play for" className="grid grid-cols-2 gap-1.5">
        {PLAY_FOR_OPTIONS.map((option) => {
          const selected = value === option.id;
          const locked = !isShortPlay(option.id) && !longer;
          const passed = !selected && !stillFits(option.id, elapsed);
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={locked ? `${option.label}, comes with the Pass` : option.label}
              disabled={passed}
              onClick={() => {
                setNeedsPass(locked);
                if (!locked && !selected) onChoose(option.id);
              }}
              className={`ds-tap inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 text-[0.85rem] font-semibold disabled:opacity-40 ${option.id === "open" ? "col-span-2" : ""}`}
              style={{
                background: selected ? "#C4B5FD" : "rgba(248,250,252,0.08)",
                color: selected ? "#1D1B4C" : "var(--ds-on-navy)",
                boxShadow: selected ? undefined : "inset 0 0 0 1px rgba(248,250,252,0.1)",
              }}
            >
              {selected ? <IconCheck className="h-3.5 w-3.5" /> : locked ? <IconLock className="h-3.5 w-3.5 opacity-70" /> : null}
              {option.label}
            </button>
          );
        })}
      </div>
      {needsPass ? (
        <p role="status" className="ds-caption mt-2.5 text-center" style={{ color: "var(--ds-on-navy-muted)" }}>
          Longer Pauses come with the Pass.{" "}
          <Link href="/profile/pass" className="font-semibold underline underline-offset-4" style={{ color: "#C4B5FD" }}>
            See the Pass
          </Link>
        </p>
      ) : null}
    </div>
  );
}

/** The choice while a Pause plays: a bottom sheet (dismiss: outside, Done, Escape). */
export function PlayForSheet({ value, elapsed, onChoose, onClose }: { value: PlayFor | undefined; elapsed: number; onChoose: (playFor: PlayFor) => void; onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>("[aria-checked='true']")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previouslyFocused?.focus();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="presentation">
      <button type="button" aria-label="Close play for" onClick={onClose} className="sheet-backdrop absolute inset-0 cursor-default" style={{ background: "rgba(8, 7, 28, 0.55)" }} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="play-for-title"
        className="sheet-panel relative w-full max-w-[30rem] rounded-t-[1.75rem] px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3"
        style={{ background: "#262357", color: "var(--ds-on-navy)", boxShadow: "0 -12px 40px rgba(0,0,0,0.35)" }}
      >
        <span className="mx-auto mb-3 block h-1 w-10 rounded-full" style={{ background: "rgba(248,250,252,0.25)" }} aria-hidden="true" />
        <div className="mb-3 flex items-center">
          <h2 id="play-for-title" className="ds-h2 flex-1">
            Play for
          </h2>
          <button type="button" onClick={onClose} className="ds-tap min-h-11 rounded-full px-3 text-sm font-semibold" style={{ color: "#C4B5FD" }}>
            Done
          </button>
        </div>
        <PlayForChoice value={value} elapsed={elapsed} onChoose={onChoose} />
        <p className="ds-caption mt-3 text-center" style={{ color: "var(--ds-on-navy-muted)" }}>
          This is the total time. Your music keeps playing when you change it.
        </p>
      </div>
    </div>
  );
}
