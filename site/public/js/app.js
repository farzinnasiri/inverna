import { playAmbient, playCue, setAmbientLevel, setDescent, stopTexture } from './audio.js';
import { initLiquidGlass } from './liquid-glass.js';
import { mountLivingSky, mountOrbLens, mountOscilloscope, mountSoundRibbon } from './visuals.js';

const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

// Ensure every reload starts cleanly at top in the pitch-black Hold ritual
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.scrollTo(0, 0);

// Intercept in-page nav links so clicking them smooth-scrolls without leaving a #hash on reload
for (const link of document.querySelectorAll('a[href^="#"]')) {
  link.addEventListener('click', (e) => {
    const id = link.getAttribute('href').slice(1);
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: reducedQuery.matches ? 'auto' : 'smooth' });
  });
}

/* ----------------------------------------------------------- Shared State */

const state = {
  entered: false,
  withWave: false,
  audio: 'paused', // 'paused' | 'loading' | 'playing'
  descent: null,
  reqId: 0,
  warmth: 0,
  scrollFrac: 0,
  holdProgress: 0,
};

/* ----------------------------------------------------------- Living WebGL Sky, Orb & Ribbon */

const orbAnchorEl = document.getElementById('orb-anchor');
const holdOrbEl = document.getElementById('hold-orb');

function getLiveOrbCenter() {
  const el = state.entered ? orbAnchorEl : holdOrbEl;
  if (!el) return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
}

const getSkyState = () => ({
  entered: state.entered,
  withWave: state.withWave,
  playing: state.audio === 'playing',
  scrollFrac: state.scrollFrac,
  holdProgress: state.holdProgress,
  orbCenter: getLiveOrbCenter(),
});

const refreshSky = mountLivingSky(
  document.getElementById('sky-canvas'),
  document.getElementById('fx-canvas'),
  getSkyState,
  reducedQuery,
);
const refreshHoldOrb = mountOrbLens(
  document.getElementById('hold-orb-canvas'),
  () => ({ playing: state.holdProgress > 0.05 || state.audio === 'playing' }),
  reducedQuery,
);
const refreshOrb = mountOrbLens(document.getElementById('orb-canvas'), getSkyState, reducedQuery);
const refreshRibbon = mountSoundRibbon(document.getElementById('ribbon-canvas'), getSkyState, reducedQuery);

/* ----------------------------------------------------------- Morphing Pill Header + Scroll-Driven Stages */

const pillHeaderWrap = document.getElementById('top');
const scrollStages = [...document.querySelectorAll('.scroll-stage')];

function updateScroll() {
  const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  state.scrollFrac = Math.max(0, Math.min(1, window.scrollY / maxScroll));
  pillHeaderWrap.classList.toggle('is-scrolled', window.scrollY > 36);

  if (!reducedQuery.matches && state.entered) {
    const vh = window.innerHeight || 800;
    for (const el of scrollStages) {
      const rect = el.getBoundingClientRect();
      const center = rect.top + rect.height * 0.42;
      const dist = Math.abs(center - vh * 0.5) / (vh * 0.85);
      const focus = Math.max(0.28, Math.min(1, 1.18 - dist * 0.65));
      const shift = Math.max(-18, Math.min(24, (rect.top - vh * 0.25) * 0.04));
      el.style.opacity = focus.toFixed(3);
      el.style.transform = `translateY(${shift.toFixed(1)}px) scale(${(0.975 + 0.025 * focus).toFixed(4)})`;
    }
  }
}

window.addEventListener('scroll', updateScroll, { passive: true });
window.addEventListener('resize', updateScroll, { passive: true });

/* ----------------------------------------------------------- Audio Controls */

const orbButton = document.getElementById('orb-button');
const orbIcon = document.getElementById('orb-icon');
const orbRipple = document.getElementById('orb-ripple');
const orbCaption = document.getElementById('orb-caption');
const headerSoundBtn = document.getElementById('header-sound');
const audioStatus = document.getElementById('audio-status');
const descentSlider = document.getElementById('descent-slider');
const descentReadout = document.getElementById('descent-readout');

function triggerOrbRipple() {
  if (reducedQuery.matches) return;
  orbRipple.classList.remove('is-pulsing');
  void orbRipple.offsetWidth;
  orbRipple.classList.add('is-pulsing');
}

function syncAudioUI() {
  const playing = state.audio === 'playing';
  const loading = state.audio === 'loading';

  orbButton.setAttribute('aria-pressed', String(playing));
  orbButton.setAttribute('aria-label', playing ? 'Pause ambient sound' : 'Play ambient sound');
  headerSoundBtn.setAttribute('aria-pressed', String(playing));

  orbIcon.innerHTML = playing
    ? '<svg viewBox="0 0 24 24" width="26" height="26"><rect fill="currentColor" x="6.5" y="5" width="3.8" height="14" rx="1.6"/><rect fill="currentColor" x="13.7" y="5" width="3.8" height="14" rx="1.6"/></svg>'
    : '<svg class="icon-play" viewBox="0 0 24 24" width="30" height="30"><path fill="currentColor" d="M8.5 5.4c0-.8.86-1.28 1.54-.86l9.6 5.95a1 1 0 0 1 0 1.7l-9.6 5.95c-.68.42-1.54-.07-1.54-.86V5.4Z"/></svg>';

  orbCaption.textContent = playing ? 'Playing softly · Tap to pause' : loading ? 'Waking sound…' : 'Tap to listen';
  refreshSky();
  refreshOrb();
  refreshRibbon();
}

function pauseAudio() {
  state.reqId++;
  state.audio = 'paused';
  stopTexture();
  syncAudioUI();
}

async function startAmbientSound(targetLevel = 0.34, fadeTau = 0.85) {
  const id = ++state.reqId;
  const isCurrent = () => id === state.reqId;
  state.audio = 'loading';
  syncAudioUI();
  try {
    await Promise.race([
      playAmbient(targetLevel, fadeTau, isCurrent, () => state.descent),
      new Promise((_, reject) => setTimeout(() => reject(new Error('audio-timeout')), 2400)),
    ]);
    if (!isCurrent()) return;
    state.audio = 'playing';
    audioStatus.textContent = 'Ambient sound playing softly';
    syncAudioUI();
  } catch {
    if (!isCurrent()) return;
    pauseAudio();
  }
}

function toggleSound() {
  triggerOrbRipple();
  if (state.audio !== 'paused') pauseAudio();
  else startAmbientSound(0.36, 0.5);
}

orbButton.addEventListener('click', toggleSound);
headerSoundBtn.addEventListener('click', toggleSound);

descentSlider.addEventListener('input', () => {
  const mins = Number(descentSlider.value);
  const left = 60 - mins;
  descentReadout.textContent = left === 0 ? 'Bedtime' : `${left} min before bed`;
  state.descent = mins / 60;
  if (state.audio === 'playing') setDescent(state.descent);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.audio !== 'paused') pauseAudio();
});

/* ----------------------------------------------------------- OPENING RITUAL: Hold 2s -> Morph into Hero Orb */

const entryVeil = document.getElementById('entry-veil');
const holdOrb = document.getElementById('hold-orb');
const holdProgressEl = document.getElementById('hold-progress');
const holdGlowEl = document.getElementById('hold-glow');
const holdLabel = document.getElementById('hold-label');
const skipEntryBtn = document.getElementById('skip-entry');
const orbAnchor = document.getElementById('orb-anchor');

const HOLD_MS = 2000;
let holding = false;
let holdValue = 0; // 0..1
let holdRaf = 0;
let lastHoldTs = 0;
let audioStartedDuringHold = false;

function renderHoldVisual() {
  state.holdProgress = holdValue;
  holdProgressEl.style.strokeDashoffset = String((1 - holdValue) * 100);
  holdProgressEl.style.opacity = holdValue > 0.005 ? '1' : '0';
  holdGlowEl.style.opacity = String(0.16 + holdValue * 0.78);
  holdGlowEl.style.transform = `scale(${(0.84 + holdValue * 0.42).toFixed(3)})`;
  if (holdValue > 0.06 && holdValue < 0.99) {
    holdLabel.textContent = holdValue > 0.58 ? 'Opening…' : 'Keep holding…';
  } else if (!holding && holdValue <= 0.02) {
    holdLabel.textContent = 'Hold to enter';
  }
  refreshHoldOrb();
}

function finishEntry(withMorph) {
  if (state.entered) return;
  state.entered = true;
  state.withWave = Boolean(withMorph);
  cancelAnimationFrame(holdRaf);
  state.holdProgress = 0;
  window.scrollTo(0, 0);

  if (withMorph && !reducedQuery.matches) {
    // Morph the Hold Orb cleanly onto the Hero Sound Orb's exact coordinates while the black void blooms open
    const from = holdOrb.getBoundingClientRect();
    const to = orbAnchor.getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const scale = to.width / Math.max(1, from.width);

    entryVeil.classList.add('is-morphing');
    holdOrb.style.transition = 'transform 820ms cubic-bezier(0.22, 1, 0.36, 1), opacity 540ms ease 300ms';
    holdOrb.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(3)})`;
    holdOrb.style.opacity = '0';

    document.body.classList.remove('is-gated');
    document.body.classList.add('is-entered');
    updateScroll();
    syncPillarThumb();
    syncGameThumb();
    playCue('exhale').catch(() => {});
    if (audioStartedDuringHold) setAmbientLevel(0.32, 1.2);
    setTimeout(() => {
      triggerOrbRipple();
      entryVeil.classList.add('is-gone');
    }, 840);
  } else {
    document.body.classList.remove('is-gated');
    document.body.classList.add('is-entered');
    entryVeil.classList.add('is-gone');
    updateScroll();
    syncPillarThumb();
    syncGameThumb();
  }
}

function stepHold(now) {
  if (state.entered) return;
  const dt = Math.min(50, now - lastHoldTs);
  lastHoldTs = now;

  if (holding) {
    holdValue = Math.min(1, holdValue + dt / HOLD_MS);
    if (audioStartedDuringHold) {
      setAmbientLevel(0.04 + holdValue * 0.24, 0.25);
    }
  } else {
    holdValue = Math.max(0, holdValue - dt / 520);
  }

  renderHoldVisual();

  if (holdValue >= 1) {
    holding = false;
    finishEntry(true);
    return;
  }

  if (holding || holdValue > 0.001) {
    holdRaf = requestAnimationFrame(stepHold);
  } else if (audioStartedDuringHold && !state.entered) {
    audioStartedDuringHold = false;
    pauseAudio();
  }
}

function beginHold(e) {
  if (state.entered) return;
  if (e && e.button !== undefined && e.button !== 0) return;
  holding = true;
  holdOrb.classList.add('is-holding');
  lastHoldTs = performance.now();
  if (!audioStartedDuringHold) {
    audioStartedDuringHold = true;
    startAmbientSound(0.08, 1.4);
  }
  cancelAnimationFrame(holdRaf);
  holdRaf = requestAnimationFrame(stepHold);
}

function releaseHold() {
  if (!holding) return;
  holding = false;
  holdOrb.classList.remove('is-holding');
  lastHoldTs = performance.now();
  cancelAnimationFrame(holdRaf);
  holdRaf = requestAnimationFrame(stepHold);
}

holdOrb.addEventListener('pointerdown', (e) => {
  holdOrb.setPointerCapture?.(e.pointerId);
  beginHold(e);
});
holdOrb.addEventListener('pointerup', releaseHold);
holdOrb.addEventListener('pointercancel', releaseHold);
holdOrb.addEventListener('keydown', (e) => {
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    if (!holding) beginHold();
  }
});
holdOrb.addEventListener('keyup', (e) => {
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    releaseHold();
  }
});
holdOrb.addEventListener('blur', releaseHold);
skipEntryBtn.addEventListener('click', () => finishEntry(false));

/* ----------------------------------------------------------- Sliding Segmented Controls */

function bindSegmented(container, selector, activeAttr) {
  const thumb = container.querySelector('.seg-thumb');
  const buttons = [...container.querySelectorAll(selector)];

  function positionThumb() {
    const active = buttons.find((b) => b.getAttribute(activeAttr) === 'true') || buttons[0];
    if (!active || !thumb) return;
    thumb.style.width = `${active.offsetWidth}px`;
    thumb.style.transform = `translateX(${active.offsetLeft - 4}px)`;
  }

  new ResizeObserver(positionThumb).observe(container);
  requestAnimationFrame(positionThumb);
  return positionThumb;
}

const syncPillarThumb = bindSegmented(document.getElementById('pillar-switcher'), '.seg-btn', 'aria-selected');
const syncGameThumb = bindSegmented(document.getElementById('game-switcher'), '.seg-btn', 'aria-selected');

/* ----------------------------------------------------------- Science Curve, Tabs, Scope & Light */

const descentBand = document.getElementById('descent-card');
const curveObs = new IntersectionObserver(
  ([entry]) => {
    if (entry.isIntersecting) {
      descentBand.classList.add('is-drawn');
      curveObs.disconnect();
    }
  },
  { threshold: 0.35 },
);
curveObs.observe(descentBand);

const pillarBtns = [...document.querySelectorAll('#pillar-switcher .seg-btn')];
const pillarPanels = {
  attention: document.getElementById('panel-attention'),
  sound: document.getElementById('panel-sound'),
  light: document.getElementById('panel-light'),
};

for (const btn of pillarBtns) {
  btn.addEventListener('click', () => {
    const key = btn.dataset.pillar;
    for (const b of pillarBtns) {
      const sel = b === btn;
      b.setAttribute('aria-selected', String(sel));
      pillarPanels[b.dataset.pillar].hidden = !sel;
    }
    syncPillarThumb();
    if (key === 'sound') refreshScope();
  });
}

const BANDS = {
  beta: { title: 'Beta · Alert thinking', hz: '13–30 Hz', cycles: 8.5, ghost: 12.5, amplitude: 16, seconds: 1.4 },
  alpha: { title: 'Alpha · Relaxed', hz: '8–12 Hz', cycles: 4.8, ghost: 7, amplitude: 18, seconds: 2.6 },
  theta: { title: 'Theta · Drifting off', hz: '4–8 Hz', cycles: 2.8, ghost: 4, amplitude: 19, seconds: 4.2 },
  delta: { title: 'Delta · Deep rest', hz: '0.5–4 Hz', cycles: 1.2, ghost: 2, amplitude: 20, seconds: 6.4 },
};

let activeBand = 'alpha';
const bandBtns = [...document.querySelectorAll('[data-band]')];
const bandTitle = document.getElementById('band-title');
const bandHz = document.getElementById('band-hz');
const refreshScope = mountOscilloscope(document.getElementById('scope-canvas'), () => BANDS[activeBand], reducedQuery);

for (const btn of bandBtns) {
  btn.addEventListener('click', () => {
    activeBand = btn.dataset.band;
    bandTitle.textContent = BANDS[activeBand].title;
    bandHz.textContent = BANDS[activeBand].hz;
    for (const b of bandBtns) b.setAttribute('aria-pressed', String(b === btn));
    refreshScope();
  });
}

const warmthSlider = document.getElementById('warmth-slider');
const warmthReadout = document.getElementById('warmth-readout');
const warmthReset = document.getElementById('warmth-reset');
const spectrumMarker = document.getElementById('spectrum-marker');

function applyWarmth(w) {
  state.warmth = Math.max(0, Math.min(1, w));
  const root = document.documentElement;
  const g = Math.round(255 - 58 * state.warmth);
  const b = Math.round(255 - 144 * state.warmth);
  root.style.setProperty('--night-tint', `rgb(255, ${g}, ${b})`);
  root.style.setProperty('--night-opacity', String(state.warmth * 0.72));
  warmthSlider.value = String(Math.round(state.warmth * 100));
  warmthReadout.textContent =
    state.warmth < 0.15 ? 'Neutral' : state.warmth < 0.48 ? 'Soft warm' : state.warmth < 0.8 ? 'Candlelight' : 'Ember';
  spectrumMarker.style.left = `${66 + state.warmth * 26}%`;
}

warmthSlider.addEventListener('input', () => applyWarmth(Number(warmthSlider.value) / 100));
warmthReset.addEventListener('click', () => applyWarmth(0));
applyWarmth(0);

/* ----------------------------------------------------------- Game Switcher (4 Real Playable Mini-Games!) */

const gameBtns = [...document.querySelectorAll('#game-switcher .seg-btn')];
const gamePanels = {
  kumiko: document.getElementById('gpanel-kumiko'),
  dim: document.getElementById('gpanel-dim'),
  hue: document.getElementById('gpanel-hue'),
  drift: document.getElementById('gpanel-drift'),
};

for (const btn of gameBtns) {
  btn.addEventListener('click', () => {
    for (const b of gameBtns) {
      const sel = b === btn;
      b.setAttribute('aria-selected', String(sel));
      gamePanels[b.dataset.game].hidden = !sel;
    }
    syncGameThumb();
  });
}

/* --- GAME 1: KUMIKO --- */
const KUMIKO_SHAPES = {
  corner: { ports: [0, 1, 1, 0], path: 'M 50 100 A 50 50 0 0 1 100 50' },
  tee: { ports: [0, 1, 1, 1], path: 'M 0 50 C 28 50 50 72 50 100 M 100 50 C 72 50 50 72 50 100 M 0 50 L 100 50' },
  weave: { ports: [1, 1, 1, 1], path: 'M 50 0 A 50 50 0 0 0 100 50 M 0 50 A 50 50 0 0 1 50 100' },
};
const KUMIKO_SPEC = [
  { type: 'corner', target: 0 }, { type: 'tee', target: 0 }, { type: 'corner', target: 1 },
  { type: 'tee', target: 3 }, { type: 'weave', target: 0 }, { type: 'tee', target: 1 },
  { type: 'corner', target: 3 }, { type: 'tee', target: 2 }, { type: 'corner', target: 2 },
];
const kumikoBoard = document.getElementById('kumiko-board');
const kumikoStatus = document.getElementById('kumiko-status');
const kumikoSeal = document.getElementById('kumiko-seal');
let kumikoRots = KUMIKO_SPEC.map((s) => s.target);
let kumikoSolved = false;

function rotatedPorts(type, rot) {
  const base = KUMIKO_SHAPES[type].ports;
  const r = ((rot % 4) + 4) % 4;
  return [base[(4 - r) % 4], base[(5 - r) % 4], base[(6 - r) % 4], base[(7 - r) % 4]];
}

const kumikoEls = KUMIKO_SPEC.map((spec, idx) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'kumiko-tile';
  btn.setAttribute('aria-label', `Rotate Kumiko tile ${idx + 1}`);
  btn.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${KUMIKO_SHAPES[spec.type].path}"/></svg>`;
  btn.addEventListener('click', () => {
    kumikoRots[idx] += 1;
    const was = kumikoSolved;
    renderKumiko();
    playCue(!was && kumikoSolved ? 'chime' : 'tap').catch(() => {});
  });
  kumikoBoard.append(btn);
  return btn;
});

function renderKumiko() {
  const ports = KUMIKO_SPEC.map((s, i) => rotatedPorts(s.type, kumikoRots[i]));
  let allClosed = true;
  for (let i = 0; i < 9; i++) {
    const r = Math.floor(i / 3), c = i % 3, p = ports[i];
    let open = 0, linked = 0;
    if (p[0]) (r > 0 && ports[i - 3][2] ? linked++ : open++);
    if (p[1]) (c < 2 && ports[i + 1][3] ? linked++ : open++);
    if (p[2]) (r < 2 && ports[i + 3][0] ? linked++ : open++);
    if (p[3]) (c > 0 && ports[i - 1][1] ? linked++ : open++);
    if (open > 0) allClosed = false;
    kumikoEls[i].querySelector('svg').style.transform = `rotate(${kumikoRots[i] * 90}deg)`;
    kumikoEls[i].classList.toggle('is-linked', open === 0 && linked > 0);
  }
  kumikoSolved = allClosed;
  kumikoBoard.classList.toggle('is-solved', allClosed);
  kumikoSeal.classList.toggle('is-lit', allClosed);
  kumikoStatus.textContent = allClosed ? 'Knot closed.' : 'Tap open tiles to close the knot';
}

function scrambleKumiko(det = false) {
  const offsets = [1, 0, 1, 0, 0, 0, 0, 0, 2];
  kumikoRots = KUMIKO_SPEC.map((s, i) => s.target + (det ? offsets[i] : Math.floor(Math.random() * 4)));
  if (kumikoRots.every((rot, i) => (rot - KUMIKO_SPEC[i].target) % 4 === 0)) {
    kumikoRots[0] += 1; kumikoRots[2] += 1; kumikoRots[8] += 2;
  }
  renderKumiko();
}
document.getElementById('kumiko-reset').addEventListener('click', () => scrambleKumiko(false));
scrambleKumiko(true);

/* --- GAME 2: DIM --- */
const dimBoard = document.getElementById('dim-board');
const dimStatus = document.getElementById('dim-status');
let dimLights = Array(16).fill(false);

const dimTiles = Array.from({ length: 16 }, (_, idx) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dim-tile';
  btn.setAttribute('aria-label', `Row ${Math.floor(idx / 4) + 1}, column ${(idx % 4) + 1}`);
  btn.addEventListener('click', () => {
    if (dimLights.every((v) => !v)) return;
    flipDim(idx);
    renderDim();
    playCue(dimLights.every((v) => !v) ? 'chime' : 'tap').catch(() => {});
  });
  dimBoard.append(btn);
  return btn;
});

function flipDim(idx) {
  const r = Math.floor(idx / 4), c = idx % 4;
  for (const [nr, nc] of [[r, c], [r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
    if (nr >= 0 && nr < 4 && nc >= 0 && nc < 4) dimLights[nr * 4 + nc] = !dimLights[nr * 4 + nc];
  }
}

function renderDim() {
  let lit = 0;
  dimTiles.forEach((tile, i) => {
    tile.setAttribute('aria-pressed', String(dimLights[i]));
    if (dimLights[i]) lit++;
  });
  dimStatus.textContent = lit === 0 ? 'All dark.' : `${lit} ${lit === 1 ? 'light' : 'lights'} left`;
}

function resetDim() {
  dimLights = Array(16).fill(false);
  for (const p of [5, 10]) flipDim(p);
  renderDim();
}
document.getElementById('dim-reset').addEventListener('click', resetDim);
resetDim();

/* --- GAME 3: HUE (4x4 Watchmaker Ink & Brass Gradient — exact tokens.ts tones) --- */
const hueBoard = document.getElementById('hue-board');
const hueStatus = document.getElementById('hue-status');
const HUE_CORNERS = {
  tl: [44, 65, 92],    // Deep Navy Slate (#446582 darkened for OLED)
  tr: [90, 82, 126],   // Smoky Indigo (#67608C)
  bl: [122, 66, 74],   // Oxblood (#9A4C53)
  br: [194, 161, 95],  // Antique Brass (#C2A15F)
};
const HUE_LOCKED = new Set([0, 3, 12, 15]);
const HUE_COLORS = Array.from({ length: 16 }, (_, i) => {
  const u = (i % 4) / 3;
  const v = Math.floor(i / 4) / 3;
  const c = [0, 1, 2].map((ch) => {
    const top = HUE_CORNERS.tl[ch] * (1 - u) + HUE_CORNERS.tr[ch] * u;
    const bot = HUE_CORNERS.bl[ch] * (1 - u) + HUE_CORNERS.br[ch] * u;
    return Math.round(top * (1 - v) + bot * v);
  });
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
});

let hueOrder = Array.from({ length: 16 }, (_, i) => i);
let huePicked = null;

const hueTiles = Array.from({ length: 16 }, (_, slot) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'hue-tile' + (HUE_LOCKED.has(slot) ? ' is-locked' : '');
  if (HUE_LOCKED.has(slot)) btn.disabled = true;
  btn.setAttribute('aria-label', HUE_LOCKED.has(slot) ? `Locked corner tile ${slot + 1}` : `Colour tile ${slot + 1}`);
  btn.addEventListener('click', () => {
    if (HUE_LOCKED.has(slot)) return;
    if (huePicked === null) {
      huePicked = slot;
      renderHue();
      playCue('tap').catch(() => {});
      return;
    }
    if (huePicked === slot) {
      huePicked = null;
      renderHue();
      return;
    }
    [hueOrder[huePicked], hueOrder[slot]] = [hueOrder[slot], hueOrder[huePicked]];
    huePicked = null;
    renderHue();
    const solved = hueOrder.every((val, i) => val === i);
    playCue(solved ? 'chime' : 'tap').catch(() => {});
  });
  hueBoard.append(btn);
  return btn;
});

function renderHue() {
  let wrong = 0;
  hueTiles.forEach((btn, slot) => {
    btn.style.backgroundColor = HUE_COLORS[hueOrder[slot]];
    btn.classList.toggle('is-picked', slot === huePicked);
    if (hueOrder[slot] !== slot) wrong++;
  });
  hueStatus.textContent = wrong === 0 ? 'Gradient complete.' : 'Tap two tiles to swap';
}

function scrambleHue(det = false) {
  hueOrder = Array.from({ length: 16 }, (_, i) => i);
  huePicked = null;
  if (det) {
    // Clean, approachable 3-swap scramble
    [[5, 10], [6, 9], [1, 14]].forEach(([a, b]) => { [hueOrder[a], hueOrder[b]] = [hueOrder[b], hueOrder[a]]; });
  } else {
    const free = hueOrder.filter((i) => !HUE_LOCKED.has(i));
    for (let i = free.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [free[i], free[j]] = [free[j], free[i]];
    }
    let k = 0;
    for (let i = 0; i < 16; i++) if (!HUE_LOCKED.has(i)) hueOrder[i] = free[k++];
  }
  renderHue();
}
document.getElementById('hue-reset').addEventListener('click', () => scrambleHue(false));
scrambleHue(true);

/* --- GAME 4: DRIFT (3x3 Watchmaker Sliding Tiles) --- */
const driftBoard = document.getElementById('drift-board');
const driftStatus = document.getElementById('drift-status');
let driftGrid = [1, 2, 3, 4, 5, 6, 7, 8, 0];

const driftTiles = Array.from({ length: 9 }, (_, slot) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'drift-tile';
  btn.addEventListener('click', () => {
    const empty = driftGrid.indexOf(0);
    const r = Math.floor(slot / 3), c = slot % 3;
    const er = Math.floor(empty / 3), ec = empty % 3;
    if (Math.abs(r - er) + Math.abs(c - ec) !== 1) return;
    [driftGrid[slot], driftGrid[empty]] = [driftGrid[empty], driftGrid[slot]];
    renderDrift();
    const solved = driftGrid.every((v, i) => v === (i === 8 ? 0 : i + 1));
    playCue(solved ? 'chime' : 'tap').catch(() => {});
  });
  driftBoard.append(btn);
  return btn;
});

function renderDrift() {
  let solved = true;
  driftTiles.forEach((btn, i) => {
    const v = driftGrid[i];
    btn.textContent = v === 0 ? '' : String(v);
    btn.classList.toggle('is-empty', v === 0);
    const right = v !== 0 && v === i + 1;
    btn.classList.toggle('is-right', right);
    btn.setAttribute('aria-label', v === 0 ? 'Empty space' : `Tile ${v}`);
    if (v !== (i === 8 ? 0 : i + 1)) solved = false;
  });
  driftStatus.textContent = solved ? 'Back in order.' : 'Tap a tile beside the gap to slide';
}

function scrambleDrift(det = false) {
  driftGrid = [1, 2, 3, 4, 5, 6, 7, 8, 0];
  // Legal random walk from solved guarantees 100% solvability!
  const steps = det ? [7, 4, 5, 8, 7, 6] : null;
  if (steps) {
    for (const move of steps) {
      const empty = driftGrid.indexOf(0);
      [driftGrid[move], driftGrid[empty]] = [driftGrid[empty], driftGrid[move]];
    }
  } else {
    let prev = -1;
    for (let s = 0; s < 18; s++) {
      const empty = driftGrid.indexOf(0);
      const er = Math.floor(empty / 3), ec = empty % 3;
      const nbrs = [];
      for (const [nr, nc] of [[er - 1, ec], [er + 1, ec], [er, ec - 1], [er, ec + 1]]) {
        if (nr >= 0 && nr < 3 && nc >= 0 && nc < 3) {
          const idx = nr * 3 + nc;
          if (idx !== prev) nbrs.push(idx);
        }
      }
      const pick = nbrs[Math.floor(Math.random() * nbrs.length)];
      prev = empty;
      [driftGrid[pick], driftGrid[empty]] = [driftGrid[empty], driftGrid[pick]];
    }
  }
  renderDrift();
}
document.getElementById('drift-reset').addEventListener('click', () => scrambleDrift(false));
scrambleDrift(true);

initLiquidGlass();

// Only bypass the black Hold ritual if explicitly requested with ?skip=1 (never on normal reload or hash)
if (window.location.search.includes('skip=1')) {
  finishEntry(false);
}

syncAudioUI();
updateScroll();
