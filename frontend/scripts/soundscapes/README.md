# How the soundscapes were made

`/soundscapes` is an internal review page (1 Jan 2027). It lives in `public/soundscapes`, outside the app's layout: no sign in, no Meta Pixel and no event counts. Search engines are asked not to list it.

Work in a copy of this folder, outside the repo (the WAV files are large). Needs Python with numpy and scipy, ffmpeg and the AWS profile `innerpause`.

1. Decode the app's nature sounds to `src/<name>.wav` at 44.1 kHz stereo (`rain`, `rainforest`, `wind`, `forest`, `waves` from `public/audio/sounds`). Low Tide reads `waves.wav` from the folder itself.
2. `python3 make_voice.py sleep`, `python3 make_voice.py future` and `python3 make_voice.py` (Low Tide) make the voice clips.
3. `python3 story_sleep.py`, `python3 story_future.py` and `python3 story_low_tide.py` mix each story to `.m4a` and write the time of every line.
4. Copy the sound to `public/audio/soundscapes/` with a **new version number** in its name (phones keep each sound file for good) and the times to `public/soundscapes/<story>.json`, then update `player.js`.
