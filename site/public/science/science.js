import { mountMindTangle } from '/js/visuals.js';

const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ----------------------------------------------------------- 1. Interactive MindTangle Explorer */

const mindSlider = document.getElementById('mind-slider');
const mindReadout = document.getElementById('mind-readout');

function mindLabel(v) {
  if (v < 22) return 'Quiet play';
  if (v < 52) return 'Settling';
  if (v < 80) return 'Busy mind';
  return 'Racing thoughts';
}

mountMindTangle(
  document.getElementById('sci-tangle'),
  () => Number(mindSlider.value) / 100,
  reducedQuery,
);

mindSlider.addEventListener('input', () => {
  mindReadout.textContent = mindLabel(Number(mindSlider.value));
});
mindReadout.textContent = mindLabel(Number(mindSlider.value));

/* ----------------------------------------------------------- 2. Interactive Brainwave Oscilloscope */

const BANDS = {
  beta: {
    title: 'β Beta',
    hz: '13–30 Hz',
    state: 'Active thinking, problem-solving, late-night racing thoughts.',
    role: 'Where most busy minds start at bedtime. Inverna meets you here instead of demanding instant stillness.',
    cycles: 8.5,
    ghost: 12.5,
    amplitude: 16,
    seconds: 1.4,
  },
  alpha: {
    title: 'α Alpha',
    hz: '8–12 Hz',
    state: 'Relaxed wakefulness, eyes resting, inner chatter loosening.',
    role: "Inverna's acoustic descent begins near the Alpha-Theta border (~7.8 Hz).",
    cycles: 4.8,
    ghost: 7,
    amplitude: 18,
    seconds: 2.6,
  },
  theta: {
    title: 'θ Theta',
    hz: '4–8 Hz',
    state: 'Twilight drift, imagery loosening, pre-sleep hypnagogia.',
    role: 'Mid-session modulation settles around ~5 Hz while high frequencies gently melt away.',
    cycles: 2.8,
    ghost: 4,
    amplitude: 19,
    seconds: 4.2,
  },
  delta: {
    title: 'δ Delta',
    hz: '0.5–4 Hz',
    state: 'The slow, even rhythm seen in deep sleep.',
    role: 'Near bedtime, modulation slows toward ~2.4 Hz before fading out on its own.',
    cycles: 1.2,
    ghost: 2,
    amplitude: 20,
    seconds: 6.4,
  },
};

let activeBand = 'alpha';
const bandBtns = [...document.querySelectorAll('[data-band]')];
const bandTitle = document.getElementById('band-title');
const bandHz = document.getElementById('band-hz');
const bandState = document.getElementById('band-state');
const bandRole = document.getElementById('band-role');

const scopeCanvas = document.getElementById('sci-scope');
const scopeCtx = scopeCanvas.getContext('2d');
let sw = 600;
let sh = 74;
let scopeOffset = 0;
let scopeLast = performance.now();
let scopeRaf = 0;
let scopeVisible = false;

function resizeScope() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  sw = scopeCanvas.clientWidth || 600;
  sh = scopeCanvas.clientHeight || 74;
  scopeCanvas.width = Math.max(1, Math.round(sw * dpr));
  scopeCanvas.height = Math.max(1, Math.round(sh * dpr));
  scopeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawScope(0);
}

function traceWave(cycles, amp, phase, stroke, width) {
  const mid = sh * 0.5;
  scopeCtx.beginPath();
  for (let i = 0; i <= 140; i++) {
    const u = i / 140;
    const x = u * sw;
    const y = mid + Math.sin(u * Math.PI * 2 * cycles + scopeOffset + phase) * amp;
    if (i === 0) scopeCtx.moveTo(x, y);
    else scopeCtx.lineTo(x, y);
  }
  scopeCtx.strokeStyle = stroke;
  scopeCtx.lineWidth = width;
  scopeCtx.lineCap = 'round';
  scopeCtx.stroke();
}

function drawScope(dt) {
  const spec = BANDS[activeBand];
  if (!reducedQuery.matches) scopeOffset += (dt * Math.PI * 2) / spec.seconds;
  scopeCtx.clearRect(0, 0, sw, sh);
  scopeCtx.strokeStyle = 'rgba(220, 226, 235, 0.1)';
  scopeCtx.lineWidth = 1;
  scopeCtx.beginPath();
  scopeCtx.moveTo(0, sh * 0.5);
  scopeCtx.lineTo(sw, sh * 0.5);
  scopeCtx.stroke();

  traceWave(spec.ghost, spec.amplitude * 0.45, Math.PI / 3, 'rgba(220, 226, 235, 0.22)', 1.2);
  traceWave(spec.cycles, spec.amplitude, 0, '#C2A15F', 2.2);
}

function loopScope(now) {
  if (!scopeVisible || document.hidden || reducedQuery.matches) return;
  const dt = Math.min(0.05, (now - scopeLast) / 1000);
  scopeLast = now;
  drawScope(dt);
  scopeRaf = requestAnimationFrame(loopScope);
}

function refreshScope() {
  cancelAnimationFrame(scopeRaf);
  scopeLast = performance.now();
  drawScope(0);
  if (scopeVisible && !document.hidden && !reducedQuery.matches) {
    scopeRaf = requestAnimationFrame(loopScope);
  }
}

new ResizeObserver(resizeScope).observe(scopeCanvas);
new IntersectionObserver(([e]) => {
  scopeVisible = e.isIntersecting;
  refreshScope();
}).observe(scopeCanvas);
resizeScope();

for (const btn of bandBtns) {
  btn.addEventListener('click', () => {
    activeBand = btn.dataset.band;
    const b = BANDS[activeBand];
    bandTitle.textContent = b.title;
    bandHz.textContent = b.hz;
    bandState.textContent = b.state;
    bandRole.textContent = b.role;
    for (const other of bandBtns) other.setAttribute('aria-selected', String(other === btn));
    refreshScope();
  });
}

/* ----------------------------------------------------------- 3. Interactive Night Light Warmth Simulator */

const warmthSlider = document.getElementById('sci-warmth');
const warmthReadout = document.getElementById('sci-warmth-readout');
const warmthReset = document.getElementById('sci-warmth-reset');
const specMarker = document.getElementById('sci-spec-marker');

function applyWarmth(w) {
  const clamped = Math.max(0, Math.min(1, w));
  const root = document.documentElement;
  const g = Math.round(255 - 58 * clamped);
  const b = Math.round(255 - 144 * clamped);
  root.style.setProperty('--night-tint', `rgb(255, ${g}, ${b})`);
  root.style.setProperty('--night-opacity', String(clamped * 0.72));
  warmthSlider.value = String(Math.round(clamped * 100));
  warmthReadout.textContent =
    clamped < 0.15 ? 'Neutral' : clamped < 0.48 ? 'Soft warm' : clamped < 0.8 ? 'Candlelight' : 'Ember';
  specMarker.style.left = `${66 + clamped * 26}%`;
}

warmthSlider.addEventListener('input', () => applyWarmth(Number(warmthSlider.value) / 100));
warmthReset.addEventListener('click', () => applyWarmth(0));
applyWarmth(0);
