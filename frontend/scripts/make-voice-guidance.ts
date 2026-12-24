// Makes the spoken guidance (founder's feedback, 15-16 Dec 2026): one short
// clip per line the voice can say (lib/voice-schedule.ts), for a female and
// a male voice, in public/audio/voice/<voice>/, and lib/voice-manifest.ts.
//
//   # Amazon Polly's standard voices (AWS profile "innerpause", needs polly:SynthesizeSpeech):
//   npx tsx scripts/make-voice-guidance.ts --engine polly [--female Amy] [--male Gregory]
//   # Also voice the live cards' admin-written lines:
//   ... --content-url https://theinnerpause.com/api/content
//   # Samples to compare voices:
//   npx tsx scripts/make-voice-guidance.ts --engine polly --samples ~/Desktop/voice-samples
//   # OpenAI (OPENAI_API_KEY) or a local Mac draft (never switches the voice on):
//   ... --engine openai --female sage --male ash    |    --engine say
//
// Only the app's own written lines are sent, never anything a person wrote.
// Clips already made with the same engine and voice are kept. Lines no
// longer used are removed.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { JOURNEY_LINES } from "../lib/breath-journey";
import { programmes } from "../lib/programme-data";
import { PAUSE_LINES } from "../lib/session-content";
import { normaliseLine, voiceKey } from "../lib/voice-key";
import { SHARED_SPOKEN_LINES } from "../lib/voice-schedule";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_ROOT = path.join(ROOT, "public/audio/voice");
const MANIFEST = path.join(ROOT, "lib/voice-manifest.ts");

const args = process.argv.slice(2);
const arg = (name: string) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};

const OPENAI_MODEL = "gpt-4o-mini-tts";
/** Polly neural voices and their language (Kajal: Indian English). */
const POLLY_LANGUAGE: Record<string, string> = { Kajal: "en-IN", Amy: "en-GB", Joanna: "en-US", Ruth: "en-US", Matthew: "en-US", Stephen: "en-US", Arthur: "en-GB", Brian: "en-GB", Gregory: "en-US" };
/** How fast each voice speaks. The male voice goes slower so it sounds as calm as Amy (23 Dec 2026). */
const POLLY_RATE: Record<string, string> = { Arthur: "80%", Brian: "80%", Gregory: "76%", Stephen: "82%" };
const INSTRUCTIONS =
  "You are a warm, gentle meditation guide. Speak slowly and softly, with calm pauses between phrases, " +
  "as if to someone resting with their eyes closed. Friendly and reassuring, never dramatic or salesy.";

async function openaiSpeech(text: string, voice: string): Promise<Buffer> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("Set OPENAI_API_KEY.");
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: OPENAI_MODEL, voice, input: text, instructions: INSTRUCTIONS, response_format: "mp3" }),
    });
    if (response.ok) return Buffer.from(await response.arrayBuffer());
    if (attempt >= 4 || (response.status !== 429 && response.status < 500)) {
      throw new Error(`OpenAI ${response.status}: ${(await response.text()).slice(0, 200)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
  }
}

const xmlEscape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** Amazon Polly's neural voice, a little slower than usual, for a calm pace. */
function pollySpeech(text: string, voice: string): Buffer {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "voice-"));
  const mp3 = path.join(dir, "line.mp3");
  const ssml = `<speak><prosody rate="${POLLY_RATE[voice] ?? "88%"}">${xmlEscape(text)}</prosody></speak>`;
  execFileSync(
    "aws",
    ["polly", "synthesize-speech", "--engine", "neural", "--voice-id", voice, "--language-code", POLLY_LANGUAGE[voice] ?? "en-IN",
      "--output-format", "mp3", "--sample-rate", "24000", "--text-type", "ssml", "--text", ssml, mp3],
    { env: { ...process.env, AWS_PROFILE: process.env.AWS_PROFILE ?? "innerpause", AWS_REGION: process.env.AWS_REGION ?? "ap-south-1" }, stdio: ["ignore", "ignore", "inherit"] },
  );
  const data = fs.readFileSync(mp3);
  fs.rmSync(dir, { recursive: true, force: true });
  return data;
}

function saySpeech(text: string, voice: string): Buffer {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "voice-"));
  const aiff = path.join(dir, "line.aiff");
  const mp3 = path.join(dir, "line.mp3");
  execFileSync("say", ["-v", voice, "-r", "150", "-o", aiff, text]);
  execFileSync("ffmpeg", ["-loglevel", "error", "-i", aiff, "-ac", "1", "-b:a", "64k", mp3]);
  const data = fs.readFileSync(mp3);
  fs.rmSync(dir, { recursive: true, force: true });
  return data;
}

/** Quiet at the end of each clip, trimmed; loudness evened out across clips. */
function tidy(data: Buffer): Buffer {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "voice-"));
  const input = path.join(dir, "in.mp3");
  const output = path.join(dir, "out.mp3");
  fs.writeFileSync(input, data);
  execFileSync("ffmpeg", ["-loglevel", "error", "-i", input, "-af", "loudnorm=I=-20:TP=-2:LRA=7,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse", "-ac", "1", "-b:a", "64k", output]);
  const tidied = fs.readFileSync(output);
  fs.rmSync(dir, { recursive: true, force: true });
  return tidied;
}

async function cardLines(url: string | undefined) {
  if (!url) return [];
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const payload = (await response.json()) as { cards?: Array<{ guidanceLines?: string[] }> };
  return (payload.cards ?? []).flatMap((card) => card.guidanceLines ?? []);
}

async function samples(dir: string, engine: string | undefined) {
  fs.mkdirSync(dir, { recursive: true });
  const line = "Welcome. Let yourself arrive. Let your shoulders drop away from your ears. Breathe in. Breathe out.";
  if (engine === "polly") {
    for (const voice of ["Amy", "Matthew", "Arthur", "Brian", "Stephen", "Gregory"]) {
      fs.writeFileSync(path.join(dir, `polly-${voice}.mp3`), tidy(pollySpeech(line, voice)));
      console.log(`sample: polly-${voice}.mp3`);
    }
    return;
  }
  for (const voice of ["sage", "shimmer", "coral", "ash", "ballad"]) {
    fs.writeFileSync(path.join(dir, `${voice}.mp3`), tidy(await openaiSpeech(line, voice)));
    console.log(`sample: ${voice}.mp3`);
  }
}

type Voices = { engine: string; female: { voice: string; keys: string[] }; male: { voice: string; keys: string[] } };

async function makeVoice(engine: string, voice: string, lines: string[], keep: boolean) {
  const out = path.join(OUT_ROOT, voice.toLowerCase());
  if (!keep) fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const keys: string[] = [];
  let made = 0;
  for (const line of lines) {
    const key = voiceKey(line);
    keys.push(key);
    const file = path.join(out, `${key}.mp3`);
    if (fs.existsSync(file)) continue;
    const raw = engine === "openai" ? await openaiSpeech(line, voice) : engine === "polly" ? pollySpeech(line, voice) : saySpeech(line, voice);
    fs.writeFileSync(file, tidy(raw));
    made += 1;
    process.stdout.write(`\r${voice}: ${made} made`);
  }
  for (const file of fs.readdirSync(out)) {
    if (file.endsWith(".mp3") && !keys.includes(file.slice(0, -4))) fs.rmSync(path.join(out, file));
  }
  console.log(`\n${voice}: ${lines.length} lines, ${made} new clips.`);
  return [...new Set(keys)].sort();
}

async function main() {
  const engine = arg("engine");
  if (engine !== "openai" && engine !== "polly" && engine !== "say") throw new Error("Choose --engine polly, openai or say.");
  const sampleDir = arg("samples");
  if (sampleDir) return samples(sampleDir.replace(/^~/, os.homedir()), engine);

  const defaults = { polly: ["Amy", "Gregory"], openai: ["sage", "ash"], say: ["Samantha", "Daniel"] }[engine];
  const female = arg("female") ?? defaults[0];
  const male = arg("male") ?? defaults[1];

  const practiceLines = programmes.flatMap((programme) => programme.days.map((day) => day.exercise));
  const lines = [...new Set([...SHARED_SPOKEN_LINES, ...JOURNEY_LINES, ...PAUSE_LINES, ...practiceLines, ...(await cardLines(arg("content-url")))].map(normaliseLine).filter(Boolean))];

  // Same engine as last time: keep the clips already made for each voice.
  let previous: Partial<Voices> = {};
  try {
    previous = (await import(MANIFEST)).VOICE_GUIDANCE ?? {};
  } catch {}
  for (const dir of fs.existsSync(OUT_ROOT) ? fs.readdirSync(OUT_ROOT) : []) {
    // Older single-voice clips sat straight in public/audio/voice/.
    if (dir.endsWith(".mp3")) fs.rmSync(path.join(OUT_ROOT, dir));
  }
  const manifest: Voices = {
    engine,
    female: { voice: female, keys: await makeVoice(engine, female, lines, previous.engine === engine) },
    male: { voice: male, keys: await makeVoice(engine, male, lines, previous.engine === engine) },
  };
  for (const dir of fs.readdirSync(OUT_ROOT)) {
    if (![female, male].map((voice) => voice.toLowerCase()).includes(dir)) fs.rmSync(path.join(OUT_ROOT, dir), { recursive: true, force: true });
  }
  fs.writeFileSync(
    MANIFEST,
    `// Made by scripts/make-voice-guidance.ts: don't edit by hand.\n` +
      `export type VoiceSet = { voice: string; keys: readonly string[] };\n` +
      `export const VOICE_GUIDANCE: { engine: string; female: VoiceSet; male: VoiceSet } = ${JSON.stringify(manifest, null, 2)};\n`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
