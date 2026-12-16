// Makes the spoken guidance (founder's feedback, 15 Dec 2026: "closed eyes,
// let's get spoken guidance"): one short clip per line the player can show,
// in public/audio/voice/, and lib/voice-manifest.ts listing them.
//
//   # The real voice (OpenAI text to speech). Only the app's own written
//   # lines are sent, never anything a person wrote.
//   OPENAI_API_KEY=... npx tsx scripts/make-voice-guidance.ts --engine openai
//   # A standard Amazon Polly voice (AWS profile "innerpause", needs polly:SynthesizeSpeech):
//   npx tsx scripts/make-voice-guidance.ts --engine polly [--voice Kajal]
//   # A quick local draft with the Mac's own voice:
//   npx tsx scripts/make-voice-guidance.ts --engine say
//   # Also voice the live cards' admin-written lines:
//   ... --content-url https://theinnerpause.com/api/content
//   # Listen to a few voices before choosing:
//   OPENAI_API_KEY=... npx tsx scripts/make-voice-guidance.ts --samples ~/Desktop/voice-samples
//
// Clips already made with the same engine and voice are kept; a changed
// engine or voice makes them all again. Lines no longer used are removed.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { JOURNEY_LINES } from "../lib/breath-journey";
import { programmes } from "../lib/programme-data";
import { PAUSE_LINES } from "../lib/session-content";
import { normaliseLine, voiceKey } from "../lib/voice-key";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "public/audio/voice");
const MANIFEST = path.join(ROOT, "lib/voice-manifest.ts");

const args = process.argv.slice(2);
const arg = (name: string) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
};

const OPENAI_MODEL = "gpt-4o-mini-tts";
const OPENAI_VOICE = arg("voice") ?? "sage";
const SAY_VOICE = arg("say-voice") ?? "Samantha";
const POLLY_VOICE = arg("voice") ?? "Kajal";
/** Polly neural voices and their language (Kajal: Indian English). */
const POLLY_LANGUAGE: Record<string, string> = { Kajal: "en-IN", Amy: "en-GB", Joanna: "en-US", Ruth: "en-US", Matthew: "en-US", Stephen: "en-US" };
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
  const ssml = `<speak><prosody rate="88%">${xmlEscape(text)}</prosody></speak>`;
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

function saySpeech(text: string): Buffer {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "voice-"));
  const aiff = path.join(dir, "line.aiff");
  const mp3 = path.join(dir, "line.mp3");
  execFileSync("say", ["-v", SAY_VOICE, "-r", "150", "-o", aiff, text]);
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
    for (const voice of ["Kajal", "Amy", "Joanna", "Matthew"]) {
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

async function main() {
  const sampleDir = arg("samples");
  if (sampleDir) return samples(sampleDir.replace(/^~/, os.homedir()), arg("engine"));

  const engine = arg("engine");
  if (engine !== "openai" && engine !== "polly" && engine !== "say") throw new Error("Choose --engine polly, openai or say.");
  const voice = engine === "openai" ? OPENAI_VOICE : engine === "polly" ? POLLY_VOICE : SAY_VOICE;

  const practiceLines = programmes.flatMap((programme) => programme.days.map((day) => day.exercise));
  const lines = [...new Set([...JOURNEY_LINES, ...PAUSE_LINES, ...practiceLines, ...(await cardLines(arg("content-url")))].map(normaliseLine).filter(Boolean))];

  // Same engine and voice as last time: keep what's there.
  let previous: { engine?: string; voice?: string } = {};
  try {
    previous = (await import(MANIFEST)).VOICE_GUIDANCE ?? {};
  } catch {}
  const keep = previous.engine === engine && previous.voice === voice;

  fs.mkdirSync(OUT, { recursive: true });
  const keys: string[] = [];
  let made = 0;
  for (const line of lines) {
    const key = voiceKey(line);
    keys.push(key);
    const file = path.join(OUT, `${key}.mp3`);
    if (keep && fs.existsSync(file)) continue;
    const raw = engine === "openai" ? await openaiSpeech(line, voice) : engine === "polly" ? pollySpeech(line, voice) : saySpeech(line);
    fs.writeFileSync(file, tidy(raw));
    made += 1;
    process.stdout.write(`\r${made} made`);
  }
  for (const file of fs.readdirSync(OUT)) {
    if (file.endsWith(".mp3") && !keys.includes(file.slice(0, -4))) fs.rmSync(path.join(OUT, file));
  }
  const sorted = [...new Set(keys)].sort();
  fs.writeFileSync(
    MANIFEST,
    `// Made by scripts/make-voice-guidance.ts: don't edit by hand.\n` +
      `export const VOICE_GUIDANCE: { engine: string; voice: string; keys: readonly string[] } = ${JSON.stringify({ engine, voice, keys: sorted }, null, 2)};\n`,
  );
  console.log(`\n${lines.length} lines, ${made} new clips (${engine}, ${voice}).`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
