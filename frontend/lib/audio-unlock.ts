"use client";

// Safari (iPhone, iPad and Mac) lets sound start only inside a tap. A Pause
// often starts its sound a little after the tap that opened it (the Ground
// Pause after "Get comfortable", a trial Pause after its confirm), and Safari
// then refused it: the Pause sat at 0:00 with "The sound couldn't load".
//
// So the first tap anywhere in the app unlocks sound for the rest of the
// visit: one shared Web Audio context is created and started inside that tap,
// and the app's one <audio> element plays a moment of silence. Safari then
// allows both to play later without a tap. Chrome and Firefox don't need it,
// and it does no harm there.

type AudioContextConstructor = new () => AudioContext;

let shared: AudioContext | null = null;

/** The app's one Web Audio context (the frequency tone and the tuned sound share it). */
export function sharedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (shared && shared.state !== "closed") return shared;
  const audioWindow = window as Window & { webkitAudioContext?: AudioContextConstructor };
  const Ctor: AudioContextConstructor | undefined = window.AudioContext ?? audioWindow.webkitAudioContext;
  if (!Ctor) return null;
  try {
    shared = new Ctor();
  } catch {
    shared = null;
  }
  return shared;
}

/** Starts the shared context. Inside a tap this always works; outside one it may wait for the next tap. */
export function resumeSharedAudio() {
  const ctx = shared;
  if (!ctx || ctx.state === "running" || ctx.state === "closed") return;
  void ctx.resume().catch(() => {});
}

// A tenth of a second of silence (8 kHz, 8 bit), made here rather than shipped.
let silentUrl: string | null = null;
export function silentClipUrl() {
  if (silentUrl) return silentUrl;
  const samples = 800;
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => [...value].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, "data");
  view.setUint32(40, samples, true);
  bytes.fill(128, 44);
  silentUrl = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
  return silentUrl;
}

/** Called inside a tap: starts the shared context (creating it if needed) and plays one silent sample through it. */
export function unlockSharedAudio() {
  const ctx = sharedAudioContext();
  if (!ctx) return;
  resumeSharedAudio();
  try {
    const source = ctx.createBufferSource();
    source.buffer = ctx.createBuffer(1, 1, 22050);
    source.connect(ctx.destination);
    source.start(0);
  } catch {}
}

// An iPhone shuts this context when the screen locks; the music isn't in it
// any more (it's an ordinary track), only the spoken voice is. Put it to
// sleep first, so the phone never takes the page's sound for interrupted,
// and wake it when you're back.
const isApplePhone = () => typeof navigator !== "undefined" && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

/** While `musicIsPlain()` (nothing but the voice plays through the context). Returns the clean up. */
export function restWhileLocked(musicIsPlain: () => boolean) {
  if (typeof document === "undefined" || !isApplePhone()) return () => {};
  const onChange = () => {
    if (document.visibilityState === "visible") resumeSharedAudio();
    else if (shared?.state === "running" && musicIsPlain()) void shared.suspend().catch(() => {});
  };
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/** The events Safari counts as a tap that may start sound. */
export const UNLOCK_EVENTS = ["touchend", "mousedown", "click", "keydown"] as const;
