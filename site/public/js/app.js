import { playCue, playTexture, setDescent, stopTexture } from './audio.js';
import { mountBreathField, mountLivingSky, mountOrbLens, mountOscilloscope, mountSoundRibbon } from './visuals.js';

const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ----------------------------------------------------------- Shared State */

const SCENE_NAMES = {
  rain: 'Theta rain',
  waves: 'Lunar tide',
  hearth: 'Hearth & drift',
};

const state = {
  scene: 'waves',
  audio: 'paused',
  descent: null,
  reqId: 0,
  warmth: 0,
  scrollFrac: 0,
};

/* ----------------------------------------------------------- Scroll Choreography & Reveals */

const header = document.querySelector('.site-header');
function onScroll() {
  const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  state.scrollFrac = Math.max(0, Math.min(1, window.scrollY / maxScroll));
  header.classList.toggle('is-scrolled', window.scrollY > 24);
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

const revealObs = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        revealObs.unobserve(entry.target);
      }
    }
  },
  { threshold: 0.14 },
);
for (const el of document.querySelectorAll('.reveal')) {
  if (reducedQuery.matches) el.classList.add('is-visible');
  else revealObs.observe(el);
}

/* ----------------------------------------------------------- Sliding Liquid Glass Segmented Thumb */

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

const syncSceneThumb = bindSegmented(document.getElementById('scene-switcher'), '.seg-btn', 'aria-pressed');
const syncPillarThumb = bindSegmented(document.getElementById('pillar-switcher'), '.seg-btn', 'aria-selected');

/* ----------------------------------------------------------- Live Audio & Atmosphere */

const orbButton = document.getElementById('orb-button');
const orbIcon = document.getElementById('orb-icon');
const orbRipple = document.getElementById('orb-ripple');
const orbCaption = document.getElementById('orb-caption');
const audioStatus = document.getElementById('audio-status');
const heroSection = document.getElementById('hero');
const sceneBtns = [...document.querySelectorAll('#scene-switcher .seg-btn')];
const descentSlider = document.getElementById('descent-slider');
const descentReadout = document.getElementById('descent-readout');
const descentPlayBtn = document.getElementById('descent-play');

const getSkyState = () => ({ scene: state.scene, playing: state.audio === 'playing', scrollFrac: state.scrollFrac });
const refreshSky = mountLivingSky(document.getElementById('sky-canvas'), getSkyState, reducedQuery);
const refreshOrb = mountOrbLens(document.getElementById('orb-canvas'), getSkyState, reducedQuery);
const refreshRibbon = mountSoundRibbon(document.getElementById('ribbon-canvas'), getSkyState, reducedQuery);

function triggerOrbRipple() {
  if (reducedQuery.matches) return;
  orbRipple.classList.remove('is-pulsing');
  void orbRipple.offsetWidth;
  orbRipple.classList.add('is-pulsing');
}

function syncAudioUI() {
  const playing = state.audio === 'playing';
  const loading = state.audio === 'loading';
  const name = SCENE_NAMES[state.scene];

  heroSection.dataset.scene = state.scene;
  orbButton.setAttribute('aria-pressed', String(playing));
  orbButton.setAttribute('aria-label', playing ? `Pause ${name}` : `Play ${name}`);

  orbIcon.innerHTML = playing
    ? '<svg viewBox="0 0 24 24" width="26" height="26"><rect fill="currentColor" x="6.5" y="5" width="3.8" height="14" rx="1.6"/><rect fill="currentColor" x="13.7" y="5" width="3.8" height="14" rx="1.6"/></svg>'
    : '<svg class="icon-play" viewBox="0 0 24 24" width="30" height="30"><path fill="currentColor" d="M8.5 5.4c0-.8.86-1.28 1.54-.86l9.6 5.95a1 1 0 0 1 0 1.7l-9.6 5.95c-.68.42-1.54-.07-1.54-.86V5.4Z"/></svg>';

  orbCaption.textContent = playing ? `Playing · ${name}` : loading ? `Loading ${name}…` : `Tap to listen · ${name}`;
  descentPlayBtn.textContent = playing ? `Pause ${name}` : `Listen to ${name}`;

  for (const btn of sceneBtns) {
    btn.setAttribute('aria-pressed', String(btn.dataset.sound === state.scene));
  }
  syncSceneThumb();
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

async function startAudio() {
  const id = ++state.reqId;
  const isCurrent = () => id === state.reqId;
  state.audio = 'loading';
  audioStatus.textContent = '';
  syncAudioUI();
  try {
    await playTexture(state.scene, isCurrent, () => state.descent);
    if (!isCurrent()) return;
    state.audio = 'playing';
    audioStatus.textContent = `Playing ${SCENE_NAMES[state.scene]}`;
    syncAudioUI();
  } catch {
    if (!isCurrent()) return;
    pauseAudio();
    audioStatus.textContent = 'Audio preview unavailable.';
  }
}

function toggleAudio(useDescent = false) {
  triggerOrbRipple();
  if (state.audio !== 'paused') {
    if (state.audio === 'loading' || (state.descent !== null) === useDescent) {
      pauseAudio();
      return;
    }
  }
  state.descent = useDescent ? Number(descentSlider.value) / 60 : null;
  startAudio();
}

orbButton.addEventListener('click', () => toggleAudio(false));
descentPlayBtn.addEventListener('click', () => toggleAudio(true));

for (const btn of sceneBtns) {
  btn.addEventListener('click', () => {
    const next = btn.dataset.sound;
    if (next === state.scene) return;
    state.scene = next;
    triggerOrbRipple();
    if (state.audio === 'paused') syncAudioUI();
    else startAudio();
  });
}

descentSlider.addEventListener('input', () => {
  const mins = Number(descentSlider.value);
  const left = 60 - mins;
  descentReadout.textContent = left === 0 ? 'Bedtime' : `${left} min before bed`;
  if (state.audio === 'playing') {
    state.descent = mins / 60;
    setDescent(state.descent);
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.audio !== 'paused') pauseAudio();
});

syncAudioUI();

/* ----------------------------------------------------------- Science Curve & Segmented Tabs */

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

/* ----------------------------------------------------------- Oscilloscope (Pillar 2) */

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

/* ----------------------------------------------------------- Adaptive Night Light (Pillar 3) */

const warmthSlider = document.getElementById('warmth-slider');
const warmthReadout = document.getElementById('warmth-readout');
const warmthReset = document.getElementById('warmth-reset');
const spectrumMarker = document.getElementById('spectrum-marker');

function warmthStage(w) {
  if (w < 0.15) return 'Neutral';
  if (w < 0.48) return 'Soft warm';
  if (w < 0.8) return 'Candlelight';
  return 'Ember';
}

function applyWarmth(w) {
  state.warmth = Math.max(0, Math.min(1, w));
  const root = document.documentElement;
  const g = Math.round(255 - 58 * state.warmth);
  const b = Math.round(255 - 142 * state.warmth);
  root.style.setProperty('--night-tint', `rgb(255, ${g}, ${b})`);
  root.style.setProperty('--night-opacity', String(state.warmth * 0.72));
  warmthSlider.value = String(Math.round(state.warmth * 100));
  warmthReadout.textContent = warmthStage(state.warmth);
  spectrumMarker.style.left = `${66 + state.warmth * 26}%`;
}

warmthSlider.addEventListener('input', () => applyWarmth(Number(warmthSlider.value) / 100));
warmthReset.addEventListener('click', () => applyWarmth(0));
applyWarmth(0);

/* ----------------------------------------------------------- Playable Dim (Pillar 1) */

const dimBoard = document.getElementById('dim-board');
const dimStatus = document.getElementById('dim-status');
const dimResetBtn = document.getElementById('dim-reset');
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
    const solved = dimLights.every((v) => !v);
    playCue(state.scene, solved ? 'chime' : 'tap').catch(() => {});
  });
  dimBoard.append(btn);
  return btn;
});

function flipDim(idx) {
  const r = Math.floor(idx / 4);
  const c = idx % 4;
  for (const [nr, nc] of [[r, c], [r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
    if (nr >= 0 && nr < 4 && nc >= 0 && nc < 4) {
      dimLights[nr * 4 + nc] = !dimLights[nr * 4 + nc];
    }
  }
}

function renderDim() {
  let lit = 0;
  dimTiles.forEach((tile, i) => {
    tile.setAttribute('aria-pressed', String(dimLights[i]));
    if (dimLights[i]) lit++;
  });
  dimStatus.textContent = lit === 0 ? 'All dark.' : `${lit} ${lit === 1 ? 'light' : 'lights'} left · tap to flip`;
}

function resetDim() {
  dimLights = Array(16).fill(false);
  for (const p of [5, 10]) flipDim(p);
  renderDim();
}

dimResetBtn.addEventListener('click', resetDim);
resetDim();

/* ----------------------------------------------------------- Playable Kumiko (Screen 3) */

const KUMIKO_SHAPES = {
  corner: { ports: [0, 1, 1, 0], path: 'M 50 100 A 50 50 0 0 1 100 50' },
  tee: { ports: [0, 1, 1, 1], path: 'M 0 50 C 28 50 50 72 50 100 M 100 50 C 72 50 50 72 50 100 M 0 50 L 100 50' },
  weave: { ports: [1, 1, 1, 1], path: 'M 50 0 A 50 50 0 0 0 100 50 M 0 50 A 50 50 0 0 1 50 100' },
};

const KUMIKO_SPEC = [
  { type: 'corner', target: 0 },
  { type: 'tee', target: 0 },
  { type: 'corner', target: 1 },
  { type: 'tee', target: 3 },
  { type: 'weave', target: 0 },
  { type: 'tee', target: 1 },
  { type: 'corner', target: 3 },
  { type: 'tee', target: 2 },
  { type: 'corner', target: 2 },
];

const kumikoBoard = document.getElementById('kumiko-board');
const kumikoStatus = document.getElementById('kumiko-status');
const kumikoSeal = document.getElementById('kumiko-seal');
const kumikoResetBtn = document.getElementById('kumiko-reset');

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
    const wasSolved = kumikoSolved;
    renderKumiko();
    playCue(state.scene, !wasSolved && kumikoSolved ? 'chime' : 'tap').catch(() => {});
  });
  kumikoBoard.append(btn);
  return btn;
});

function renderKumiko() {
  const ports = KUMIKO_SPEC.map((s, i) => rotatedPorts(s.type, kumikoRots[i]));
  let allClosed = true;

  for (let i = 0; i < 9; i++) {
    const r = Math.floor(i / 3);
    const c = i % 3;
    const p = ports[i];
    let openEdges = 0;
    let matchedEdges = 0;

    if (p[0]) { if (r > 0 && ports[i - 3][2]) matchedEdges++; else openEdges++; }
    if (p[1]) { if (c < 2 && ports[i + 1][3]) matchedEdges++; else openEdges++; }
    if (p[2]) { if (r < 2 && ports[i + 3][0]) matchedEdges++; else openEdges++; }
    if (p[3]) { if (c > 0 && ports[i - 1][1]) matchedEdges++; else openEdges++; }

    if (openEdges > 0) allClosed = false;
    kumikoEls[i].querySelector('svg').style.transform = `rotate(${kumikoRots[i] * 90}deg)`;
    kumikoEls[i].classList.toggle('is-linked', openEdges === 0 && matchedEdges > 0);
  }

  kumikoSolved = allClosed;
  kumikoBoard.classList.toggle('is-solved', allClosed);
  kumikoSeal.classList.toggle('is-lit', allClosed);
  kumikoStatus.textContent = allClosed ? 'Knot closed.' : 'Tap open tiles to close the knot';
}

function scrambleKumiko(deterministic = false) {
  const presetOffsets = [1, 0, 1, 0, 0, 0, 0, 0, 2];
  kumikoRots = KUMIKO_SPEC.map((spec, i) => spec.target + (deterministic ? presetOffsets[i] : Math.floor(Math.random() * 4)));
  if (kumikoRots.every((rot, i) => (rot - KUMIKO_SPEC[i].target) % 4 === 0)) {
    kumikoRots[0] += 1;
    kumikoRots[2] += 1;
    kumikoRots[8] += 2;
  }
  renderKumiko();
}

kumikoResetBtn.addEventListener('click', () => scrambleKumiko(false));
scrambleKumiko(true);

/* ----------------------------------------------------------- Compact 14-Game Chip Field */

const GAMES = [
  { id: 'kumiko', name: 'Kumiko', classic: 'Endless loops', free: true, line: 'Turn hairline threads to close quiet knots in an endless weave.' },
  { id: 'pond', name: 'Pond', classic: 'Koi pond', free: true, line: 'Loop matching lotus buds so the koi paints the hidden picture.' },
  { id: 'nine', name: 'Nine', classic: 'Sudoku', free: true, line: 'Fill every row, column, and box from one to nine at your pace.' },
  { id: 'settle', name: 'Settle', classic: 'Falling blocks', free: true, line: 'Stack falling blocks to clear rows with no timer or rush.' },
  { id: 'hue', name: 'Hue', classic: 'Colour gradient', free: false, line: 'Swap tiles until every row and column blends smoothly.' },
  { id: 'weave', name: 'Weave', classic: 'Nonogram', free: false, line: 'Use the number clues to uncover a hidden picture.' },
  { id: 'ember', name: 'Ember', classic: '2048', free: false, line: 'Slide matching numbers together at a calm pace.' },
  { id: 'thread', name: 'Thread', classic: 'Connect paths', free: false, line: 'Connect matching shapes without crossing lines.' },
  { id: 'dim', name: 'Dim', classic: 'Lights out', free: false, line: 'Flip tiles and their neighbours until the whole board is dark.' },
  { id: 'drift', name: 'Drift', classic: 'Sliding tiles', free: false, line: 'Slide the numbered tiles back into order.' },
  { id: 'lanterns', name: 'Lanterns', classic: 'Memory pairs', free: false, line: 'Flip two tiles at a time to find every matching pair.' },
  { id: 'cascade', name: 'Cascade', classic: 'Tile match', free: false, line: 'Tap groups of matching stones and watch them fall away.' },
  { id: 'chime', name: 'Chime', classic: 'Brick breaker', free: false, line: 'Bounce the ball off your paddle to clear each wall of blocks.' },
  { id: 'rally', name: 'Rally', classic: 'Table rally', free: false, line: 'Bounce the ball back and forth as the pace slows for bed.' },
];

const gameChipsEl = document.getElementById('game-chips');
const gameNameEl = document.getElementById('game-name');
const gameClassicEl = document.getElementById('game-classic');
const gameTierEl = document.getElementById('game-tier');
const gameLineEl = document.getElementById('game-line');

for (const g of GAMES) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'game-chip' + (g.id === 'kumiko' ? ' is-active' : '');
  btn.setAttribute('role', 'listitem');
  btn.innerHTML = `<span>${g.name}</span>${g.free ? '<span class="free-pip" title="Free forever"></span>' : ''}`;
  const select = () => {
    for (const el of gameChipsEl.children) el.classList.remove('is-active');
    btn.classList.add('is-active');
    gameNameEl.textContent = g.name;
    gameClassicEl.textContent = g.classic;
    gameTierEl.textContent = g.free ? 'Free forever' : 'Full Unlock';
    gameLineEl.textContent = g.line;
  };
  btn.addEventListener('click', select);
  btn.addEventListener('mouseenter', select);
  gameChipsEl.append(btn);
}

/* ----------------------------------------------------------- Dynamic Island Breath (with weighted friction) */

const chamber = document.getElementById('breath-chamber');
const islandBtn = document.getElementById('island-btn');
const breathReadout = document.getElementById('breath-readout');
const breathCaption = document.getElementById('breath-caption');
const breathCount = document.getElementById('breath-count');
const breathTilesWrap = document.getElementById('breath-tiles');
const breathTiles = [...document.querySelectorAll('.breath-tile')];

const breathState = {
  scene: 'waves',
  stage: 'idle',
  charge: 0,
  beat: 0,
  waveStart: 0,
  waveStrength: 0,
};

let dragSession = null;
let holdTimer = null;
let autoPullRaf = 0;
let resetTimer = null;

function applyTileLift(radius, fade, ox, oy) {
  if (radius < 0 || fade <= 0.005 || reducedQuery.matches) {
    for (const tile of breathTiles) tile.style.transform = '';
    return;
  }
  const cRect = chamber.getBoundingClientRect();
  for (const tile of breathTiles) {
    const r = tile.getBoundingClientRect();
    const tx = r.left - cRect.left + r.width / 2;
    const ty = r.top - cRect.top + r.height / 2;
    const dist = Math.hypot(tx - ox, ty - oy);
    const k = (dist - radius) / 56;
    const lift = fade * Math.exp(-k * k);
    tile.style.transform = lift > 0.01 ? `translateY(${(-10 * lift).toFixed(2)}px) scale(${(1 + 0.05 * lift).toFixed(3)})` : '';
  }
}

const refreshBreath = mountBreathField(
  document.getElementById('breath-canvas'),
  () => ({ ...breathState, scene: state.scene }),
  applyTileLift,
  reducedQuery,
);

function setBreathStage(stage, caption, countText = '') {
  breathState.stage = stage;
  chamber.classList.toggle('is-pulling', stage === 'in' || stage === 'hold');
  chamber.classList.toggle('is-ready', stage === 'ready');
  chamber.classList.toggle('is-out', stage === 'out');
  breathCaption.textContent = caption;
  breathCount.textContent = countText;
}

function beginHold() {
  if (breathState.stage === 'hold' || breathState.stage === 'ready') return;
  const started = performance.now();
  setBreathStage('hold', 'Hold', '4');
  breathState.beat = 1;

  clearInterval(holdTimer);
  let lastSec = 4;
  holdTimer = setInterval(() => {
    const elapsed = performance.now() - started;
    const frac = Math.min(1, elapsed / 4000);
    breathState.charge = 0.72 + 0.28 * frac;
    const rem = Math.ceil((4000 - elapsed) / 1000);
    if (rem > 0) {
      if (rem !== lastSec) {
        lastSec = rem;
        breathState.beat = 1;
      } else {
        breathState.beat *= 0.78;
      }
      breathCount.textContent = String(rem);
    } else {
      clearInterval(holdTimer);
      breathState.charge = 1;
      breathState.beat = 0.45;
      setBreathStage('ready', 'Let go', '');
    }
  }, 60);
}

// Physical rubber-band friction curve
function rubberBand(d) {
  const c = 0.55;
  const max = 96;
  return (max * d * c) / (max + d * c);
}

function setPullDistance(rawDist) {
  const clamped = Math.max(0, rawDist);
  const resisted = rubberBand(clamped);
  if (!reducedQuery.matches) {
    const ratio = Math.min(1, clamped / 88);
    islandBtn.style.transform = `translateY(${(resisted * 0.14).toFixed(1)}px) scale(${(1 + ratio * 0.055).toFixed(3)})`;
    breathReadout.style.transform = `translateY(${(resisted * 0.56).toFixed(1)}px)`;
    breathTilesWrap.style.transform = `translateY(${(resisted * 0.44).toFixed(1)}px)`;
  }
  if (breathState.stage === 'in') {
    breathState.charge = 0.72 * Math.min(1, clamped / 84);
  }
  if (breathState.stage === 'in' && clamped >= 80) {
    beginHold();
  } else if (breathState.stage === 'hold' && clamped < 44) {
    clearInterval(holdTimer);
    setBreathStage('in', 'Breathe in', '');
  }
}

function startBreath(meta, autoPull = false) {
  if (dragSession) return;
  clearTimeout(resetTimer);
  clearInterval(holdTimer);
  cancelAnimationFrame(autoPullRaf);
  dragSession = { ...meta, moved: false };
  setBreathStage('in', 'Breathe in', '');
  breathState.charge = 0.08;
  refreshBreath();

  if (autoPull) {
    const t0 = performance.now();
    const step = (now) => {
      if (!dragSession || dragSession.moved) return;
      const p = Math.min(1, (now - t0) / 680);
      setPullDistance(p * 88);
      if (p < 1) autoPullRaf = requestAnimationFrame(step);
    };
    autoPullRaf = requestAnimationFrame(step);
  }
}

function endBreath(allowExhale) {
  if (!dragSession) return;
  const stage = breathState.stage;
  dragSession = null;
  clearInterval(holdTimer);
  cancelAnimationFrame(autoPullRaf);
  islandBtn.style.transform = '';
  breathReadout.style.transform = '';
  breathTilesWrap.style.transform = '';

  const canExhale = allowExhale && (stage === 'hold' || stage === 'ready');
  breathState.charge = 0;
  breathState.beat = 0;

  if (!canExhale) {
    setBreathStage('idle', 'Pull down to breathe', '');
    return;
  }

  breathState.waveStrength = stage === 'ready' ? 1 : 0.65;
  breathState.waveStart = performance.now();
  setBreathStage('out', 'Breathe out', '');
  playCue(state.scene, 'exhale').catch(() => {});

  resetTimer = setTimeout(() => {
    breathState.waveStart = 0;
    if (!dragSession) setBreathStage('idle', 'Pull down to breathe', '');
  }, reducedQuery.matches ? 700 : 2400);
}

chamber.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  chamber.setPointerCapture(e.pointerId);
  const onIsland = e.target.closest('#island-btn') !== null;
  startBreath({ pointerId: e.pointerId, startY: e.clientY }, onIsland);
});

chamber.addEventListener('pointermove', (e) => {
  if (!dragSession || dragSession.pointerId !== e.pointerId) return;
  const dy = e.clientY - dragSession.startY;
  if (dy > 6) dragSession.moved = true;
  if (dragSession.moved) setPullDistance(dy);
});

chamber.addEventListener('pointerup', (e) => {
  if (dragSession?.pointerId === e.pointerId) endBreath(true);
});

chamber.addEventListener('pointercancel', (e) => {
  if (dragSession?.pointerId === e.pointerId) endBreath(false);
});

islandBtn.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    endBreath(false);
    return;
  }
  if (e.key !== ' ' && e.key !== 'Enter') return;
  e.preventDefault();
  if (!dragSession) startBreath({ key: e.key }, true);
});

islandBtn.addEventListener('keyup', (e) => {
  if (dragSession?.key === e.key) {
    e.preventDefault();
    endBreath(true);
  }
});

islandBtn.addEventListener('blur', () => endBreath(false));
