"use client";

import { useEffect, useRef } from "react";

import { silentClipUrl, UNLOCK_EVENTS } from "@/lib/audio-unlock";
import { VOICE_GUIDANCE } from "@/lib/voice-manifest";
import { voiceKey } from "@/lib/voice-key";
import { LATE_SECONDS, lateAllowed, lineDue, type SpokenLine } from "@/lib/voice-schedule";

// The guided voice (founder, 23 Dec 2026): a soft voice reads the guide
// aloud as it appears (journeySchedule in lib/breath-journey.ts), so a Pause
// can be followed with eyes closed. A female (Amy) or male (Matthew) voice,
// on or off, from the player or Preferences. Clips are made ahead
// (scripts/make-voice-guidance.ts) and played by a player of their own, an
// ordinary audio element, so the voice carries on with the phone locked
// (Web Audio goes silent on a locked iPhone). The first tap unlocks it.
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
// The voice's own player, made once and unlocked by the first tap anywhere.
let voicePlayer: HTMLAudioElement | null = null;
function player() {
  if (!voicePlayer && typeof Audio !== "undefined") {
    voicePlayer = new Audio();
    voicePlayer.preload = "auto";
  }
  return voicePlayer;
}
if (typeof document !== "undefined") {
  const unlock = () => {
    for (const type of UNLOCK_EVENTS) document.removeEventListener(type, unlock, { capture: true });
    const audio = player();
    if (!audio || audio.getAttribute("src")) return;
    const silent = silentClipUrl();
    audio.src = silent;
    audio
      .play()
      .then(() => {
        if (audio.src === silent) audio.pause();
      })
      .catch(() => {})
      .finally(() => {
        if (audio.src === silent) audio.removeAttribute("src");
      });
  };
  for (const type of UNLOCK_EVENTS) document.addEventListener(type, unlock, { capture: true, passive: true });
}
export function voiceClipUrl(text: string, gender: VoiceGender = "female") {
  const key = voiceKey(text);
  return KNOWN[gender].has(key) ? `/audio/voice/${VOICE_GUIDANCE[gender].voice.toLowerCase()}/${key}.mp3` : null;
}

/** Every clip of one voice, for saving offline. */
export const voiceClipUrls = (gender: VoiceGender) => (VOICE_READY ? [...KNOWN[gender]].map((key) => `/audio/voice/${VOICE_GUIDANCE[gender].voice.toLowerCase()}/${key}.mp3`) : []);

/** Fetched ahead (the service worker keeps it), so the line starts on time. */
const fetched = new Set<string>();
function prefetch(url: string) {
  if (fetched.has(url)) return;
  fetched.add(url);
  void fetch(url)
    .then((response) => response.arrayBuffer())
    .catch(() => fetched.delete(url));
}

/**
 * Speaks each line of the schedule when the Pause reaches its time, while
 * playing. Pausing stops the voice; coming back to a Pause past a line, or
 * seeking, doesn't say it late.
 */
export function useVoiceGuidance({ schedule, elapsed, playing, enabled, gender }: { schedule: SpokenLine[]; elapsed: number; playing: boolean; enabled: boolean; gender: VoiceGender }) {
  const lastElapsed = useRef<number | null>(null);
  const lastWall = useRef(0);
  const stop = () => {
    const audio = voicePlayer;
    if (audio && !audio.paused) audio.pause();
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
    // The next line, ready before it's needed.
    const next = schedule.find((item) => item.at > elapsed);
    const nextUrl = next ? voiceClipUrl(next.text, gender) : null;
    if (nextUrl) prefetch(nextUrl);
    const url = line ? voiceClipUrl(line.text, gender) : null;
    const audio = player();
    if (!url || !audio) return;
    audio.src = url;
    audio.volume = 1;
    void audio.play().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Math.floor(elapsed), enabled, playing, gender]);
}
