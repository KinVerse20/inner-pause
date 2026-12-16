"use client";

import { useEffect, useRef } from "react";

import { sharedAudioContext } from "@/lib/audio-unlock";
import { BREATH_WORDS, journeyAt, type JourneySegment } from "@/lib/breath-journey";
import { VOICE_GUIDANCE } from "@/lib/voice-manifest";
import { voiceKey } from "@/lib/voice-key";

// Spoken guidance (founder's feedback, 15 Dec 2026): while your eyes are
// closed, the journey's words are said as well as shown. Clips are made
// ahead (scripts/make-voice-guidance.ts) and played through the app's one
// Web Audio context, which the first tap already started
// (lib/audio-unlock.ts). Lines with no clip (an admin's new words) stay
// text only. Breathing rounds say "Breathe in / out" for the first two
// breaths, then leave the counting to you.

const KNOWN = new Set<string>(VOICE_GUIDANCE.keys);
/**
 * On only with a real voice (Amazon Polly or OpenAI). A local draft (the
 * Mac's voice) or no clips at all: the guide stays text only and the
 * switch is hidden.
 */
export const VOICE_READY = (VOICE_GUIDANCE.engine === "polly" || VOICE_GUIDANCE.engine === "openai") && KNOWN.size > 0;
/** How loud the voice sits over the sound. */
const VOICE_GAIN = 0.95;
/** Breaths of each round that are spoken. */
const SPOKEN_BREATHS = 2;

export function voiceClipUrl(text: string) {
  const key = voiceKey(text);
  return KNOWN.has(key) ? `/audio/voice/${key}.mp3` : null;
}

/** What the voice says for this part of the journey, if anything. */
export function spokenText(segment: JourneySegment): string | null {
  const { step } = segment;
  if (step.kind === "cue" || step.kind === "reminder") return step.text;
  if ((step.kind === "in" || step.kind === "out") && step.breath <= SPOKEN_BREATHS) return BREATH_WORDS[step.kind];
  return null;
}

const buffers = new Map<string, Promise<AudioBuffer | null>>();

function loadClip(ctx: AudioContext, url: string) {
  let pending = buffers.get(url);
  if (!pending) {
    pending = fetch(url)
      .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status)))))
      .then((data) => ctx.decodeAudioData(data))
      .catch(() => {
        buffers.delete(url);
        return null;
      });
    buffers.set(url, pending);
  }
  return pending;
}

/**
 * Speaks each new line of the journey as it comes, while playing. Pausing
 * stops the voice; seeking or resuming mid line doesn't repeat it.
 */
export function useVoiceGuidance({ journey, elapsed, playing, enabled }: { journey: JourneySegment[]; elapsed: number; playing: boolean; enabled: boolean }) {
  const spokenStart = useRef<number | null>(null);
  const current = useRef<AudioBufferSourceNode | null>(null);
  const segment = journey.length ? journeyAt(journey, elapsed) : null;
  const start = segment?.start ?? null;

  // Stop speaking when paused or switched off.
  useEffect(() => {
    if (playing && enabled) return;
    try {
      current.current?.stop();
    } catch {}
    current.current = null;
  }, [playing, enabled]);

  useEffect(() => () => {
    try {
      current.current?.stop();
    } catch {}
  }, []);

  useEffect(() => {
    if (!VOICE_READY || !segment || start === null || !enabled || !playing) return;
    if (spokenStart.current === start) return;
    spokenStart.current = start;
    // Only from the line's beginning: coming back to a Pause mid line stays quiet until the next.
    if (elapsed - start > 2) return;
    const text = spokenText(segment);
    const url = text ? voiceClipUrl(text) : null;
    const ctx = sharedAudioContext();
    if (!url || !ctx) return;
    let cancelled = false;
    void loadClip(ctx, url).then((buffer) => {
      if (cancelled || !buffer || ctx.state !== "running") return;
      try {
        current.current?.stop();
      } catch {}
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = VOICE_GAIN;
      source.buffer = buffer;
      source.connect(gain).connect(ctx.destination);
      source.start();
      current.current = source;
    });
    // The next few lines, ready before they're needed.
    const index = journey.indexOf(journey.find((item) => item.start === start)!);
    for (const next of journey.slice(index + 1, index + 4)) {
      const nextText = spokenText(next);
      const nextUrl = nextText ? voiceClipUrl(nextText) : null;
      if (nextUrl) void loadClip(ctx, nextUrl);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, enabled, playing]);
}
