// The site's sound: real recordings of six of the app's sounds, made from the
// app's own sound engine (56-second loops that join without a seam). Nothing is
// synthesised here, so it costs a phone almost nothing.
//
// One sound plays at a time. Switching crossfades, like the app does. A sound is
// downloaded the first time it's asked for, and only the one playing and the one
// before it stay decoded in memory.

export const SOUNDS = ['theta-rain', 'nocturne', 'hearth', 'low-tide', 'still-horizon', 'deep-drift'];

const VOLUME = 0.9;
const FADE_IN = 0.6; // seconds, time constant
const FADE_OUT = 0.35;

let ctx;
let master;
let analyser;
let spectrum;
let current = 'theta-rain';
let playing = false;
let voice = null; // { src, gain }
let gen = 0;
const bytes = new Map(); // id -> Promise<ArrayBuffer>
const buffers = new Map(); // id -> AudioBuffer
const listeners = new Set();

const notify = () => listeners.forEach((fn) => fn());
export const onChange = (fn) => listeners.add(fn);

function fetchBytes(id) {
  if (!bytes.has(id)) {
    const p = fetch(`/assets/sounds/${id}.m4a`).then((r) => {
      if (!r.ok) throw new Error(`sound ${id}: ${r.status}`);
      return r.arrayBuffer();
    });
    p.catch(() => bytes.delete(id));
    bytes.set(id, p);
  }
  return bytes.get(id);
}

// Start downloading a sound before anyone asks for it (no decoding, no audio).
export function prefetch(id = current) {
  fetchBytes(id).catch(() => {});
}

// Has to run inside a tap or key press: browsers only start sound from one.
export function unlock() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    // iPhone: play through the silent switch, like a music app does.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = VOLUME * level;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.85;
    spectrum = new Uint8Array(analyser.frequencyBinCount);
    master.connect(analyser);
    analyser.connect(ctx.destination);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}

async function decode(id) {
  if (buffers.has(id)) return buffers.get(id);
  const data = await fetchBytes(id);
  const buf = await new Promise((res, rej) => ctx.decodeAudioData(data.slice(0), res, rej));
  buffers.set(id, buf);
  // Keep at most two decoded (about 20 MB each): this one and the last.
  for (const key of buffers.keys()) if (buffers.size > 2 && key !== id && key !== voice?.id) buffers.delete(key);
  return buf;
}

async function start(id) {
  const token = ++gen;
  loading = true;
  notify();
  let buf;
  try {
    buf = await decode(id);
  } catch {
    if (token === gen) { loading = false; playing = false; notify(); }
    return;
  }
  if (token !== gen || !playing) return;
  loading = false;
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.setTargetAtTime(1, now, FADE_IN);
  src.connect(gain).connect(master);
  // Start somewhere in the loop, so it isn't the same opening every time.
  src.start(now, Math.random() * buf.duration * 0.8);
  stopVoice();
  voice = { id, src, gain };
  notify();
}

function stopVoice() {
  if (!voice) return;
  const { src, gain } = voice;
  const now = ctx.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setTargetAtTime(0.0001, now, FADE_OUT);
  try { src.stop(now + FADE_OUT * 6); } catch {}
  voice = null;
}

let loading = false;
export const isLoading = () => loading && playing;
export const isPlaying = () => playing;
export const currentSound = () => current;

export async function play() {
  unlock();
  if (!ctx) return;
  playing = true;
  await start(current);
}

export function pause() {
  playing = false;
  loading = false;
  gen++;
  if (ctx) stopVoice();
  notify();
}

// The sound's own volume, 0..1, eased over a couple of seconds: the end of the
// page fades it down, as the app does after the screen goes dark.
let level = 1;
export function setLevel(x) {
  if (x === level) return;
  level = x;
  if (master) master.gain.setTargetAtTime(VOLUME * level, ctx.currentTime, 1.2);
}

export function setSound(id) {
  if (!SOUNDS.includes(id) || id === current) return;
  current = id;
  if (playing) start(id);
  else notify();
}

// How loud the sound is right now in a few bands, 0..1 each.
export function levels(out) {
  if (!analyser || !playing) return out.fill(0);
  analyser.getByteFrequencyData(spectrum);
  const n = out.length;
  for (let i = 0; i < n; i++) {
    const a = Math.floor(1 + (Math.pow(2, i) - 1) * 3);
    const b = Math.min(spectrum.length, Math.floor(1 + (Math.pow(2, i + 1) - 1) * 3));
    let sum = 0;
    for (let k = a; k < b; k++) sum += spectrum[k];
    out[i] = Math.min(1, sum / Math.max(1, b - a) / 150);
  }
  return out;
}
