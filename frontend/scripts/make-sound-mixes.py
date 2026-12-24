#!/usr/bin/env python3
"""Makes the ready-to-play sound files in public/audio/mixes-v2.

Each library sound already has the chakra's frequency inside it, at one
strength, so the phone plays one ordinary audio file. Mixing live in the
browser (Web Audio) went silent on a locked iPhone (founder, 18 Dec 2026).

  <sound>_<hz>_<soft|balanced|clear>.m4a   the sound with the frequency
  <sound>_off.m4a                          the sound on its own
  <tuned sound>_<hz>.m4a                   recordings that carry it already

Also writes lib/sound-mix-sizes.json, used to show the offline download's
size. Needs ffmpeg and numpy. Run from frontend/:  python3 scripts/make-sound-mixes.py
"""
import json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np

SR = 48000
HZ = [396, 417, 528, 639, 741, 852, 963]
# As lib/sound-library.ts had them live, raised with the recordings.
LOUDER = 1.8
UNDER = {"soft": 0.02, "balanced": 0.032, "clear": 0.06}
ALONE = {"soft": 0.03, "balanced": 0.05, "clear": 0.08}
SECONDS = 60
# AAC comes in blocks of 1024 samples after 2112 of run-in. A length that
# fills its last block leaves no silence at the end. The edges still fade
# for a blink (encode), so the repeat never clicks in any browser.
EXTRA = 448


def samples(seconds):
    n = seconds * SR + EXTRA
    assert (n + 2112) % 1024 == 0
    return n


TARGET_LUFS = -20.0  # clearly louder than before (about -25), with room for the voice
NATURE = ["rain", "rainforest", "waves", "wind"]
# Music made for Inner Pause (23 Dec 2026), from scratch: each recording
# loops whole (one cut, a long crossfade), so a chord or a bowl is never
# cut short.
MUSIC = {"singing-bowls": (84, 5), "soft-piano": (108, 6)}  # (loop seconds: 4 more than a multiple of 8, as samples() needs; crossfade seconds)
TUNED = {"deep-ambient": "ambient"}
# Only these names (comma separated), the rest left as they are: ONLY=singing-bowls,soft-piano
ONLY = [name for name in os.environ.get("ONLY", "").split(",") if name]
TUNED_SECONDS = 300
AUDIO = "public/audio"
# A new folder when the files change, so no phone keeps an old copy (public/sw.js).
OUT = f"{AUDIO}/mixes-v2"


def decode(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def lufs(x):
    out = subprocess.run(["ffmpeg", "-hide_banner", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-af", "ebur128", "-f", "null", "-"], input=x.astype(np.float32).tobytes(), capture_output=True).stderr.decode()
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", out)[-1])


def circular(src, seconds, pieces, fade):
    """`pieces` overlapping cuts of the recording laid round a loop: no seam, and no two cuts start alike."""
    n, xf = samples(seconds), int(fade * SR)
    step = -(-n // pieces)
    out = np.zeros((n, 2))
    length = step + xf
    spare = max(0, len(src) - length)
    up = np.sin(np.linspace(0, np.pi / 2, xf))[:, None]
    for i in range(pieces):
        start = int(spare * ((i * 0.618) % 1))
        cut = src[start : start + length].copy()
        cut[:xf] *= up
        cut[-xf:] *= up[::-1]
        np.add.at(out, (np.arange(length) + i * step) % n, cut)  # one long piece overlaps itself
    return out


def level(x, target=TARGET_LUFS):
    x = x * 10 ** ((target - lufs(x)) / 20)
    # Soft knee above -4 dBFS: a raindrop's peak never clips.
    knee = 0.63
    over = np.abs(x) > knee
    x[over] = np.sign(x[over]) * (knee + (0.89 - knee) * np.tanh((np.abs(x[over]) - knee) / (0.89 - knee)))
    return x


def tone(hz, gain, binaural=False, n=None):
    n = n or samples(SECONDS)
    t = np.arange(n) / n
    # Each wave fits the file a whole number of times (within 0.01 Hz), so it meets itself at the repeat.
    sin = lambda f: np.sin(2 * np.pi * round(f * n / SR) * t)
    # One steady level all the way through, the repeat included (founder,
    # 21 Dec 2026: no swell, no wobble). 0.75 keeps the old average level.
    steady = 0.75 * gain
    if binaural:  # the frequency left, 6 Hz above it right: that pulse is the point of binaural
        sub = 0.2 * sin(hz / 2)
        left, right = 0.7 * sin(hz) + sub, 0.7 * sin(hz + 6) + sub
    else:  # one tone and its octave below, nothing slightly off it to beat against
        left = right = 0.7 * sin(hz) + 0.35 * sin(hz / 2)
    return np.stack([left, right], 1) * steady


def encode(x, name, rate):
    path = f"{OUT}/{name}.m4a"
    x = x.copy()
    blink = int(0.03 * SR)
    ramp = (np.sin(np.linspace(0, np.pi / 2, blink)) ** 2)[:, None]
    x[:blink] *= ramp
    x[-blink:] *= ramp[::-1]
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "aac_at", "-b:a", rate, "-movflags", "+faststart", "-map_metadata", "-1", "-fflags", "+bitexact", path], input=np.clip(x, -0.98, 0.98).astype(np.float32).tobytes(), check=True)
    return name


def main():
    os.makedirs(OUT, exist_ok=True)
    jobs = []
    wanted = lambda name: not ONLY or name in ONLY
    for name, (seconds, fade) in MUSIC.items():
        if not wanted(name):
            continue
        base = level(circular(decode(f"{AUDIO}/sounds/{name}.m4a"), seconds, 1, fade))
        n = len(base)
        jobs.append((base, f"{name}_off", "128k"))
        for hz in HZ:
            for strength, gain in UNDER.items():
                jobs.append((base + tone(hz, gain * LOUDER, n=n), f"{name}_{hz}_{strength}", "128k"))
    for name in NATURE:
        if not wanted(name):
            continue
        base = level(circular(decode(f"{AUDIO}/sounds/{name}.m4a"), SECONDS, 3, 2))
        jobs.append((base, f"{name}_off", "128k"))
        for hz in HZ:
            for strength, gain in UNDER.items():
                jobs.append((base + tone(hz, gain * LOUDER), f"{name}_{hz}_{strength}", "128k"))
    for hz in HZ if wanted("frequency-only") else []:
        for strength, gain in ALONE.items():
            jobs.append((tone(hz, gain * LOUDER), f"frequency-only_{hz}_{strength}", "96k"))
    with ThreadPoolExecutor(6) as pool:
        for _ in pool.map(lambda job: encode(*job), jobs):
            pass
    for name, recording in TUNED.items():
        for hz in HZ if wanted(name) else []:
            x = circular(decode(f"{AUDIO}/chakras/{hz}/{recording}_{hz}Hz.mp3")[20 * SR :], TUNED_SECONDS, 1, 6)
            encode(level(x), f"{name}_{hz}", "96k")
    sizes = {f[:-4]: os.path.getsize(f"{OUT}/{f}") for f in sorted(os.listdir(OUT)) if f.endswith(".m4a")}
    with open("lib/sound-mix-sizes.json", "w") as out:
        json.dump(sizes, out, indent=0)
        out.write("\n")
    print(len(sizes), "files", round(sum(sizes.values()) / 1e6, 1), "MB")


if __name__ == "__main__":
    sys.exit(main())
