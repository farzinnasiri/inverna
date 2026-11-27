import { cues } from './notes.js';

let ctx;
let master;
let active;
let tapIndex = 0;
const decodedBuffers = new Map();

// Soft harmonic chords in D Dorian (Nocturne/Rain calm midnight voicing)
const PAD_CHORDS = {
  rain: [146.83, 220.0, 261.63, 329.63],
  hearth: [174.61, 220.0, 261.63, 329.63],
};

export async function unlockAudio() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = 0.95;
    master.connect(ctx.destination);
  }
  if (ctx.state !== 'running') {
    await ctx.resume();
  }
}

function loadTexture(name) {
  if (!decodedBuffers.has(name)) {
    const promise = fetch(`/assets/${name}.m4a`)
      .then((res) => {
        if (!res.ok) throw new Error('Audio unavailable');
        return res.arrayBuffer();
      })
      .then((buf) => ctx.decodeAudioData(buf))
      .catch((err) => {
        decodedBuffers.delete(name);
        throw err;
      });
    decodedBuffers.set(name, promise);
  }
  return decodedBuffers.get(name);
}

const smoothstep = (t) => t * t * (3 - 2 * t);

export function setDescent(progress) {
  if (!active || !ctx) return;
  const p = Math.max(0, Math.min(1, progress));
  const now = ctx.currentTime;
  const firstHalf = p < 0.5;
  const startHz = firstHalf ? 7.8 : 5.0;
  const endHz = firstHalf ? 5.0 : 2.4;
  const frac = smoothstep(firstHalf ? p * 2 : p * 2 - 1);
  const modHz = startHz + (endHz - startHz) * frac;
  const cutoff = 3200 - 2450 * smoothstep(p);
  const depthVal = (0.12 + 0.14 * smoothstep(p)) * 0.5;

  active.pulse.frequency.setTargetAtTime(modHz, now, 0.15);
  active.filter.frequency.setTargetAtTime(cutoff, now, 0.15);
  active.depth.gain.setTargetAtTime(depthVal, now, 0.15);
  active.padFilter.frequency.setTargetAtTime(580 - 260 * smoothstep(p), now, 0.16);
}

export function setAmbientLevel(level, tau = 0.35) {
  if (!active || !ctx) return;
  active.fade.gain.setTargetAtTime(Math.max(0.0001, level), ctx.currentTime, tau);
}

export function stopTexture() {
  if (!active || !ctx) return;
  const prev = active;
  active = undefined;
  const now = ctx.currentTime;
  prev.fade.gain.setTargetAtTime(0, now, 0.1);
  const stopAt = now + 0.48;
  try {
    prev.source.stop(stopAt);
    prev.pulse.stop(stopAt);
    prev.breathLfo.stop(stopAt);
    for (const osc of prev.padOscs) osc.stop(stopAt);
  } catch {}
}

// Generate an instant seamless 6-second 1/f pink-brown ambient rain buffer on-device (0ms latency!)
function buildSynthRainBuffer() {
  const sr = ctx.sampleRate || 44100;
  const len = Math.floor(sr * 6);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    // Cross-fade ends so loop is 100% seamless
    const xf = Math.floor(sr * 0.25);
    for (let i = 0; i < xf; i++) {
      const w = i / xf;
      out[i] = out[i] * w + out[len - xf + i] * (1 - w);
    }
  }
  return buf;
}

export function isAudioRunning() {
  return Boolean(active && ctx && ctx.state === 'running');
}

export async function playAmbient(targetLevel = 0.78, fadeTau = 0.85, isCurrent = () => true, getDescent = () => null) {
  await unlockAudio();
  if (!isCurrent()) return;

  // Prefer pre-decoded rain.m4a if ready; otherwise use instant zero-latency 1/f synth buffer so sound ALWAYS starts immediately!
  let buffer = null;
  let isRecorded = false;
  try {
    buffer = await Promise.race([
      loadTexture('rain'),
      new Promise((res) => setTimeout(() => res(null), 350)),
    ]);
    isRecorded = Boolean(buffer);
  } catch {
    buffer = null;
  }
  if (!isCurrent()) return;
  if (!buffer) buffer = buildSynthRainBuffer();
  stopTexture();

  const now = ctx.currentTime;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;

  // rain.m4a is mastered very softly (-26.4 dB RMS / -10.2 dB peak); apply clean +7.6 dB makeup gain so it is warmly audible
  const rainGain = ctx.createGain();
  rainGain.gain.value = isRecorded ? 2.4 : 1.0;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 3000;

  const modulation = ctx.createGain();
  modulation.gain.value = 1;

  const pulse = ctx.createOscillator();
  pulse.type = 'sine';
  pulse.frequency.value = 5.0;

  const depth = ctx.createGain();
  depth.gain.value = 0.05;
  pulse.connect(depth).connect(modulation.gain);

  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.value = 540;

  const padGain = ctx.createGain();
  padGain.gain.value = 0.16;

  const breathLfo = ctx.createOscillator();
  breathLfo.type = 'sine';
  breathLfo.frequency.value = 0.1;
  const breathDepth = ctx.createGain();
  breathDepth.gain.value = 0.035;
  breathLfo.connect(breathDepth).connect(padGain.gain);

  const padOscs = PAD_CHORDS.rain.map((freq, idx) => {
    const osc = ctx.createOscillator();
    osc.type = idx === 0 ? 'sine' : 'triangle';
    osc.frequency.value = freq;
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = idx === 0 ? 0.36 : 0.16;
    osc.connect(voiceGain).connect(padFilter);
    return osc;
  });

  const fade = ctx.createGain();
  fade.gain.setValueAtTime(0.0001, now);

  source.connect(rainGain).connect(filter).connect(modulation).connect(fade);
  padFilter.connect(padGain).connect(fade);
  fade.connect(master);

  active = { source, rainGain, filter, modulation, pulse, depth, padFilter, padGain, breathLfo, padOscs, fade };

  const d = getDescent?.();
  if (typeof d === 'number') setDescent(d);

  fade.gain.setTargetAtTime(targetLevel, now, fadeTau);
  source.start(now);
  pulse.start(now);
  breathLfo.start(now);
  for (const osc of padOscs) osc.start(now);

  source.onended = () => {
    for (const node of [source, rainGain, filter, modulation, pulse, depth, padFilter, padGain, breathLfo, breathDepth, fade, ...padOscs]) {
      try { node.disconnect(); } catch {}
    }
  };
}

export async function playCue(cueName) {
  await unlockAudio();
  const bank = cues.rain;
  const variations = bank[cueName];
  if (!variations || !variations.length) return;
  const notes = variations[cueName === 'tap' ? tapIndex++ % variations.length : 0];
  const now = ctx.currentTime;

  for (const [frequency, delay, attack, decay, level, cutoff, overtone, pan] of notes) {
    const start = now + delay;
    const end = start + attack + decay;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    filter.Q.value = 0.7;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(level * 1.05, start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, end);

    filter.connect(env);
    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.value = pan;
      env.connect(panner).connect(master);
    } else {
      env.connect(master);
    }

    const fund = ctx.createOscillator();
    fund.type = 'sine';
    fund.frequency.value = frequency;

    const harm = ctx.createOscillator();
    harm.type = 'triangle';
    harm.frequency.value = frequency * 2;

    const harmGain = ctx.createGain();
    harmGain.gain.value = overtone;

    fund.connect(filter);
    harm.connect(harmGain).connect(filter);

    fund.start(start);
    harm.start(start);
    fund.stop(end + 0.04);
    harm.stop(end + 0.04);

    harm.onended = () => {
      for (const n of [fund, harm, harmGain, filter, env, panner]) {
        try { n?.disconnect(); } catch {}
      }
    };
  }
}
