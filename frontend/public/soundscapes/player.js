// The soundscapes page (internal review, 1 Jan 2027): a list of stories and
// one full-screen player. The sound is one file per story, in an ordinary
// audio element, so it carries on with the phone locked; the picture follows
// its clock. Nothing here is counted or sent anywhere.
import { fragment } from "./scenes.js";
import { BEACH, WAVES, beachValues, marks } from "./beach.js";

const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// Steady movement from a to b with soft ends.
const go = (a, b, x) => { const l = Math.min(1, Math.max(0, (x - a) / (b - a))); return (l + ss(a, b, x)) / 2; };
// The train's distance: steady, then slowing to a stop between 131 and 150 seconds.
const rail = (t) => { const x = Math.min(1, Math.max(0, (t - 131) / 19)); return 0.24 * (Math.min(t, 131) - 56 + 19 * (x - x ** 3 + x ** 4 / 2)); };

// scenes: [picture, starts to appear, fully there, its own value]
const STORIES = {
  "low-tide": {
    title: "Low Tide", total: 196, words: 26, sound: "/audio/soundscapes/low-tide-v1.m4a",
    scenes: [["beach", 0, 0]], parts: [["Start", 0], ...WAVES.map((w, i) => [String(i + 1), w[0] - 0.5])], dark: () => 1,
  },
  "the-long-way-to-sleep": {
    title: "The Long Way to Sleep", total: 300, words: 30, sound: "/audio/soundscapes/the-long-way-to-sleep-v1.m4a",
    scenes: [
      ["rain", 0, 0, (t) => 0.004 * Math.max(0, t - 56) ** 2],
      ["train", 62, 73, rail],
      ["cabin", 149.5, 157, (t) => ss(146, 161, t) * (1 - 0.97 * ss(207, 231, t))],
      ["lake", 217, 230, (t) => (t - 215) * 0.012],
    ],
    parts: [["Rain", 0], ["Train", 66], ["Cabin", 150], ["Lake", 219]], dark: (t) => (1 - 0.45 * ss(236, 268, t)) * (1 - ss(268, 297, t)),
  },
  "one-step-of-light": {
    title: "One Step of Light", total: 300, words: 30, sound: "/audio/soundscapes/one-step-of-light-v1.m4a",
    scenes: [
      ["fog", 0, 0, (t) => 2 * go(33.8, 36.2, t) + 3 * go(41.2, 45.6, t) + 16 * go(51.6, 74, t)],
      ["bridge", 71, 77, (t) => 7 * go(73, 84, t) + go(115.5, 117, t) + go(121.8, 123.3, t) + 13 * go(123.9, 144, t)],
      ["forest", 141, 149, (t) => 27 * go(143.5, 185, t) + 17 * go(194.5, 222, t)],
      ["hill", 216, 224, (t) => go(238, 249, t)],
    ],
    parts: [["Street", 0], ["Bridge", 73], ["Forest", 144], ["Hilltop", 219]], dark: (t) => 1 - ss(289, 299, t),
  },
};

const $ = (id) => document.getElementById(id);
const audio = new Audio();
audio.preload = "auto";
let story = null, id = "", phase = "list", words = 0, hideAt = 0, lines = [], opened = 0;

// --- the picture
const canvas = $("picture");
const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
const programs = new Map();
let scale = Math.min(window.devicePixelRatio || 1, 1.5), slow = 0, lastFrame = 0;
function program(name) {
  if (programs.has(name)) return programs.get(name);
  const make = (kind, source) => { const s = gl.createShader(kind); gl.shaderSource(s, source); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(name, gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, make(gl.VERTEX_SHADER, "attribute vec2 v;void main(){gl_Position=vec4(v,0.,1.);}"));
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, name === "beach" ? BEACH : fragment(name)));
  gl.bindAttribLocation(p, 0, "v");
  gl.linkProgram(p);
  const at = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; at[n] = gl.getUniformLocation(p, n); }
  if (name === "beach") {
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, marks());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
  }
  programs.set(name, { p, at });
  return programs.get(name);
}
function setUp() {
  if (!gl) return;
  programs.clear();
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
}
function size() {
  canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
  canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
  if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
}
function draw(t) {
  if (!gl || gl.isContextLost()) return;
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  const list = story.scenes;
  const dark = story.dark(t) * (phase === "end" ? 0 : 1);
  list.forEach(([name, from, there, own], i) => {
    const next = list[i + 1];
    if (t < from || (next && t >= next[2])) return;
    const { p, at } = program(name);
    gl.useProgram(p);
    const values = name === "beach"
      ? { ...beachValues(t), t: phase === "ready" ? (performance.now() - opened) / 1000 : t + 2 }
      : { t: phase === "ready" ? (performance.now() - opened) / 1000 : t, p: (t - from) / ((next ? next[2] : story.total) - from), a: own(t), dark };
    if (name === "beach" && phase === "end") values.dark = 0;
    values.alpha = there > from ? ss(from, there, t) : 1;
    gl.uniform2f(at.R, canvas.width, canvas.height);
    for (const k in values) if (at[k]) gl.uniform1f(at[k], values[k]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  });
}
// A slow phone gets a smaller picture, never a stuttering one.
function keepSmooth(now) {
  const took = now - lastFrame;
  lastFrame = now;
  if (took > 200) return;
  slow = slow * 0.95 + took * 0.05;
  if (slow > 27 && scale > 0.55) { scale = Math.max(0.55, scale * 0.8); slow = 16; size(); }
}
function frame(now) {
  if (phase === "list") return;
  requestAnimationFrame(frame);
  keepSmooth(now);
  const t = phase === "ready" ? 0 : audio.currentTime;
  draw(t);
  if (phase !== "playing") return;
  const line = lines.find((l) => t >= l.at - 0.15 && t < l.end + 0.7);
  const show = line && (words === 1 || (words === 0 && line.at < story.words));
  if (show && $("words").textContent !== line.text) $("words").textContent = line.text;
  $("words").classList.toggle("on", Boolean(show));
  $("clock").textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  let part = 0;
  story.parts.forEach(([, at], i) => { if (t >= at - 0.1) part = i; });
  [...$("parts").children].forEach((b, i) => (i === part ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
  if (hideAt && now > hideAt && !audio.paused && !$("controls").contains(document.activeElement?.matches(":focus-visible") ? document.activeElement : null)) { $("controls").classList.add("off"); hideAt = 0; }
}

// --- opening, playing, closing
function setPhase(next) {
  phase = next;
  $("ready").classList.toggle("off", next !== "ready");
  $("end").classList.toggle("off", next !== "end");
  $("controls").classList.add("off");
  $("words").classList.remove("on");
}
async function open(next) {
  if (!STORIES[next]) return close();
  const wasList = phase === "list";
  id = next; story = STORIES[next]; opened = performance.now(); lines = [];
  document.title = `${story.title} · Inner Pause`;
  $("ready-title").textContent = story.title;
  $("end-title").textContent = story.title;
  $("play").textContent = "Play";
  $("player").style.backgroundImage = gl ? "" : `url(/soundscapes/${id}.jpg)`;
  $("parts").replaceChildren(...story.parts.map(([name, at]) => { const b = document.createElement("button"); b.textContent = name; if (/^\d$/.test(name)) b.setAttribute("aria-label", `Wave ${name}`); b.onclick = () => { audio.currentTime = at; showControls(); }; return b; }));
  $("list").hidden = true; $("player").hidden = false;
  setPhase("ready");
  size();
  if (wasList) requestAnimationFrame(frame);
  audio.src = story.sound; audio.load();
  $("play").focus({ preventScroll: true });
  fetch(`/soundscapes/${id}.json`).then((r) => r.json()).then((d) => { if (id === next) lines = d.lines; }).catch(() => {});
  // The later pictures are made ready one at a time, so none holds up the sound.
  if (gl) for (const [name] of story.scenes.slice(1)) { await new Promise((r) => setTimeout(r, 250)); if (id !== next) return; program(name); }
}
function close() {
  audio.pause(); id = ""; setPhase("list"); document.title = "Soundscapes · Inner Pause";
  $("player").hidden = true; $("list").hidden = false;
}
async function play() {
  if (phase === "end") audio.currentTime = 0;
  $("play").textContent = "Starting";
  try { await audio.play(); } catch (error) { if (error?.name === "AbortError") return; $("play").textContent = "Tap again to play"; if (audio.error) audio.load(); return; }
  setPhase("playing");
  if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: story.title, artist: "Inner Pause", artwork: [{ src: `/soundscapes/${id}.jpg`, type: "image/jpeg" }] });
}
const showControls = () => { if (phase !== "playing") return; $("controls").classList.remove("off"); hideAt = performance.now() + 4500; };
const route = () => { const next = location.hash.slice(1); if (next && STORIES[next]) { if (next !== id) open(next); } else if (phase !== "list") close(); };
// Back closes the player; opened from a link, close goes to the list.
const leave = () => { if (history.state?.fromList) history.back(); else { history.replaceState(null, "", location.pathname); route(); } };

for (const link of document.querySelectorAll("[data-story]")) link.onclick = (event) => { event.preventDefault(); history.pushState({ fromList: true }, "", `#${link.dataset.story}`); route(); };
addEventListener("popstate", route);
addEventListener("hashchange", route);
addEventListener("resize", () => phase !== "list" && size());
addEventListener("keydown", (e) => { if (phase === "list") return; if (e.key === "Escape") leave(); else if (phase === "playing") { if (e.key === " " && e.target.tagName !== "BUTTON") { e.preventDefault(); $("toggle").click(); } showControls(); } });
$("touch").onclick = () => ($("controls").classList.contains("off") ? showControls() : $("controls").classList.add("off"));
$("controls").onclick = (e) => (e.target.closest("button") ? showControls() : $("controls").classList.add("off"));
$("toggle").onclick = () => (audio.paused ? audio.play() : audio.pause());
audio.onplay = () => ($("toggle").textContent = "Pause");
audio.onpause = () => { $("toggle").textContent = "Play"; if (phase === "playing" && !audio.ended) showControls(); };
audio.onended = () => setPhase("end");
$("captions").onclick = () => { words = (words + 1) % 3; $("captions").textContent = ["Words: start", "Words: all", "Words: off"][words]; };
$("play").onclick = play;
$("again").onclick = play;
for (const b of document.querySelectorAll("[data-close]")) b.onclick = leave;
canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
canvas.addEventListener("webglcontextrestored", setUp);
setUp();
route();
window.__soundscapes = { audio, get phase() { return phase; }, get scale() { return scale; } };
