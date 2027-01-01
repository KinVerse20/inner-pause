"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { usePathname } from "next/navigation";

import type { PauseStop } from "@inner-pause/shared";

import { pixelEvent } from "@/lib/meta-pixel";
import { track } from "@/lib/analytics";
import { restWhileLocked, silentClipUrl, UNLOCK_EVENTS, unlockSharedAudio } from "@/lib/audio-unlock";
import { haptic } from "@/lib/haptics";
import { getPauseRecord, recordListening, updatePauseRecord, type PauseRecord } from "@/lib/pause-storage";
import { DEFAULT_PLAY_FOR, isOpen, isShortPlay, playForSlot, stillFits, stopNow, totalSeconds, withPlayFor, type PlayFor } from "@/lib/play-for";
import { settlePracticeDays } from "@/lib/programme-storage";
import { getPreferences, updatePreferences } from "@/lib/preferences-store";
import { isWebmUrl, markAacUnplayable, playableRenderUrl, webmUrl } from "@/lib/render-format";
import { BUILT_IN_SOUNDS, findBuiltInSound, generatedGain, mixUrlFor, plainMixUrl, playableSound, soundFits, undertoneGain, type BuiltInSound, type BuiltInSoundId, type UndertoneLevel } from "@/lib/sound-library";
import type { ToneSetting } from "@/components/sound-sheet";
import { parseFrequencyHz, useToneLayer } from "@/lib/use-tone-layer";
import { useTunedSound } from "@/lib/use-tuned-sound";
import { canPlayLonger, countFreePause, freeKindOf, freePauseCounted, isFreePause } from "@/lib/trial";
import { FREE_PAUSE_COUNT_SECONDS, GUEST_PAUSE_SECONDS } from "@inner-pause/shared";
import { getAccount } from "@/lib/account-store";
import { countGuestPause } from "@/lib/guest-pause";
import { funnelStep } from "@/lib/funnel";
import { brandIcons } from "@/lib/brand-assets";

// The running Pause, for the whole app. It lives in the root layout, so the
// sound, the tone and the clock carry on while you move between tabs (like
// a music app); the player screen is only a view of it, and a mini player
// above the tab bar shows it everywhere else.

// docs/PRODUCT_FLOW.md §4/§7: the center Pause action's "Get comfortable"
// transition is a fixed, brief moment, and it always auto-advances.
const COMFORTABLE_SECONDS = 5;

// docs/PRODUCT_FLOW.md §10: a brief, quiet closing beat between playback
// ending and the check-in question, never a hard cut.
const CLOSING_BEAT_MS = 2600;

// A Pause's sound swells in gently, and eases back in after being paused.
export const SOUND_FADE_IN_SECONDS = 10;
const SOUND_RESUME_FADE_SECONDS = 1.5;

// …and fades out over its final stretch instead of stopping. Sleep gets a
// long, slow fade so the end of the Pause never wakes anyone.
const SOUND_FADE_OUT_SECONDS = 10;
const SLEEP_FADE_OUT_SECONDS = 45;

// Starting another Pause while one plays: the old one steps aside quickly.
const HANDOVER_FADE_SECONDS = 0.4;

// Time listened is saved this often while playing, and whenever it stops.
const LISTENING_SAVE_SECONDS = 5;

// A Pause with several centres: the undertone crossfades over this long.
const STOP_CROSSFADE_SECONDS = 4;

// A sound file that fails to download is tried once more on its own after
// this long, so a brief signal drop doesn't leave the Pause silent.
const AUTO_RETRY_MS = 1500;

// Moving to another file (the next centre, another sound): it loads in a
// second, spare player while the one playing carries on, and only then do
// they swap, so there's never a silent gap. Where the phone lets the app set
// the volume (Android, computers) the two blend over this long; an iPhone
// doesn't, so there it's a clean switch.
const SWAP_BLEND_SECONDS = 2.5;
// A browser's own loop goes quiet for 15-50 ms at the end of the file, in
// any format (measured 24 Dec 2026): heard as the music stopping. So the
// app repeats the sound itself: the same file waits loaded in the spare
// player and takes over just before the end, blended over LOOP_BLEND_SECONDS
// (or, where the volume can't be set, a clean switch LOOP_SWITCH_SECONDS
// before the end). The element's own loop stays on in case it can't.
const LOOP_READY_SECONDS = 8;
const LOOP_BLEND_SECONDS = 0.3;
const LOOP_SWITCH_SECONDS = 0.12;
// The next centre's file waits ready in the spare player this long before its turn.
const NEXT_STOP_READY_SECONDS = 15;
// The other files are fetched this long after the sound starts.
const PREFETCH_AFTER_MS = 4000;

/** The phone's data saver is on: fetch nothing ahead. */
function saveData() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(connection?.saveData);
}

let volumeWorks: boolean | null = null;
/** False on an iPhone, where a web app's music always plays at full volume. */
function canSetVolume() {
  if (volumeWorks === null) {
    try {
      const probe = new Audio();
      probe.volume = 0.5;
      volumeWorks = Math.abs(probe.volume - 0.5) < 0.01;
    } catch {
      volumeWorks = false;
    }
  }
  return volumeWorks;
}

/** done: the new file plays. failed: refused (the old one plays on). error: it won't load. replaced: a newer swap took over. */
type SwapResult = "done" | "failed" | "error" | "replaced";

function setVolume(audio: HTMLAudioElement, level: number) {
  try {
    audio.volume = Math.min(1, Math.max(0, level));
  } catch {}
}

/** A failed download stays failed: play() alone never fetches the file
 * again (Safari and Chrome both). Load it afresh, from the same point. */
function reloadIfFailed(audio: HTMLAudioElement) {
  if (!audio.error) return;
  const at = audio.currentTime;
  audio.load();
  if (at > 0) {
    try {
      audio.currentTime = at;
    } catch {
      // Older Safari refuses a seek before the file has loaded: start over.
    }
  }
}

// What a library sound plays: one file with the frequency already in it. With
// Ambient sound off, the frequency on its own.
function librarySoundUrl(sound: BuiltInSound | undefined, hz: number | null, tone: UndertoneLevel | "off", ambientOn: boolean) {
  const heard = ambientOn || sound?.generated ? sound : tone === "off" ? undefined : findBuiltInSound("frequency-only");
  return mixUrlFor(heard, hz, tone) ?? plainMixUrl(heard);
}

// Offline, the strength that was saved plays when the chosen one wasn't
// (savedOnly: the phone says it's online, but nothing loads).
function reachableTone(tone: UndertoneLevel | "off", savedOnly = false) {
  const saved = getPreferences().offlineTone;
  // The sound on its own is always saved along with them.
  return saved && tone !== "off" && (savedOnly || (typeof navigator !== "undefined" && navigator.onLine === false)) ? saved : tone;
}

// Until it's stopped, or at its own length, as last chosen for this kind of
// Pause. Longer than 10 minutes comes with the Pass.
function withChosenLength(record: PauseRecord): PauseRecord {
  const slot = playForSlot(record);
  if (!slot || record.completedAt) return record;
  const chosen = record.playFor ?? getPreferences().playFor?.[slot] ?? DEFAULT_PLAY_FOR[slot];
  // Signed out, the guest Calm Pause is 5 minutes (lib/guest-pause.ts).
  if (!getAccount()) return withPlayFor(record, GUEST_PAUSE_SECONDS);
  return withPlayFor(record, canPlayLonger() || isShortPlay(chosen) ? chosen : 600);
}

// Signed out, what the guest Pause's events carry: the landing page's
// version code (lib/landing-variants.ts), if it came from one. Nothing else.
function guestProps(record: PauseRecord): { variant?: string } {
  return record.landingVariant ? { variant: record.landingVariant } : {};
}
const guestParams = guestProps;

// Until it's stopped, the lock screen still needs an end: iPhones refuse
// "no end" (WebKit bug 259642) and then show the looping clip's own time.
// A long one, so the time played is right and the bar hardly moves.
const OPEN_LOCK_SCREEN_SECONDS = 12 * 3600;
const openDuration = (position: number) => OPEN_LOCK_SCREEN_SECONDS * (Math.floor(position / OPEN_LOCK_SCREEN_SECONDS) + 1);

function soundFadeOutSeconds(record: PauseRecord) {
  if (isOpen(record)) return 0;
  const seconds = record.outcomeId === "sleep" ? SLEEP_FADE_OUT_SECONDS : SOUND_FADE_OUT_SECONDS;
  return Math.min(seconds, Math.floor(record.durationSeconds / 4));
}

export type SessionPhase = "transition" | "playing" | "closing" | "checkin";

export interface PauseSession {
  record: PauseRecord | null;
  phase: SessionPhase;
  elapsed: number;
  playing: boolean;
  muted: boolean;
  audioError: boolean;
  /** The check-in was answered or skipped: nothing left to show. */
  finished: boolean;
  frequencyOn: boolean;
  undertone: UndertoneLevel;
  builtIn: boolean;
  builtInSoundId: BuiltInSoundId | null;
  /** A Pause with several centres: its stops, and the one playing. Null for a single Pause. */
  stops: PauseStop[] | null;
  stopIndex: number;
  /** When the chakra playing now began, on the Pause's clock. */
  stopStartsAt: number;
  stopSeconds: number;
  /** How long it plays can be chosen (not for Practice and Moments). */
  canChooseLength: boolean;
  choosePlayFor: (playFor: PlayFor) => void;
  /** The frequency the Pause is tuned to now (its current stop's), and the one sounding (null with the frequency off). */
  pauseHz: number | null;
  targetHz: number | null;
  hasSoundFile: boolean;
  renderedFile: boolean;
  /** The last page you were on outside the player: where minimising takes you. */
  backTo: string;
  /** Load a Pause record into the session (no-op if it's already the one), its clock at `resumeAt`. */
  load: (id: string, options?: { resumeAt?: number }) => void;
  begin: () => void;
  togglePlayback: () => void;
  restart: () => void;
  toggleMute: () => void;
  chooseSound: (id: BuiltInSoundId) => void;
  chooseTone: (tone: ToneSetting) => void;
  /** End now and go to the check-in. */
  endEarly: () => void;
  /** Move to the next centre now; on the last (or only) one, end the Pause. */
  skipFrequency: () => void;
  /** The check-in is done: the session closes when the player is left. */
  finish: () => void;
  /** The player screen is going away: keep the Pause running, or let it go if it never started. */
  release: () => void;
}

const SessionContext = createContext<PauseSession | null>(null);

export function usePauseSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("usePauseSession needs PauseSessionProvider");
  return value;
}

export function PauseSessionProvider({ children }: { children: ReactNode }) {
  // The player sounding now. Two players take turns (SWAP_BLEND_SECONDS):
  // this one, and the spare one the next file loads in.
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playersRef = useRef<[HTMLAudioElement | null, HTMLAudioElement | null]>([null, null]);
  const spareOf = (audio: HTMLAudioElement | null) => {
    const [first, second] = playersRef.current;
    return audio === first ? second : first;
  };
  const firstPlayer = useCallback((element: HTMLAudioElement | null) => {
    playersRef.current[0] = element;
    if (element && !audioRef.current) audioRef.current = element;
  }, []);
  const secondPlayer = useCallback((element: HTMLAudioElement | null) => {
    playersRef.current[1] = element;
  }, []);
  const [record, setRecord] = useState<PauseRecord | null>(null);
  const [phase, setPhase] = useState<SessionPhase>("transition");
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [finished, setFinished] = useState(false);
  // You -> Preferences -> Ambient sound and Frequency, read when a Pause loads.
  const [frequencyOn, setFrequencyOn] = useState(false);
  const [ambientOn, setAmbientOn] = useState(true);
  // Built-in library sound and undertone strength, switchable live.
  const [builtInSoundId, setBuiltInSoundId] = useState<BuiltInSoundId | null>(null);
  const [undertone, setUndertone] = useState<UndertoneLevel>("balanced");
  const [aacFailed, setAacFailed] = useState(false);
  const [renderFailed, setRenderFailed] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  // Play was pressed on the lock screen and hasn't started yet.
  const wantsPlayRef = useRef(false);
  // Ignore the audio element's own pause event while we swap sources, so a
  // sound change never stops the Pause clock.
  const switchingRef = useRef(false);
  // The first tap unlocks sound for Safari (lib/audio-unlock.ts); its silent
  // sample must not count as the Pause playing or pausing.
  const unlockingRef = useRef(0);
  const unlockedPlayersRef = useRef(new WeakSet<HTMLAudioElement>());
  // The source already retried once on its own after a failed download.
  const autoRetriedRef = useRef("");
  // A play() that failed: say so and stop the Pause clock, so the screen
  // never shows a Pause running in silence. Only if that file is still the
  // one loaded (a newer choice may have replaced it).
  const playFailed = useCallback((audio: HTMLAudioElement, src: string) => {
    if (audio.src !== src) return;
    setAudioError(true);
    setPlaying(false);
  }, []);
  useEffect(() => {
    // Both players: the spare one starts the next file later, maybe with
    // the phone locked, so it needs the tap too.
    const unlock = () => {
      unlockSharedAudio();
      if (unlockingRef.current) return;
      const unlocked = unlockedPlayersRef.current;
      for (const audio of playersRef.current) {
        if (!audio || unlocked.has(audio)) continue;
        // Already playing: it was started by a tap, so it's unlocked.
        if (!audio.paused) {
          unlocked.add(audio);
          continue;
        }
        if (audio.getAttribute("src")) continue;
        const silent = silentClipUrl();
        unlockingRef.current += 1;
        audio.src = silent;
        audio
          .play()
          .then(() => {
            unlocked.add(audio);
            if (audio.src === silent) audio.pause();
          })
          .catch(() => {})
          .finally(() => {
            if (audio.src === silent) audio.removeAttribute("src");
            unlockingRef.current -= 1;
          });
      }
    };
    for (const type of UNLOCK_EVENTS) document.addEventListener(type, unlock, { capture: true, passive: true });
    return () => {
      for (const type of UNLOCK_EVENTS) document.removeEventListener(type, unlock, { capture: true });
    };
  }, []);
  const closingStartedRef = useRef(false);
  const closingFadeStartedRef = useRef(false);
  const closingTimerRef = useRef<number | undefined>(undefined);

  const pathname = usePathname();
  const [backTo, setBackTo] = useState("/");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (pathname && !pathname.startsWith("/pause/player")) setBackTo(pathname);
  }, [pathname]);

  // What a Pause plays: a built-in library sound with the frequency as a
  // soft undertone beneath it, or an admin-uploaded sound tuned to the
  // frequency (the server's rendering once ready, the original tuned live
  // until then). No sound, or Ambient sound off: a soft tone on its own.
  const builtIn = Boolean(record?.builtInSoundId);
  // Several centres: the one playing now gives the frequency.
  const stops = record?.blocks && record.blocks.length > 1 ? record.blocks : null;
  const stopPlaying = stops && record ? stopNow(record, elapsed) : null;
  const stopIndex = stopPlaying?.index ?? 0;
  const pauseHz = stops ? stops[stopIndex].hz : record ? parseFrequencyHz(record.frequencyLabel) : null;
  // What plays is always at this Pause's frequency: a tuned recording with
  // no file at exactly that frequency plays Rain instead (lib/sound-library.ts).
  const builtInSound = builtIn ? playableSound(builtInSoundId ?? record?.builtInSoundId, pauseHz, Boolean(stops)) : undefined;
  // Frequency only and Binaural are the frequency itself, made here: they
  // sound whatever Tone says, at Soft, Balanced or Clear.
  const generated = builtInSound?.generated ?? null;
  const tone = frequencyOn || generated ? undertone : "off";
  const libraryUrl = builtIn ? librarySoundUrl(builtInSound, pauseHz, reachableTone(tone, savedOnly), ambientOn) : null;
  // The file carries the frequency: no tone made live beneath it. Only a
  // frequency set by hand in Admin has no file, and is still made here.
  const premixed = Boolean(libraryUrl) && !(tone !== "off" && libraryUrl === plainMixUrl(builtInSound));
  const originalUrl = builtIn ? libraryUrl : ambientOn ? (record?.ambientSoundUrl ?? null) : null;
  const targetHz = frequencyOn || generated ? pauseHz : null;
  // Rendered files come as AAC and Opus (lib/render-format.ts). If one
  // can't play, fall back: AAC, then Opus, then the original tuned live.
  const rendering =
    renderFailed || !ambientOn ? null : ((frequencyOn ? record?.ambientTunedUrl : record?.ambientPlainUrl) ?? null);
  const renderedUrl = rendering ? (aacFailed ? webmUrl(rendering) : playableRenderUrl(rendering)) : null;
  const soundUrl = renderedUrl ?? originalUrl;

  // Both follow playback exactly: audible only while the Pause is actually
  // playing and unmuted (or its sound is already playing ahead of it).
  const audible = !finished && playing && !muted && (phase === "playing" || phase === "transition");
  useToneLayer(
    builtIn ? (premixed && originalUrl ? null : targetHz) : originalUrl ? null : targetHz,
    audible && phase === "playing",
    generated ? generatedGain(undertone) : builtIn && originalUrl ? undertoneGain(undertone) : undefined,
    stops ? STOP_CROSSFADE_SECONDS : 0,
    generated === "binaural",
  );

  // Moving to the next centre: a soft haptic (the player says where).
  const lastStopRef = useRef(stopIndex);
  useEffect(() => {
    if (stopIndex === lastStopRef.current) return;
    lastStopRef.current = stopIndex;
    if (stops && phase === "playing" && stopIndex > 0) haptic("moment");
  }, [stopIndex, stops, phase]);
  const tunedSound = useTunedSound(audioRef, {
    // Library sounds play straight from the element, so they carry on with
    // the phone locked: never routed through Web Audio.
    enabled: Boolean(originalUrl) && !renderedUrl && !builtIn,
    frequencyHz: renderedUrl || builtIn ? null : targetHz,
    // A rendered file already carries the card's volume and level.
    volume: renderedUrl || builtIn ? 1 : (record?.ambientVolume ?? 1),
    muted,
    trimDb: renderedUrl ? 0 : (record?.ambientGainDb ?? 0),
  });

  // Another file, without a gap: it loads and starts in the spare player
  // while the one playing carries on, then the two swap (blended where the
  // phone allows). If it won't start (no signal, or a locked phone refuses),
  // the old one simply plays on. A newer swap replaces one still loading.
  const swapRef = useRef<{ url: string; id: number; result: Promise<SwapResult> } | null>(null);
  const swapIdRef = useRef(0);
  const blendTimerRef = useRef<number | undefined>(undefined);
  const blendingRef = useRef(false);
  const settleBlend = useCallback(() => {
    window.clearInterval(blendTimerRef.current);
    if (!blendingRef.current) return;
    blendingRef.current = false;
    tunedSound.applyToElement();
  }, [tunedSound]);
  /** Stops whatever the spare player is doing: a swap still loading, or the old file fading out. */
  const stopSpare = useCallback(() => {
    swapIdRef.current += 1;
    swapRef.current = null;
    settleBlend();
    const spare = spareOf(audioRef.current);
    if (spare && !spare.paused) spare.pause();
  }, [settleBlend]);
  const swapTo = useCallback(
    (url: string, blendSeconds = SWAP_BLEND_SECONDS): Promise<SwapResult> => {
      const wanted = new URL(url, window.location.href).href;
      if (swapRef.current?.url === wanted) return swapRef.current.result;
      const from = audioRef.current;
      const to = spareOf(from);
      if (!from || !to) return Promise.resolve("failed");
      stopSpare();
      const id = swapIdRef.current;
      // The next centre may already be waiting in it, loaded.
      if (to.src !== wanted) to.src = wanted;
      to.loop = true;
      try {
        to.currentTime = 0;
      } catch {}
      to.muted = from.muted;
      const level = from.volume;
      const blend = canSetVolume() && !from.paused;
      setVolume(to, blend ? 0 : level);
      const result = to
        .play()
        .then((): SwapResult => {
          if (id !== swapIdRef.current) return "replaced";
          swapRef.current = null;
          audioRef.current = to;
          setPlaying(true);
          if (!blend) {
            from.pause();
            tunedSound.applyToElement();
            return "done";
          }
          blendingRef.current = true;
          const startedAt = performance.now();
          const step = () => {
            const t = Math.min(1, (performance.now() - startedAt) / (blendSeconds * 1000));
            // Equal power: the loudness holds steady through the blend.
            setVolume(to, level * Math.sin((t * Math.PI) / 2));
            setVolume(from, level * Math.cos((t * Math.PI) / 2));
            if (t < 1) return;
            from.pause();
            settleBlend();
          };
          step();
          blendTimerRef.current = window.setInterval(step, blendSeconds < 1 ? 20 : 50);
          return "done";
        })
        .catch((): SwapResult => {
          if (id !== swapIdRef.current) return "replaced";
          swapRef.current = null;
          to.pause();
          // Stopped meanwhile (a call, another app): the Pause shows it.
          if (from === audioRef.current && from.paused) setPlaying(false);
          return to.error ? "error" : "failed";
        });
      swapRef.current = { url: wanted, id, result };
      return result;
    },
    [stopSpare, settleBlend, tunedSound],
  );

  // Kept current for callbacks that outlive a render (timers, media keys).
  const live = useRef({ record, phase, playing, soundUrl, elapsed, finished, builtIn });
  useEffect(() => {
    live.current = { record, phase, playing, soundUrl, elapsed, finished, builtIn };
  });

  const musicIsPlain = useRef(builtIn);
  useEffect(() => {
    musicIsPlain.current = builtIn && (premixed || !targetHz);
  });
  useEffect(() => restWhileLocked(() => musicIsPlain.current), []);

  // A sound that won't load, with another strength saved on the phone: play that one.
  const playSavedStrength = () => {
    const saved = getPreferences().offlineTone;
    if (!builtIn || savedOnly || !saved || tone === "off" || saved === tone) return false;
    setSavedOnly(true);
    setPlaying(true);
    return true;
  };
  const playSavedRef = useRef(playSavedStrength);
  useEffect(() => {
    playSavedRef.current = playSavedStrength;
  });
  useEffect(() => {
    const back = () => setSavedOnly(false);
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, []);

  const stopAudio = useCallback(
    (fadeSeconds: number) => {
      stopSpare();
      const audio = audioRef.current;
      if (!audio || audio.paused) return;
      if (fadeSeconds <= 0) {
        audio.pause();
        return;
      }
      tunedSound.fadeOut(fadeSeconds);
      const src = audio.src;
      window.setTimeout(() => {
        if (audio.src === src) audio.pause();
      }, fadeSeconds * 1000);
    },
    [tunedSound, stopSpare],
  );

  const reset = useCallback(() => {
    window.clearTimeout(closingTimerRef.current);
    closingStartedRef.current = false;
    closingFadeStartedRef.current = false;
    switchingRef.current = false;
    setPhase("transition");
    setElapsed(0);
    setPlaying(false);
    setMuted(false);
    setAudioError(false);
    setFinished(false);
    setAacFailed(false);
    setRenderFailed(false);
    setSavedOnly(false);
    wantsPlayRef.current = false;
  }, []);

  const load = useCallback(
    (id: string, options: { resumeAt?: number } = {}) => {
      if (live.current.record?.id === id) return;
      const stored = getPauseRecord(id);
      const found = stored ? withChosenLength(stored) : null;
      if (found && found !== stored) updatePauseRecord(id, { playFor: found.playFor, durationSeconds: found.durationSeconds, blocks: found.blocks, openFrom: found.openFrom });
      // Another Pause was playing: it steps aside for this one.
      stopAudio(HANDOVER_FADE_SECONDS);
      reset();
      const resumeAt = found ? Math.min(Math.max(0, options.resumeAt ?? 0), found.durationSeconds - 1) : 0;
      setElapsed(resumeAt);
      const preferences = getPreferences();
      setFrequencyOn(preferences.soundToneLayerEnabled);
      setAmbientOn(preferences.soundAmbientEnabled);
      setUndertone(found?.undertone ?? preferences.undertone);
      setBuiltInSoundId(found?.builtInSoundId ?? null);
      setRecord(found);
      live.current = { ...live.current, record: found, phase: "transition", playing: false, finished: false, elapsed: resumeAt };
    },
    [reset, stopAudio],
  );

  const clear = useCallback(() => {
    stopAudio(0);
    for (const audio of playersRef.current) audio?.removeAttribute("src");
    reset();
    setRecord(null);
    live.current = { ...live.current, record: null, phase: "transition", playing: false, finished: false };
  }, [reset, stopAudio]);

  // The funnel (lib/analytics.ts): each Pause once it has really played
  // (10 seconds, the free-Pause rule, so opening one and leaving isn't
  // counted), and once when it reaches the check in. Which kind, never
  // what was said.
  const trackedRef = useRef<{ started: string | null; completed: string | null }>({ started: null, completed: null });
  const playedEnough = elapsed >= FREE_PAUSE_COUNT_SECONDS;
  useEffect(() => {
    if (!record) return;
    const props = { kind: record.pauseType, centres: record.blocks?.length ?? 1, card: record.cardId ?? null };
    if (phase === "playing" && playedEnough && trackedRef.current.started !== record.id) {
      trackedRef.current.started = record.id;
      track("pause_started", props);
      // Signed out, the guest Pause: the landing page's version code only, never a feeling.
      if (!getAccount()) track("guest_pause_started", guestProps(record));
    }
    if (phase === "checkin" && trackedRef.current.started === record.id && trackedRef.current.completed !== record.id) {
      trackedRef.current.completed = record.id;
      track("pause_completed", props);
      if (!getAccount()) track("guest_pause_completed", guestProps(record));
    }
  }, [phase, record, playedEnough]);

  // Signed out: how far the guest Pause got, at 25, 50 and 75% (ours and
  // Meta's), once each. The version code and the step, nothing else.
  const progressRef = useRef<{ id: string | null; sent: number[] }>({ id: null, sent: [] });
  const total = record ? totalSeconds(record) : 0;
  const progressStep = total > 0 ? [75, 50, 25].find((step) => elapsed >= (total * step) / 100) ?? 0 : 0;
  useEffect(() => {
    if (!record || !progressStep || getAccount()) return;
    if (progressRef.current.id !== record.id) progressRef.current = { id: record.id, sent: [] };
    for (const step of [25, 50, 75]) {
      if (step > progressStep || progressRef.current.sent.includes(step)) continue;
      progressRef.current.sent.push(step);
      track("guest_pause_progress", { ...guestProps(record), progress: step });
      funnelStep(step === 25 ? "progress_25" : step === 50 ? "progress_50" : "progress_75");
    }
  }, [progressStep, record]);

  // The ad funnel (lib/funnel.ts): signed out, the guest Pause played to its
  // end (not ended early), once.
  const playedToEnd = phase === "checkin" && total > 0 && elapsed >= total - 5;
  useEffect(() => {
    if (record && playedToEnd && !getAccount()) funnelStep("completion");
  }, [playedToEnd, record]);

  // Meta's Lead (lib/meta-pixel.ts): signed out, the guest Calm Pause has
  // started playing. Once per Pause, nothing else about it.
  // Only once the sound is really heard: its file is playing and moving on
  // (one that never loads sends nothing). Checked each second until then.
  const leadRef = useRef<string | null>(null);
  const [leadCheck, setLeadCheck] = useState(0);
  useEffect(() => {
    if (!record || phase !== "playing" || !playing || getAccount() || leadRef.current === record.id) return;
    const audio = audioRef.current;
    if (soundUrl && (!audio || audio.paused || audio.currentTime < 0.3 || audio.error)) {
      const timer = window.setTimeout(() => setLeadCheck((n) => n + 1), 500);
      return () => window.clearTimeout(timer);
    }
    leadRef.current = record.id;
    pixelEvent("Lead", { params: guestParams(record) });
    // The same moment on our server's funnel: the sound really started.
    funnelStep("calm_start");
  }, [phase, playing, record, soundUrl, leadCheck]);

  // A free Pause is used once it has played 10 seconds (founder, 16 Dec
  // 2026); it can still be finished. The server records it
  // (lib/trial.ts).
  const countedRef = useRef<string | null>(null);
  const pastCount = elapsed >= FREE_PAUSE_COUNT_SECONDS;
  const wholeSeconds = Math.floor(elapsed);
  useEffect(() => {
    if (!record || !pastCount || phase !== "playing" || countedRef.current === record.id) return;
    // Signed out: the guest Pause is used on this device (lib/guest-pause.ts),
    // only once its sound has really been heard (the same check as Meta's
    // Lead above): a sound that never loaded leaves it free to try again.
    if (!getAccount()) {
      if (leadRef.current !== record.id) return;
      countedRef.current = record.id;
      countGuestPause(record.id);
      return;
    }
    const kind = freeKindOf(record);
    if (!kind || !isFreePause(record) || freePauseCounted(record)) return;
    countedRef.current = record.id;
    void countFreePause(kind, record.id);
    // Each second, signed out: the guest Pause waits for its sound.
  }, [pastCount, phase, record, wholeSeconds]);

  // Only a Pause without "I'm ready" moves on by itself: the Ground Pause
  // after its brief "Get comfortable", Happening now at once.
  useEffect(() => {
    if (phase !== "transition" || !record || record.requiresArrive || finished) return;
    const delayMs = record.arrivalGuidance.length > 0 ? COMFORTABLE_SECONDS * 1000 : 0;
    const timer = window.setTimeout(() => {
      haptic("moment");
      setPhase("playing");
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [phase, record, finished]);


  // Start playback on entering the playing phase.
  useEffect(() => {
    if (phase !== "playing" || !record) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAudioError(false);
    autoRetriedRef.current = "";
    const audio = audioRef.current;
    if (!soundUrl || !audio) {
      // Tone only: there is no file to load, so the Pause clock starts now.
      setPlaying(true);
      return;
    }
    // Already playing from letting it out: carry on, don't start over.
    if (!audio.paused && audio.src === new URL(soundUrl, window.location.href).href) {
      setPlaying(true);
      return;
    }
    audio.src = soundUrl;
    audio.loop = true;
    audio.currentTime = 0;
    tunedSound.resume();
    tunedSound.fadeIn(SOUND_FADE_IN_SECONDS);
    const startedWith = audio.src;
    audio
      .play()
      .then(() => setPlaying(true))
      .catch((error: unknown) => {
        if (audio.src !== startedWith) return;
        if (audio.error && playSavedRef.current()) return;
        setPlaying(false);
        // Started without a tap on this page (the landing page's one-tap
        // guest Pause) and the phone wants one: the play button, no error.
        if (record.guestStart && !audio.error && error instanceof DOMException && error.name === "NotAllowedError") return;
        setAudioError(true);
      });
    // Only on entering "playing" for a given record: volume and mute are
    // applied by useTunedSound, not by restarting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, record?.id]);

  // The next chakra, another strength, or a rendered file instead of the
  // live original: on to that file without stopping the Pause. A locked
  // phone may refuse the change, or it won't load; then the sound playing
  // carries on (never silence) and the change is made once the screen or
  // the connection is back.
  const [retrySwitch, setRetrySwitch] = useState(0);
  const inPlaceRef = useRef("");
  useEffect(() => {
    const audio = audioRef.current;
    if (phase !== "playing" || !audio) return;
    if (!soundUrl) {
      // The sound and the frequency both off.
      stopSpare();
      if (builtIn && audio.getAttribute("src") && !audio.paused) {
        switchingRef.current = true;
        audio.pause();
        audio.removeAttribute("src");
        window.setTimeout(() => {
          switchingRef.current = false;
        }, 0);
      }
      return;
    }
    if (!audio.getAttribute("src") && !live.current.playing) return;
    const wanted = new URL(soundUrl, window.location.href).href;
    if (audio.src === wanted) return;
    const before = audio.getAttribute("src") ? audio.src : null;
    const wasPlaying = live.current.playing;
    // A library sound while playing: through the spare player, no gap.
    // If a locked phone wouldn't start the spare one, the file changes in
    // the player already sounding instead (a short gap, as before).
    if (builtIn && before && wasPlaying && !audio.paused && inPlaceRef.current !== wanted) {
      let gone = false;
      void swapTo(wanted).then((result) => {
        if (gone || result === "done" || result === "replaced") {
          if (result === "done") setAudioError(false);
          return;
        }
        if (result === "error" && playSavedRef.current()) return;
        if (result === "failed" && document.visibilityState === "hidden") {
          inPlaceRef.current = wanted;
          setRetrySwitch((count) => count + 1);
          return;
        }
        // The old file plays on; try again once the screen or the signal is back.
        const again = () => setRetrySwitch((count) => count + 1);
        document.addEventListener("visibilitychange", again, { once: true });
        window.addEventListener("online", again, { once: true });
      });
      return () => {
        gone = true;
      };
    }
    stopSpare();
    const at = audio.currentTime;
    switchingRef.current = true;
    const settle = () => {
      switchingRef.current = false;
    };
    audio.src = wanted;
    audio.loop = true;
    if (!builtIn) audio.currentTime = at;
    if (!wasPlaying) {
      window.setTimeout(settle, 0);
      return;
    }
    tunedSound.resume();
    tunedSound.fadeIn(SOUND_RESUME_FADE_SECONDS);
    audio
      .play()
      .then(() => {
        settle();
        setAudioError(false);
      })
      .catch(() => {
        // A newer change took over: it settles for itself.
        if (audio.src !== wanted) return;
        if (audio.error && playSavedRef.current()) return;
        if (builtIn && before) {
          audio.src = before;
          audio
            .play()
            .then(settle)
            .catch(() => {
              settle();
              playFailed(audio, before);
            });
          const again = () => setRetrySwitch((count) => count + 1);
          document.addEventListener("visibilitychange", again, { once: true });
          window.addEventListener("online", again, { once: true });
          return;
        }
        settle();
        playFailed(audio, wanted);
      });
  }, [phase, soundUrl, builtIn, tunedSound, playFailed, retrySwitch, swapTo, stopSpare]);

  // Fetched as a Pause starts (the service worker keeps them), so a change
  // is near instant, with a weak signal or a locked phone too: first every
  // file this Pause will play (each centre's, with several), then the other
  // sounds you can switch to at the frequency playing now. Not those with
  // the phone's data saver on.
  const chosenSoundId = builtInSoundId ?? record?.builtInSoundId ?? null;
  const upcoming =
    builtIn && phase === "playing"
      ? [
          ...(stops ?? []).map((stop) => librarySoundUrl(builtInSound, stop.hz, reachableTone(tone, savedOnly), ambientOn)),
          ...(saveData()
            ? []
            : BUILT_IN_SOUNDS.filter((sound) => sound.id !== builtInSound?.id && soundFits(sound, pauseHz, Boolean(stops))).map((sound) =>
                librarySoundUrl(sound, pauseHz, reachableTone(frequencyOn || sound.generated ? undertone : "off", savedOnly), true),
              )),
        ].join("|")
      : "";
  useEffect(() => {
    if (!upcoming) return;
    const cancel = new AbortController();
    // A moment after the sound starts, so it never slows its own start.
    const timer = window.setTimeout(() => {
      void (async () => {
        for (const url of new Set(upcoming.split("|").filter(Boolean))) {
          if (cancel.signal.aborted) return;
          await fetch(url, { signal: cancel.signal })
            .then((response) => response.arrayBuffer())
            .catch(() => {});
        }
      })();
    }, PREFETCH_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
      cancel.abort();
    };
  }, [upcoming]);

  // The next centre's file waits loaded in the spare player before its turn,
  // so the swap starts it at once.
  const nextStop = stops && phase === "playing" && builtIn ? stops[(stopIndex + 1) % stops.length] : null;
  const nextStopUrl =
    nextStop && (stopIndex + 1 < (stops?.length ?? 0) || (record && isOpen(record)))
      ? librarySoundUrl(playableSound(chosenSoundId, nextStop.hz, true), nextStop.hz, reachableTone(tone, savedOnly), ambientOn)
      : null;
  const nextStopSoon = Boolean(stopPlaying) && stopPlaying!.startsAt + stopPlaying!.seconds - elapsed <= NEXT_STOP_READY_SECONDS;
  useEffect(() => {
    if (!nextStopUrl || !nextStopSoon || swapRef.current || blendingRef.current) return;
    const spare = spareOf(audioRef.current);
    const wanted = new URL(nextStopUrl, window.location.href).href;
    if (!spare || !spare.paused || spare.src === wanted) return;
    spare.src = wanted;
    spare.loop = true;
    spare.load();
  }, [nextStopUrl, nextStopSoon]);

  // The sound's repeat, without the browser's gap (LOOP_READY_SECONDS).
  const nextStopSoonRef = useRef(false);
  useEffect(() => {
    nextStopSoonRef.current = Boolean(nextStopUrl) && nextStopSoon;
  });
  useEffect(() => {
    if (phase !== "playing" || !playing || !builtIn) return;
    const check = () => {
      const current = audioRef.current;
      if (!current || current.paused || swapRef.current || blendingRef.current || closingFadeStartedRef.current) return;
      const { duration, currentTime } = current;
      if (!Number.isFinite(duration) || duration < 10) return;
      const spare = spareOf(current);
      if (!spare || !spare.paused) return;
      const left = duration - currentTime;
      if (spare.src !== current.src) {
        // The next centre may be waiting in it: that change comes first.
        if (left > LOOP_READY_SECONDS || nextStopSoonRef.current) return;
        spare.src = current.src;
        spare.loop = true;
        spare.load();
        return;
      }
      const blend = canSetVolume();
      if (left <= (blend ? LOOP_BLEND_SECONDS : LOOP_SWITCH_SECONDS)) void swapTo(current.src, LOOP_BLEND_SECONDS);
    };
    const timer = window.setInterval(check, 25);
    return () => window.clearInterval(timer);
  }, [phase, playing, builtIn, swapTo]);

  // A rendered file that can't play: carry on with the next one instead of
  // showing an error (the Opus version, then the original tuned live).
  const handleAudioError = () => {
    const audio = audioRef.current;
    if (!audio || !audio.getAttribute("src") || unlockingRef.current || audio.src.startsWith("blob:")) return;
    // Already moved on to another file.
    if (!audio.error) return;
    if (playSavedStrength()) return;
    const retryWith = (url: string) => {
      const at = audio.currentTime;
      audio.src = url;
      audio.currentTime = at;
      tunedSound.resume();
      audio
        .play()
        .then(() => {
          setAudioError(false);
          setPlaying(true);
        })
        .catch(() => playFailed(audio, new URL(url, window.location.href).href));
    };
    const current = audio.src;
    const onRendering = new URL(current || "/", window.location.href).pathname.startsWith("/api/sounds/renders/");
    if (onRendering && !isWebmUrl(current)) {
      markAacUnplayable();
      setAacFailed(true);
      retryWith(webmUrl(current));
      return;
    }
    if (onRendering && originalUrl) {
      setRenderFailed(true);
      retryWith(originalUrl);
      return;
    }
    // Try the same file once more by itself before asking for a tap.
    if (autoRetriedRef.current !== current) {
      autoRetriedRef.current = current;
      window.setTimeout(() => {
        if (audio.src !== current || !audio.error) return;
        reloadIfFailed(audio);
        tunedSound.resume();
        audio
          .play()
          .then(() => {
            setAudioError(false);
            setPlaying(true);
          })
          .catch(() => playFailed(audio, current));
      }, AUTO_RETRY_MS);
    }
    setAudioError(true);
  };

  const begin = useCallback(() => {
    if (!live.current.record) return;
    haptic("moment");
    setPhase("playing");
  }, []);

  // Keeps a change to the Pause's length, on screen and in its record.
  const saveTiming = useCallback((next: PauseRecord) => {
    setRecord(next);
    live.current = { ...live.current, record: next };
    updatePauseRecord(next.id, { playFor: next.playFor, durationSeconds: next.durationSeconds, blocks: next.blocks, openFrom: next.openFrom });
  }, []);

  const endEarly = useCallback(() => {
    haptic("tap");
    stopSpare();
    audioRef.current?.pause();
    window.clearTimeout(closingTimerRef.current);
    const { record: current, elapsed: at } = live.current;
    // Played until stopped: now its length is known.
    if (current && isOpen(current)) updatePauseRecord(current.id, { durationSeconds: Math.max(60, Math.round(at)) });
    setPhase("checkin");
  }, [stopSpare]);

  const choosePlayFor = useCallback(
    (playFor: PlayFor) => {
      const { record: current, elapsed: at, phase: now } = live.current;
      const slot = current ? playForSlot(current) : null;
      if (!current || !slot || (now !== "transition" && now !== "playing")) return;
      if (!isShortPlay(playFor) && !canPlayLonger()) return;
      if (!getAccount() && playFor !== GUEST_PAUSE_SECONDS) return;
      if (!stillFits(playFor, at)) return;
      haptic("tap");
      updatePreferences({ playFor: { ...getPreferences().playFor, [slot]: playFor } });
      saveTiming(withPlayFor(current, playFor, at));
      // Already fading towards the old end: come back up.
      if (closingFadeStartedRef.current) {
        closingFadeStartedRef.current = false;
        tunedSound.fadeIn(SOUND_RESUME_FADE_SECONDS);
      }
    },
    [saveTiming, tunedSound],
  );

  // Skip frequency: straight to the next centre's start (the clock jumps,
  // time listened doesn't); the last or only centre ends the Pause.
  const skipFrequency = useCallback(() => {
    const { record: current, elapsed: at } = live.current;
    if (!stops || (stopIndex >= stops.length - 1 && !(current && isOpen(current)))) {
      endEarly();
      return;
    }
    haptic("tap");
    // Going round until it's stopped: the next one's turn begins now.
    if (current && isOpen(current)) {
      saveTiming({ ...current, openFrom: { elapsed: at, index: (stopIndex + 1) % stops.length } });
      return;
    }
    const next = stops.slice(0, stopIndex + 1).reduce((sum, stop) => sum + stop.seconds, 0);
    setElapsed(next);
    live.current = { ...live.current, elapsed: next };
  }, [stops, stopIndex, endEarly, saveTiming]);

  // Natural completion: a brief quiet closing beat before the check-in.
  // Wherever you are in the app, the sound has already faded by now.
  const beginClosing = useCallback(() => {
    stopSpare();
    audioRef.current?.pause();
    haptic("moment");
    setPhase("closing");
    closingTimerRef.current = window.setTimeout(() => setPhase("checkin"), CLOSING_BEAT_MS);
  }, [stopSpare]);

  // Time actually listened, saved to the Pause record (lib/listening.ts):
  // Journey shows it, and a Practice day counts by it.
  const unsavedListeningRef = useRef(0);
  const saveListening = useCallback(() => {
    const seconds = unsavedListeningRef.current;
    const current = live.current.record;
    unsavedListeningRef.current = 0;
    if (!current || seconds <= 0) return;
    recordListening(current.id, seconds, live.current.elapsed);
    if (current.pauseType === "practice") settlePracticeDays();
  }, []);
  useEffect(() => {
    window.addEventListener("pagehide", saveListening);
    return () => window.removeEventListener("pagehide", saveListening);
  }, [saveListening]);

  // The Pause clock adds real elapsed time on each tick rather than
  // counting ticks: browsers slow timers in hidden tabs and on locked
  // phones. Time spent paused is excluded.
  useEffect(() => {
    if (phase !== "playing" || !playing || !record) return;
    const total = totalSeconds(record);
    let last = Date.now();
    const tick = () => {
      const now = Date.now();
      const delta = (now - last) / 1000;
      last = now;
      unsavedListeningRef.current += Math.max(0, Math.min(delta, total - live.current.elapsed));
      if (unsavedListeningRef.current >= LISTENING_SAVE_SECONDS) saveListening();
      setElapsed((current) => {
        const next = Math.min(total, current + delta);
        // The end of the Pause: once (an updater can run twice in dev).
        if (next >= total && !closingStartedRef.current) {
          closingStartedRef.current = true;
          window.setTimeout(beginClosing, 0);
        }
        return next;
      });
    };
    const interval = window.setInterval(tick, 1000);
    // With the phone locked the timer may stop while the music plays; the
    // track itself still reports, so the chakras change and a timed Pause
    // ends on time.
    const onTrack = () => {
      if (Date.now() - last > 1500) tick();
    };
    const players = playersRef.current.filter((player): player is HTMLAudioElement => Boolean(player));
    for (const player of players) player.addEventListener("timeupdate", onTrack);
    return () => {
      window.clearInterval(interval);
      for (const player of players) player.removeEventListener("timeupdate", onTrack);
      saveListening();
    };
  }, [phase, playing, record, beginClosing, saveListening]);

  // The closing fade starts once the remaining time is within it, at the
  // level the fade would have reached by then.
  useEffect(() => {
    if (phase !== "playing" || !playing || !record || !soundUrl || closingFadeStartedRef.current) return;
    const fadeSeconds = soundFadeOutSeconds(record);
    const remaining = Math.max(0, record.durationSeconds - elapsed);
    if (fadeSeconds > 0 && remaining <= fadeSeconds) {
      closingFadeStartedRef.current = true;
      tunedSound.fadeOut(remaining, (remaining / fadeSeconds) ** 2);
    }
  }, [phase, playing, record, soundUrl, elapsed, tunedSound]);

  // Always interactive, even after a load failure.
  const togglePlayback = useCallback(() => {
    const { record: current, playing: isPlaying, soundUrl: url, elapsed: at } = live.current;
    haptic("tap");
    if (!url) {
      setPlaying(!isPlaying);
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    wantsPlayRef.current = false;
    if (isPlaying) {
      stopSpare();
      audio.pause();
      return;
    }
    // No file yet, or a sound chosen just before pausing that hadn't started.
    if (!audio.getAttribute("src") || (live.current.builtIn && audio.src !== new URL(url, window.location.href).href)) {
      audio.src = url;
      audio.loop = true;
    } else reloadIfFailed(audio);
    tunedSound.resume();
    // Resuming inside the closing fade rejoins it where it left off.
    const fadeSeconds = current ? soundFadeOutSeconds(current) : 0;
    const remaining = current ? Math.max(0, totalSeconds(current) - at) : Infinity;
    if (fadeSeconds > 0 && remaining <= fadeSeconds) {
      closingFadeStartedRef.current = true;
      tunedSound.fadeOut(remaining, (remaining / fadeSeconds) ** 2);
    } else tunedSound.fadeIn(SOUND_RESUME_FADE_SECONDS);
    const src = audio.src;
    audio
      .play()
      .then(() => {
        setAudioError(false);
        // The first tap on this page may also be unlocking the spare player,
        // which hides this one's "playing" event: say so here as well.
        if (audioRef.current === audio && !audio.paused) setPlaying(true);
      })
      .catch(() => playFailed(audio, src));
  }, [tunedSound, playFailed, stopSpare]);

  // Play on the lock screen or headphones. An iPhone may refuse it, or have
  // dropped the file, after another app used the sound: load the file again,
  // and if that's refused too, play as soon as the app is open.
  const playFromControls = useCallback(() => {
    const { phase: now, soundUrl: url, finished: done } = live.current;
    if (done || (now !== "playing" && now !== "transition")) return;
    const audio = audioRef.current;
    if (!url || !audio) {
      setPlaying(true);
      return;
    }
    if (!audio.getAttribute("src") || (live.current.builtIn && audio.src !== new URL(url, window.location.href).href)) audio.src = url;
    audio.loop = true;
    const src = audio.src;
    const at = audio.currentTime;
    const started = () => {
      wantsPlayRef.current = false;
      setAudioError(false);
      setPlaying(true);
    };
    wantsPlayRef.current = true;
    tunedSound.fadeIn(SOUND_RESUME_FADE_SECONDS);
    if (document.visibilityState === "visible") tunedSound.resume();
    audio
      .play()
      .then(started)
      .catch(() => {
        if (!wantsPlayRef.current || audio.src !== src) return;
        audio.load();
        audio.currentTime = at;
        return audio.play().then(started);
      })
      .catch(() => setPlaying(false));
  }, [tunedSound]);
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === "visible" && wantsPlayRef.current) playFromControls();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [playFromControls]);

  const restart = useCallback(() => {
    const current = live.current.record;
    if (!current) return;
    haptic("tap");
    closingFadeStartedRef.current = false;
    // From the first chakra, its length shared evenly again.
    if (current.playFor) saveTiming(withPlayFor(current, current.playFor));
    if (!live.current.soundUrl) {
      setElapsed(0);
      setPlaying(true);
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    reloadIfFailed(audio);
    audio.currentTime = 0;
    setElapsed(0);
    tunedSound.resume();
    tunedSound.fadeIn(SOUND_FADE_IN_SECONDS);
    const src = audio.src;
    audio
      .play()
      .then(() => {
        setAudioError(false);
        setPlaying(true);
      })
      .catch(() => playFailed(audio, src));
  }, [tunedSound, playFailed, saveTiming]);

  const toggleMute = useCallback(() => {
    haptic("tap");
    setMuted((current) => !current);
  }, []);

  // Switch the library sound live, carrying on without stopping the Pause.
  // The choice also becomes the default for the next Pause.
  const chooseSound = (id: BuiltInSoundId) => {
    haptic("tap");
    setBuiltInSoundId(id);
    // Picking a sound means you want to hear it, even with Ambient sound off.
    setAmbientOn(true);
    updatePreferences({ defaultSound: id, soundAmbientEnabled: true });
    const audio = audioRef.current;
    const next = playableSound(id, pauseHz, Boolean(stops));
    const nextUrl = librarySoundUrl(next, pauseHz, reachableTone(frequencyOn || next.generated ? undertone : "off"), true);
    // Also while the sound plays ahead of the Pause: you choose by ear.
    if (!audio || (phase !== "playing" && audio.paused)) return;
    if (!nextUrl) {
      stopSpare();
      switchingRef.current = true;
      audio.pause();
      audio.removeAttribute("src");
      window.setTimeout(() => {
        switchingRef.current = false;
      }, 0);
      return;
    }
    // Paused: the new sound is simply ready for Play.
    if (!playing || audio.paused || !audio.getAttribute("src")) {
      stopSpare();
      audio.src = nextUrl;
      audio.loop = true;
      if (playing) {
        tunedSound.resume();
        audio.play().catch(() => playFailed(audio, audio.src));
      }
      return;
    }
    // Started inside this tap, so a phone allows it. The old sound plays on
    // until the new one is ready (the switch above follows it, and handles a refusal).
    void swapTo(nextUrl);
  };

  // The Sound sheet's Tone: Off, or how present the frequency is. One
  // setting with You → Preferences → Frequency.
  const chooseTone = (tone: ToneSetting) => {
    haptic("tap");
    // Frequency only and Binaural: just how loud, leaving the undertone
    // setting for the other sounds as it was.
    if (generated) {
      if (tone === "off") return;
      setUndertone(tone);
      updatePreferences({ undertone: tone });
      return;
    }
    if (tone === "off") {
      setFrequencyOn(false);
      updatePreferences({ soundToneLayerEnabled: false });
      return;
    }
    setFrequencyOn(true);
    setUndertone(tone);
    updatePreferences({ soundToneLayerEnabled: true, undertone: tone });
  };

  const finish = useCallback(() => {
    stopAudio(0);
    setFinished(true);
    live.current = { ...live.current, finished: true };
  }, [stopAudio]);

  const release = useCallback(() => {
    const { finished: done, phase: now, playing: isPlaying } = live.current;
    const audio = audioRef.current;
    const soundAhead = Boolean(audio && !audio.paused);
    if (done || (now === "transition" && !isPlaying && !soundAhead)) clear();
  }, [clear]);

  // Lock screen and headphone controls.
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    const media = navigator.mediaSession;
    if (!record || finished) {
      media.metadata = null;
      media.playbackState = "none";
      return;
    }
    if (typeof MediaMetadata !== "undefined") {
      media.metadata = new MediaMetadata({
        title: plainTitle(record.title),
        artist: stops
          ? `${CENTRE_NAME[stops[stopIndex].chakraId]} · ${stops[stopIndex].hz} Hz`
          : [record.chakraName.replace(/ Chakra$/, ""), record.frequencyLabel].filter(Boolean).join(" · "),
        album: "Inner Pause",
        artwork: [
          { src: brandIcons.icon192, sizes: "192x192", type: "image/png" },
          { src: brandIcons.icon512, sizes: "512x512", type: "image/png" },
        ],
      });
    }
    // The audio element itself says whether it's playing: after another app
    // (YouTube, a call) took the sound, the phone may have frozen the page
    // before our own state caught up.
    const pause = () => {
      wantsPlayRef.current = false;
      stopSpare();
      const audio = audioRef.current;
      if (audio && !audio.paused) audio.pause();
      else setPlaying(false);
    };
    try {
      media.setActionHandler("play", playFromControls);
      media.setActionHandler("pause", pause);
    } catch {}
    return () => {
      try {
        media.setActionHandler("play", null);
        media.setActionHandler("pause", null);
      } catch {}
    };
  }, [record, finished, playFromControls, stops, stopIndex, stopSpare]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator) || !record || finished) return;
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }, [playing, record, finished]);

  // The lock screen's time bar: the whole Pause (10 minutes, a Moment's 3, 5
  // or 7), not the sound clip looping under it (about 30 seconds), which is
  // what a phone shows when it isn't told. Set on play and pause, and again
  // every few seconds so it never drifts from the Pause's own clock.
  const positionStep = Math.floor(elapsed / 5);
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator) || !record || finished) return;
    const media = navigator.mediaSession;
    if (typeof media.setPositionState !== "function") return;
    const duration = Math.max(1, totalSeconds(record));
    try {
      const position = Math.min(duration, Math.max(0, live.current.elapsed));
      media.setPositionState({ duration: duration === Infinity ? openDuration(position) : duration, position, playbackRate: 1 });
    } catch {}
  }, [record, finished, playing, positionStep]);

  // Only the player sounding now speaks for the Pause.
  const onPlayerPlay = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (event.currentTarget === audioRef.current && !unlockingRef.current) setPlaying(true);
  };
  const onPlayerPause = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (event.currentTarget === audioRef.current && !switchingRef.current && !unlockingRef.current && !swapRef.current) setPlaying(false);
  };
  const onPlayerError = (event: SyntheticEvent<HTMLAudioElement>) => {
    if (event.currentTarget === audioRef.current) handleAudioError();
  };

  const value: PauseSession = {
    record,
    phase,
    elapsed,
    playing,
    muted,
    audioError,
    finished,
    frequencyOn,
    undertone,
    builtIn,
    // The sound actually playing (a retired or unavailable choice resolved).
    builtInSoundId: builtInSound?.id ?? builtInSoundId,
    stops,
    stopIndex,
    stopStartsAt: stopPlaying?.startsAt ?? 0,
    stopSeconds: stopPlaying?.seconds ?? 0,
    canChooseLength: Boolean(record && playForSlot(record) && getAccount()),
    choosePlayFor,
    pauseHz,
    targetHz,
    hasSoundFile: Boolean(originalUrl),
    renderedFile: Boolean(renderedUrl),
    backTo,
    load,
    begin,
    togglePlayback,
    restart,
    toggleMute,
    chooseSound,
    chooseTone,
    endEarly,
    skipFrequency,
    finish,
    release,
  };

  return (
    <SessionContext.Provider value={value}>
      {children}
      {/* Two players for the whole app (one plays, the next file waits in
          the other), so the sound outlives any screen.
          crossOrigin keeps the tuning graph working if sounds are served
          from a separate API origin; same-origin is unaffected. */}
      <audio ref={firstPlayer} preload="auto" crossOrigin="anonymous" onPlay={onPlayerPlay} onPause={onPlayerPause} onError={onPlayerError} />
      <audio ref={secondPlayer} preload="auto" crossOrigin="anonymous" onPlay={onPlayerPlay} onPause={onPlayerPause} onError={onPlayerError} />
    </SessionContext.Provider>
  );
}

/** A centre's short name: "Heart", "Solar Plexus". */
export const CENTRE_NAME: Record<PauseStop["chakraId"], string> = {
  root: "Root",
  sacral: "Sacral",
  "solar-plexus": "Solar Plexus",
  heart: "Heart",
  throat: "Throat",
  "third-eye": "Third Eye",
  crown: "Crown",
};

// Copy rule (DESIGN_SYSTEM.md §14): no dashes in user-facing copy. Some
// stored titles predate the rule; show them with the centered dot instead.
export function plainTitle(title: string) {
  return title.replace(/\s+[—–-]\s+/g, " · ");
}

export function formatTime(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);
  if (hours) return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** A session worth showing outside the player: started or playing, and not yet checked in. */
export function sessionIsActive(session: PauseSession) {
  return Boolean(session.record) && !session.finished;
}
