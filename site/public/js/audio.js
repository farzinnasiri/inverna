// One recording from the app. A short hold can end before the audio has
// decoded, so only the most recent request may start a voice.
let ctx, master, data, buffer, voice;
let playing = false;
let generation = 0;
let level = 1;
let notify = () => {};
export const onChange = (fn) => { notify = fn; };
export const isPlaying = () => playing;

function recording() {
  return data ??= fetch('/assets/sounds/nocturne.m4a').then((r) => {
    if (!r.ok) throw new Error('Nocturne unavailable');
    return r.arrayBuffer();
  }).catch((e) => { data = null; throw e; });
}
export function prefetch() {
  recording().catch(() => {});
}

export async function play() {
  if (playing) return;
  const token = ++generation;
  try {
    if (!ctx) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = .9 * level;
      master.connect(ctx.destination);
    }
    playing = true;
    notify();
    const ready = ctx.resume();
    buffer ??= recording().then((bytes) => ctx.decodeAudioData(bytes.slice(0)));
    const [, audio] = await Promise.all([ready, buffer]);
    if (token !== generation) return;
    const src = ctx.createBufferSource();
    src.buffer = audio;
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(1, ctx.currentTime, .6);
    src.connect(gain).connect(master);
    src.start();
    voice = { src, gain };
  } catch {
    if (token !== generation) return;
    buffer = null;
    playing = false;
    notify();
  }
}

export function pause() {
  generation++;
  playing = false;
  if (voice) {
    voice.gain.gain.setTargetAtTime(0, ctx.currentTime, .35);
    voice.src.stop(ctx.currentTime + 2.1);
    voice = null;
  }
  notify();
}

export function setLevel(x) {
  if (x === level) return;
  level = x;
  if (master) master.gain.setTargetAtTime(.9 * level, ctx.currentTime, 1.2);
}
