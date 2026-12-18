"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { IconChevronRight, IconMic, IconPencil } from "@/components/pause-icons";
import { HelplineCard } from "@/components/helpline-card";
import { PauseShell } from "@/components/pause-shell";
import { Reveal } from "@/components/reveal";
import type { BigMomentMode } from "@/lib/big-moment-engine";
import { MAX_TELL_EMOTIONS, tellEmotions } from "@inner-pause/shared";

import { haptic } from "@/lib/haptics";
import { interpretTellInput, tellChips } from "@/lib/tell-interpreter";
import { createTellEntry } from "@/lib/tell-storage";
import { useVoiceTranscription } from "@/lib/use-voice-transcription";
import { SpeechLanguageToggle } from "@/components/speech-language-toggle";
import { PassGateCard } from "@/components/pass-gate-card";
import { useAppAccess } from "@/lib/trial";

type Mode = "write" | "speak";

const MOMENT_MODE_COPY: Record<BigMomentMode, string> = {
  before: "Coming up",
  during: "Happening now",
  after: "Just happened",
};

function readMomentMode(value: string | null): BigMomentMode | undefined {
  return value === "before" || value === "during" || value === "after" ? value : undefined;
}

// Tell Inner Pause — Compose (docs/UX_ARCHITECTURE.md §2): Write or Speak,
// optional chips surfaced only once there's input, submit → Recommended
// Pause. The user is never forced to choose an emotion — chips are always
// optional, and Speak always degrades cleanly to Write on any failure.
export function TellComposeScreen() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialMode: Mode = searchParams.get("mode") === "speak" ? "speak" : "write";
  const momentMode = readMomentMode(searchParams.get("momentMode"));
  const [mode, setMode] = useState<Mode>(initialMode);
  const [writeText, setWriteText] = useState("");
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  // Kinverse's "Choose how you feel": up to four feelings, no writing needed.
  const [selectedEmotions, setSelectedEmotions] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const voice = useVoiceTranscription();
  // Signed out may still say what's on their mind: the Pause it leads to
  // asks them to sign in (and keeps what they said). Only a used trial
  // without the Pass closes Tell, before anything is typed.
  const access = useAppAccess();
  const closed = access === "pass";

  const currentText = mode === "speak" ? voice.transcript : writeText;

  // Home's Speak button (?mode=speak) lands directly in an active mic state
  // rather than requiring a second tap — start() call happens inside the
  // effect, but the resulting setState calls live inside the hook's own
  // async callbacks, not synchronously in this effect body.
  // No "started already" guard: React's development remount stops the
  // first recognition, so starting again is what keeps it listening.
  useEffect(() => {
    if (initialMode === "speak" && access !== null && !closed) voice.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode, access]);

  // Explicit, event-driven carry-over between modes — not an effect — so
  // switching Write <-> Speak keeps whatever was already said/typed intact.
  const switchMode = (next: Mode) => {
    if (next === mode) return;
    if (next === "speak") voice.setTranscript(writeText);
    else setWriteText(voice.transcript);
    setMode(next);
  };

  const toggleEmotion = (emotion: string) => {
    haptic("tap");
    setSelectedEmotions((current) =>
      current.includes(emotion)
        ? current.filter((item) => item !== emotion)
        : current.length >= MAX_TELL_EMOTIONS
          ? current
          : [...current, emotion],
    );
  };

  const toggleChip = (chip: string) => {
    haptic("tap");
    setSelectedChips((current) => (current.includes(chip) ? current.filter((item) => item !== chip) : [...current, chip]));
  };

  const handleSubmit = async () => {
    const trimmed = currentText.trim() || selectedEmotions.join(", ");
    if (!trimmed || submitting) return;
    haptic("tap");
    setSubmitting(true);
    voice.stop();
    const chips = [...selectedChips, ...selectedEmotions];
    const interpretation = await interpretTellInput(trimmed, chips, momentMode);
    const entry = createTellEntry({ text: trimmed, source: mode, chips, interpretation, momentMode });
    router.push(`/tell/recommended?entry=${entry.id}`);
  };

  return (
    <PauseShell>
      <Reveal className="space-y-5 pb-4 pt-2">
        <header>
          <Link
            href="/"
            className="ds-tap -my-3.5 inline-flex min-h-11 items-center gap-1 text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-accent)]"
            style={{ color: "var(--ds-text-secondary)" }}
          >
            <IconChevronRight className="h-3.5 w-3.5" style={{ transform: "scaleX(-1)" }} />
            Home
          </Link>
          <h1 className="mt-2 ds-display text-[1.7rem]">What&rsquo;s on your mind?</h1>
          <p className="mt-1 text-sm" style={{ color: "var(--ds-text-secondary)" }}>
            Say it or write it. We will find the right Pause for you.
          </p>
          {momentMode ? (
            <p className="mt-1 text-xs font-medium" style={{ color: "var(--ds-accent)" }}>
              {MOMENT_MODE_COPY[momentMode]}
            </p>
          ) : null}
        </header>

        {closed ? <PassGateCard need="pass" redirectTo="/tell" what="tell Inner Pause what's on your mind" /> : null}

        {closed ? null : (
          <>

          <div className="inline-flex rounded-full p-1" style={{ background: "var(--ds-accent-soft)" }}>
            {(["write", "speak"] as Mode[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => switchMode(item)}
                aria-pressed={mode === item}
                className="ds-tap inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-accent)]"
                style={{
                  background: mode === item ? "var(--ds-accent)" : "transparent",
                  color: mode === item ? "var(--ds-accent-on)" : "var(--ds-text-secondary)",
                }}
              >
                {item === "write" ? <IconPencil className="h-4 w-4" /> : <IconMic className="h-4 w-4" />}
                {item === "write" ? "Write" : "Speak"}
              </button>
            ))}
          </div>

          {mode === "speak" ? (
            <section aria-label="Speak" className="ds-card space-y-3 px-4 py-4">
              <div className="grid place-items-center gap-2 py-2 text-center">
                <button
                  type="button"
                  onClick={voice.status === "listening" ? voice.stop : voice.start}
                  aria-pressed={voice.status === "listening"}
                  aria-label={voice.status === "listening" ? "Stop listening" : "Start speaking"}
                  className="ds-tap relative grid h-16 w-16 place-items-center rounded-full border focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--ds-accent)]"
                  style={{
                    borderColor: voice.status === "listening" ? "var(--ds-accent)" : "var(--ds-border)",
                    background: voice.status === "listening" ? "var(--ds-accent-soft)" : "var(--ds-bg)",
                    color: "var(--ds-accent)",
                  }}
                >
                  <IconMic className="h-6 w-6" />
                </button>
                <p className="text-sm font-medium">
                  {voice.status === "listening" ? "Listening…" : "Tap to speak"}
                </p>
                <SpeechLanguageToggle language={voice.language} onChange={voice.setLanguage} />
                {voice.status === "listening" ? (
                  <button
                    type="button"
                    onClick={voice.cancel}
                    className="text-xs font-medium underline decoration-dotted underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-accent)]"
                    style={{ color: "var(--ds-text-secondary)" }}
                  >
                    Cancel
                  </button>
                ) : null}
              </div>

              {voice.error ? (
                <p className="text-xs" style={{ color: "var(--ds-error)" }}>
                  {voice.error}
                </p>
              ) : null}

              <textarea
                value={voice.transcript}
                onChange={(event) => voice.setTranscript(event.target.value)}
                placeholder="Your words will show here. You can change them."
                rows={4}
                className="w-full resize-none rounded-[var(--ds-radius-sm)] border bg-transparent p-3 text-sm leading-6 outline-none placeholder:text-[var(--ds-text-muted)]"
                style={{ borderColor: "var(--ds-border)", color: "var(--ds-text)" }}
              />
            </section>
          ) : (
            <textarea
              value={writeText}
              onChange={(event) => setWriteText(event.target.value)}
              placeholder="What's happening? What's on your mind?"
              rows={6}
              autoFocus
              className="ds-field min-h-[10rem] resize-none text-base leading-6"
            />
          )}

          <HelplineCard text={currentText} />

          {currentText.trim() ? (
            <section aria-label="Optional context">
              <p className="text-xs font-medium" style={{ color: "var(--ds-text-secondary)" }}>
                Anything else? (optional)
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {tellChips.map((chip) => {
                  const active = selectedChips.includes(chip);
                  return (
                    <button
                      key={chip}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleChip(chip)}
                      className="ds-chip ds-tap focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-accent)]"
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {!currentText.trim() || selectedEmotions.length > 0 ? (
            <section aria-labelledby="tell-emotions-title">
              <div className="flex items-baseline justify-between gap-3">
                <h2 id="tell-emotions-title" className="ds-h3">
                  {currentText.trim() ? "How you feel" : "Or choose how you feel"}
                </h2>
                <span className="ds-caption ds-num">
                  {selectedEmotions.length} of {MAX_TELL_EMOTIONS}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {tellEmotions.map((emotion) => {
                  const active = selectedEmotions.includes(emotion);
                  return (
                    <button
                      key={emotion}
                      type="button"
                      aria-pressed={active}
                      disabled={!active && selectedEmotions.length >= MAX_TELL_EMOTIONS}
                      onClick={() => toggleEmotion(emotion)}
                      className="ds-chip"
                    >
                      {emotion}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          <button
            type="button"
            disabled={(!currentText.trim() && selectedEmotions.length === 0) || submitting}
            onClick={handleSubmit}
            className="ds-filled ds-tap w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-accent)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {submitting ? "Finding the right Pause" : "Continue"}
          </button>
          </>
        )}
      </Reveal>
    </PauseShell>
  );
}
