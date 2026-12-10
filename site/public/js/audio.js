// The site's sound: a small live mix in the spirit of the app's presets.
// Each sound is a blend of layers (recorded rain, pink and brown noise, surf,
// wind, fire) under four soft chords. Switching sounds glides every layer and
// chord note to the new mix instead of cutting, like the app does.
import { cues } from './notes.js';

// Layer levels from src/core/sound/catalog.ts; chords are each preset's key.
export const SOUNDS = {
  'theta-rain': { mix: { rain: 0.56, pink: 0.16 }, chord: [146.83, 220.0, 261.63, 329.63], pad: 0.36 },
  nocturne: { mix: { pink: 0.14, rain: 0.14 }, chord: [164.81, 246.94, 293.66, 392.0], pad: 0.46 },
  hearth: { mix: { fire: 0.76, brown: 0.06 }, chord: [174.61, 220.0, 261.63, 329.63], pad: 0.26 },
  'low-tide': { mix: { waves: 0.68, wind: 0.15 }, chord: [130.81, 196.0, 246.94, 293.66], pad: 0.4 },
  'deep-drift': { mix: { brown: 0.54, pink: 0.22 }, chord: [98.0, 146.83, 233.08, 349.23], pad: 0.42 },
  'mist-pine': { mix: { wind: 0.48, rain: 0.38 }, chord: [110.0, 164.81, 261.63, 392.0], pad: 0.36 },
  starfield: { mix: { brown: 0.44, wind: 0.18 }, chord: [98.0, 146.83, 233.08, 349.23], pad: 0.48 },
  'midnight-cove': { mix: { waves: 0.62, brown: 0.16 }, chord: [130.81, 196.0, 246.94, 293.66], pad: 0.42 },
  'adagio-dusk': { mix: { pink: 0.16, wind: 0.12 }, chord: [174.61, 220.0, 261.63, 329.63], pad: 0.56 },
};

// How loud each layer sits at mix level 1 (by ear, so no layer jumps out).
const TRIM = { rain: 3.0, pink: 1.0, brown: 1.1, waves: 1.8, wind: 2.4, fire: 0.95 };
const LAYERS = Object.keys(TRIM);

let ctx;
let master;
let graph;
let current = 'theta-rain';
let playing = false;
let tapIndex = 0;
let crackleTimer = 0;
let analyser;
let spectrum;

// How loud the sound is right now in a few bands, 0..1 each, for the sound buttons' bars.
export function levels(out) {
  if (!analyser || !playing) return out.fill(0);
  analyser.getByteFrequencyData(spectrum);
  const n = out.length;
  for (let i = 0; i < n; i++) {
    // Bands spread roughly log-wise over the low half of the spectrum, where the sound lives.
    const a = Math.floor(2 + (Math.pow(2, i) - 1) * 3);
    const b = Math.min(spectrum.length, Math.floor(2 + (Math.pow(2, i + 1) - 1) * 3));
    let sum = 0;
    for (let k = a; k < b; k++) sum += spectrum[k];
    out[i] = Math.min(1, sum / Math.max(1, b - a) / 170);
  }
  return out;
}

async function unlock() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = 0.9;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;
    master.connect(analyser);
    analyser.connect(ctx.destination);
    spectrum = new Uint8Array(analyser.frequencyBinCount);
  }
  if (ctx.state !== 'running') await ctx.resume();
}

function noiseBuffer(kind, seconds = 8) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * white) / 1.02;
        out[i] = last * 3.2;
      } else {
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
    }
    // Cross-fade the ends so the loop has no seam.
    const xf = Math.floor(sr * 0.4);
    for (let i = 0; i < xf; i++) {
      const w = i / xf;
      out[i] = out[i] * w + out[len - xf + i] * (1 - w);
    }
  }
  return buf;
}

function loop(buffer, offset = 0) {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.start(ctx.currentTime, offset % buffer.duration);
  return src;
}

function lfo(hz, depth, target) {
  const osc = ctx.createOscillator();
  osc.frequency.value = hz;
  const gain = ctx.createGain();
  gain.gain.value = depth;
  osc.connect(gain).connect(target);
  osc.start();
  return osc;
}

function filter(type, hz, q = 0.7) {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = hz;
  f.Q.value = q;
  return f;
}

function build() {
  const pink = noiseBuffer('pink');
  const brown = noiseBuffer('brown');
  const bus = ctx.createGain();
  bus.gain.value = 0.0001;
  bus.connect(master);

  const level = {};
  for (const name of LAYERS) {
    level[name] = ctx.createGain();
    level[name].gain.value = 0;
    level[name].connect(bus);
  }

  // Rain starts as soft pink noise and swaps to the recording once it loads.
  const rainIn = ctx.createGain();
  rainIn.connect(filter('lowpass', 3000)).connect(level.rain);
  const stand = loop(pink, 2.1);
  stand.connect(rainIn);
  fetch('/assets/rain.m4a')
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('rain'))))
    .then((b) => ctx.decodeAudioData(b))
    .then((buf) => {
      const rec = ctx.createBufferSource();
      rec.buffer = buf;
      rec.loop = true;
      const g = ctx.createGain();
      g.gain.value = 0;
      rec.connect(g).connect(rainIn);
      rec.start();
      const now = ctx.currentTime;
      g.gain.setTargetAtTime(1, now, 0.6);
      stand.stop(now + 3);
    })
    .catch(() => {});

  loop(pink).connect(filter('lowpass', 2400)).connect(level.pink);
  loop(brown).connect(filter('lowpass', 520)).connect(level.brown);

  // Surf: brown noise whose brightness and loudness rise and fall like slow waves.
  const surfTone = filter('lowpass', 720);
  const surfSwell = ctx.createGain();
  surfSwell.gain.value = 0.62;
  loop(brown, 3.3).connect(surfTone).connect(surfSwell).connect(level.waves);
  lfo(0.085, 520, surfTone.frequency);
  lfo(0.085, 0.36, surfSwell.gain);

  // Wind: pink noise through a band that slowly wanders.
  const gust = filter('bandpass', 560, 0.9);
  loop(pink, 5.7).connect(gust).connect(level.wind);
  lfo(0.047, 300, gust.frequency);

  // Fire: a low roar plus scattered crackles.
  loop(brown, 1.1).connect(filter('lowpass', 900)).connect(level.fire);
  const crackle = filter('highpass', 1700);
  crackle.connect(level.fire);

  // Four soft chord notes, breathing at about six breaths a minute.
  const padTone = filter('lowpass', 560);
  const pad = ctx.createGain();
  pad.gain.value = 0;
  padTone.connect(pad).connect(bus);
  lfo(0.1, 0.03, pad.gain);
  const notes = SOUNDS[current].chord.map((hz, i) => {
    const osc = ctx.createOscillator();
    osc.type = i === 0 ? 'sine' : 'triangle';
    osc.frequency.value = hz;
    const v = ctx.createGain();
    v.gain.value = i === 0 ? 0.36 : 0.15;
    osc.connect(v).connect(padTone);
    osc.start();
    return osc;
  });

  return { bus, level, pad, notes, crackle, pinkBuf: pink };
}

function crackles() {
  clearInterval(crackleTimer);
  crackleTimer = setInterval(() => {
    if (!playing || !graph) return;
    const fire = SOUNDS[current].mix.fire || 0;
    if (!fire || Math.random() > 0.55) return;
    const now = ctx.currentTime + Math.random() * 0.12;
    const src = ctx.createBufferSource();
    src.buffer = graph.pinkBuf;
    const env = ctx.createGain();
    const peak = 0.4 + Math.random() * 1.1;
    const len = 0.006 + Math.random() * 0.022;
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, now + len);
    src.connect(env).connect(graph.crackle);
    src.start(now, Math.random() * 6, len + 0.01);
  }, 140);
}

function applyMix(tau) {
  const now = ctx.currentTime;
  const s = SOUNDS[current];
  for (const name of LAYERS) {
    graph.level[name].gain.setTargetAtTime((s.mix[name] || 0) * TRIM[name], now, tau);
  }
  graph.pad.gain.setTargetAtTime(s.pad * 0.34, now, tau);
  s.chord.forEach((hz, i) => graph.notes[i].frequency.setTargetAtTime(hz, now, tau * 0.8));
}

export function isPlaying() {
  return playing;
}

export function currentSound() {
  return current;
}

export async function play() {
  await unlock();
  if (!graph) graph = build();
  playing = true;
  applyMix(0.05);
  graph.bus.gain.cancelScheduledValues(ctx.currentTime);
  graph.bus.gain.setTargetAtTime(0.85, ctx.currentTime, 0.9);
  crackles();
}

export function pause() {
  if (!ctx || !graph) return;
  playing = false;
  clearInterval(crackleTimer);
  graph.bus.gain.cancelScheduledValues(ctx.currentTime);
  graph.bus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.35);
}

export function setSound(id) {
  if (!SOUNDS[id]) return;
  current = id;
  if (graph && ctx) applyMix(0.9);
}

// Fade toward silence as the night ends (0 = full, 1 = almost gone).
export function setFade(amount) {
  if (!graph || !ctx || !playing) return;
  graph.bus.gain.setTargetAtTime(0.85 * (1 - 0.7 * amount), ctx.currentTime, 0.5);
}

export async function playCue(name) {
  await unlock();
  const bank = cues.rain[name];
  if (!bank || !bank.length) return;
  const notes = bank[name === 'tap' ? tapIndex++ % bank.length : 0];
  const now = ctx.currentTime;
  for (const [hz, delay, attack, decay, gain, cutoff, overtone, pan] of notes) {
    const start = now + delay;
    const end = start + attack + decay;
    const lp = filter('lowpass', cutoff);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gain * 1.05, start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, end);
    lp.connect(env);
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = pan;
      env.connect(panner).connect(master);
    } else env.connect(master);
    const fund = ctx.createOscillator();
    fund.frequency.value = hz;
    const harm = ctx.createOscillator();
    harm.type = 'triangle';
    harm.frequency.value = hz * 2;
    const hg = ctx.createGain();
    hg.gain.value = overtone;
    fund.connect(lp);
    harm.connect(hg).connect(lp);
    fund.start(start);
    harm.start(start);
    fund.stop(end + 0.05);
    harm.stop(end + 0.05);
  }
}
