"use client";

import { useState } from "react";

import { IconMic, IconPencil } from "@/components/pause-icons";
import { SpeechLanguageToggle } from "@/components/speech-language-toggle";
import type { BigMomentMode } from "@/lib/big-moment-engine";
import { haptic } from "@/lib/haptics";
import { createTellEntry, NOT_ROUTED_INTERPRETATION } from "@/lib/tell-storage";
import { useVoiceTranscription } from "@/lib/use-voice-transcription";

// Let it out, on the Moments screen itself (founder's feedback, 15 Dec 2026):
// the thing that sets Moments apart, so it's the first thing there, in every
// mode, Happening now included. Write or speak with nothing read back,
// judged or analysed. Done keeps the words on screen (reading them back is
// part of letting go) and in the journal; Add more carries on. A Pause
// started afterwards carries the words into its Moment (moments-screen.tsx).

export interface LetOutKept {
  text: string;
  entryIds: string[];
}

export function MomentLetItOut({
  mode,
  kept,
  onKept,
  title = "Let it out",
  intro = "Something on your chest? Write it or say it, however it comes. Just getting it out does half the work. Nobody else reads it.",
}: {
  mode?: BigMomentMode;
  kept: LetOutKept | null;
  onKept: (next: LetOutKept) => void;
  title?: string;
  intro?: string;
}) {
  const voice = useVoiceTranscription();
  const [open, setOpen] = useState(!kept);
  const listening = voice.status === "listening";

  const done = () => {
    if (listening) voice.stop();
    const text = voice.transcript.trim();
    haptic("moment");
    if (!text) {
      if (kept) setOpen(false);
      return;
    }
    const entry = createTellEntry({ text, source: "write", chips: [], interpretation: NOT_ROUTED_INTERPRETATION, momentMode: mode });
    onKept({ text: kept ? `${kept.text}\n\n${text}` : text, entryIds: [...(kept?.entryIds ?? []), entry.id] });
    voice.cancel();
    setOpen(false);
  };

  return (
    <section aria-labelledby="let-it-out-title" className="rounded-[var(--ds-radius-lg)] px-5 py-5" style={{ background: "var(--ds-accent-soft)" }}>
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full" style={{ background: "var(--ds-surface)", color: "var(--ds-accent)" }} aria-hidden="true">
          <IconPencil className="h-5 w-5" />
        </span>
        <h2 id="let-it-out-title" className="ds-h2 text-[1.3rem]">
          {title}
        </h2>
      </div>
      {kept ? (
        <div className="mt-4 rounded-[var(--ds-radius-md)] px-4 py-3" style={{ background: "var(--ds-surface)" }}>
          <p className="ds-caption" style={{ color: "var(--ds-accent)" }}>
            You let it out · kept privately in your Journey
          </p>
          <p className="mt-1.5 max-h-[12rem] overflow-y-auto whitespace-pre-wrap text-[0.95rem] leading-6">{kept.text}</p>
        </div>
      ) : (
        <p className="mt-2 text-[0.92rem] leading-6" style={{ color: "var(--ds-text-secondary)" }}>
          {intro}
        </p>
      )}

      {open ? (
        <div className="mt-4 space-y-3">
          <textarea
            value={voice.transcript}
            onChange={(event) => voice.setTranscript(event.target.value)}
            aria-label={kept ? "Add more" : "Let it out"}
            placeholder={listening ? "Listening…" : kept ? "Anything else?" : "Say it however it comes."}
            rows={5}
            className="w-full resize-none rounded-[var(--ds-radius-md)] px-4 py-3 text-[1rem] leading-7 outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-accent)]"
            style={{ background: "var(--ds-surface)", color: "var(--ds-text)", boxShadow: "inset 0 0 0 1px var(--ds-border)" }}
          />
          <div className="flex flex-wrap items-center gap-2">
            {voice.status !== "unsupported" ? (
              <button
                type="button"
                onClick={() => {
                  haptic("tap");
                  if (listening) voice.stop();
                  else voice.start();
                }}
                aria-pressed={listening}
                className="ds-tap inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold"
                style={listening ? { background: "var(--ds-accent)", color: "var(--ds-accent-on)" } : { background: "var(--ds-surface)", color: "var(--ds-text)" }}
              >
                {listening ? <span className="h-3 w-3 rounded-[0.2rem]" style={{ background: "currentColor" }} aria-hidden="true" /> : <IconMic className="h-4 w-4" />}
                {listening ? "Stop" : "Speak"}
              </button>
            ) : null}
            {voice.status !== "unsupported" ? <SpeechLanguageToggle language={voice.language} onChange={voice.setLanguage} /> : null}
            <button
              type="button"
              onClick={done}
              className="ds-tap ml-auto inline-flex min-h-11 items-center rounded-full px-5 text-sm font-semibold"
              style={{ background: "var(--ds-accent)", color: "var(--ds-accent-on)" }}
            >
              Done
            </button>
          </div>
          {voice.error ? (
            <p role="status" className="ds-caption" style={{ color: "var(--ds-danger, #b42318)" }}>
              {voice.error}
            </p>
          ) : null}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            haptic("tap");
            setOpen(true);
          }}
          className="ds-tap mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold"
          style={{ color: "var(--ds-accent)" }}
        >
          <IconPencil className="h-4 w-4" />
          Add more
        </button>
      )}
    </section>
  );
}
