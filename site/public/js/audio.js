import { cues } from './notes.js';

let ctx;
let master;
let active;
let tapIndex = 0;
const decodedBuffers = new Map();

// Soft chord voicings matching src/core/sound/harmonics.ts (D Dorian, C Maj9, F Lydian)
const PAD_CHORDS = {
  rain: [146.83, 220.0, 261.63, 329.63],
  waves: [130.81, 196.0, 246.94, 293.66],
  hearth: [174.61, 220.0, 261.63, 329.63],
};

export async function unlockAudio() {
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = 0.7;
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
  const cutoff = 3600 - 2850 * smoothstep(p);
  const depthVal = (0.14 + 0.14 * smoothstep(p)) * 0.55;

  active.pulse.frequency.setTargetAtTime(modHz, now, 0.12);
  active.filter.frequency.setTargetAtTime(cutoff, now, 0.12);
  active.depth.gain.setTargetAtTime(depthVal, now, 0.12);
  active.padFilter.frequency.setTargetAtTime(640 - 300 * smoothstep(p), now, 0.14);
}

export function stopTexture() {
  if (!active || !ctx) return;
  const prev = active;
  active = undefined;
  const now = ctx.currentTime;
  prev.fade.gain.setTargetAtTime(0, now, 0.08);
  const stopAt = now + 0.42;
  try {
    prev.source.stop(stopAt);
    prev.pulse.stop(stopAt);
    prev.breathLfo.stop(stopAt);
    for (const osc of prev.padOscs) osc.stop(stopAt);
  } catch {
    // Already stopped
  }
}

export async function playTexture(name, isCurrent, getDescent) {
  await unlockAudio();
  const buffer = await loadTexture(name);
  if (!isCurrent()) return;
  stopTexture();

  const now = ctx.currentTime;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 5800;

  const modulation = ctx.createGain();
  modulation.gain.value = 1;

  const pulse = ctx.createOscillator();
  pulse.type = 'sine';
  pulse.frequency.value = 5.2;

  const depth = ctx.createGain();
  depth.gain.value = 0.04;
  pulse.connect(depth).connect(modulation.gain);

  // Subtle warm Soft Chords harmonic pad with 0.1 Hz breath swell
  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.value = 580;

  const padGain = ctx.createGain();
  padGain.gain.value = 0.055;

  const breathLfo = ctx.createOscillator();
  breathLfo.type = 'sine';
  breathLfo.frequency.value = 0.1;
  const breathDepth = ctx.createGain();
  breathDepth.gain.value = 0.018;
  breathLfo.connect(breathDepth).connect(padGain.gain);

  const padOscs = (PAD_CHORDS[name] || PAD_CHORDS.waves).map((freq, idx) => {
    const osc = ctx.createOscillator();
    osc.type = idx === 0 ? 'sine' : 'triangle';
    osc.frequency.value = freq;
    const voiceGain = ctx.createGain();
    voiceGain.gain.value = idx === 0 ? 0.34 : 0.16;
    osc.connect(voiceGain).connect(padFilter);
    return osc;
  });

  const fade = ctx.createGain();
  fade.gain.value = 0.0001;

  source.connect(filter).connect(modulation).connect(fade);
  padFilter.connect(padGain).connect(fade);
  fade.connect(master);

  active = { source, filter, modulation, pulse, depth, padFilter, padGain, breathLfo, padOscs, fade };

  const d = getDescent?.();
  if (typeof d === 'number') setDescent(d);

  fade.gain.setTargetAtTime(0.76, now, 0.24);
  source.start(now);
  pulse.start(now);
  breathLfo.start(now);
  for (const osc of padOscs) osc.start(now);

  source.onended = () => {
    for (const node of [source, filter, modulation, pulse, depth, padFilter, padGain, breathLfo, breathDepth, fade, ...padOscs]) {
      try { node.disconnect(); } catch {}
    }
  };
}

export async function playCue(sceneName, cueName) {
  await unlockAudio();
  const bank = cues[sceneName] || cues.waves;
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
    env.gain.linearRampToValueAtTime(level * 1.1, start + attack);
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
