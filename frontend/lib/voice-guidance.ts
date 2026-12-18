"use client";

import { useEffect, useRef } from "react";

import { sharedAudioContext } from "@/lib/audio-unlock";
import { VOICE_GUIDANCE } from "@/lib/voice-manifest";
import { voiceKey } from "@/lib/voice-key";
import { LATE_SECONDS, lateAllowed, lineDue, type SpokenLine } from "@/lib/voice-schedule";

// Spoken guidance (founder, 16 Dec 2026): the voice says a short welcome,
// then one line every 2 minutes and a closing line (lib/voice-schedule.ts),
// so the music stays in front. A female (Amy) or male (Matthew) voice, on or
// off, from the player or Preferences. Clips are made ahead
// (scripts/make-voice-guidance.ts) and played through the app's one Web
// Audio context, which the first tap already started (lib/audio-unlock.ts).
// Lines with no clip (an admin's new words) aren't spoken.

export type VoiceGender = "female" | "male";

const KNOWN: Record<VoiceGender, Set<string>> = {
  female: new Set(VOICE_GUIDANCE.female.keys),
  male: new Set(VOICE_GUIDANCE.male.keys),
};
/**
 * On only with a real voice (Amazon Polly or OpenAI). A local draft (the
 * Mac's voice) or no clips at all: the switch is hidden.
 */
export const VOICE_READY = (VOICE_GUIDANCE.engine === "polly" || VOICE_GUIDANCE.engine === "openai") && KNOWN.female.size > 0 && KNOWN.male.size > 0;
/** How loud the voice sits over the sound: a little under it. */
// Over the music (about -20 LUFS, scripts/make-sound-mixes.py).
const VOICE_GAIN = 1.45;
export function voiceClipUrl(text: string, gender: VoiceGender = "female") {
  const key = voiceKey(text);
  return KNOWN[gender].has(key) ? `/audio/voice/${VOICE_GUIDANCE[gender].voice.toLowerCase()}/${key}.mp3` : null;
}

/** Every clip of one voice, for saving offline. */
export const voiceClipUrls = (gender: VoiceGender) => (VOICE_READY ? [...KNOWN[gender]].map((key) => `/audio/voice/${VOICE_GUIDANCE[gender].voice.toLowerCase()}/${key}.mp3`) : []);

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
 * Speaks each line of the schedule when the Pause reaches its time, while
 * playing. Pausing stops the voice; coming back to a Pause past a line, or
 * seeking, doesn't say it late.
 */
export function useVoiceGuidance({ schedule, elapsed, playing, enabled, gender }: { schedule: SpokenLine[]; elapsed: number; playing: boolean; enabled: boolean; gender: VoiceGender }) {
  const lastElapsed = useRef<number | null>(null);
  const lastWall = useRef(0);
  const current = useRef<AudioBufferSourceNode | null>(null);

  const stop = () => {
    try {
      current.current?.stop();
    } catch {}
    current.current = null;
  };

  // Stop speaking when paused, switched off or switched voice.
  useEffect(() => {
    if (!playing || !enabled) {
      stop();
      lastElapsed.current = null;
    }
  }, [playing, enabled]);
  useEffect(() => stop, []);

  useEffect(() => {
    if (!VOICE_READY || !enabled || !playing) return;
    const last = lastElapsed.current;
    const now = Date.now();
    const wallPassed = (now - lastWall.current) / 1000;
    lastElapsed.current = elapsed;
    lastWall.current = now;
    // First reading: only the very start of a Pause speaks (the welcome).
    const from = last === null || elapsed < last ? (elapsed <= 1 ? -1 : elapsed) : last;
    const line = lineDue(schedule, from, elapsed, last === null ? LATE_SECONDS : lateAllowed(elapsed - last, wallPassed));
    const ctx = sharedAudioContext();
    if (!ctx) return;
    // The next line, ready before it's needed.
    const next = schedule.find((item) => item.at > elapsed);
    const nextUrl = next ? voiceClipUrl(next.text, gender) : null;
    if (nextUrl) void loadClip(ctx, nextUrl);
    const url = line ? voiceClipUrl(line.text, gender) : null;
    if (!url) return;
    void loadClip(ctx, url).then((buffer) => {
      if (!buffer || ctx.state !== "running") return;
      stop();
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = VOICE_GAIN;
      source.buffer = buffer;
      // Catches the loudest syllables, so the raised voice never crackles.
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -4;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      source.connect(gain).connect(limiter).connect(ctx.destination);
      source.start();
      current.current = source;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.floor(elapsed), enabled, playing, gender]);
}
