import { playCue, playTexture, setDescent, stopTexture } from './audio.js';
import { mountBreathField, mountHeroScene, mountOrbLens, mountOscilloscope, mountSoundRibbon } from './visuals.js';

const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

/* ----------------------------------------------------------- Shared State */

const SCENE_META = {
  rain: { name: 'Theta rain', layers: { rain: 56, waves: 0, fire: 0, wind: 0, brown: 0, pink: 16, white: 0 } },
  waves: { name: 'Lunar tide', layers: { rain: 0, waves: 68, fire: 0, wind: 15, brown: 0, pink: 0, white: 0 } },
  hearth: { name: 'Hearth & drift', layers: { rain: 0, waves: 0, fire: 76, wind: 0, brown: 8, pink: 0, white: 0 } },
};

const state = {
  scene: 'waves',
  audio: 'paused', // 'paused' | 'loading' | 'playing'
  descent: null,
  reqId: 0,
  warmth: 0,
};

/* ----------------------------------------------------------- Sticky Header */

const header = document.querySelector('.site-header');
function syncHeader() {
  header.classList.toggle('is-scrolled', window.scrollY > 18);
}
window.addEventListener('scroll', syncHeader, { passive: true });
syncHeader();

/* ----------------------------------------------------------- OKLab Night Light (from src/design/tokens.ts) */

const BASE_TOKENS = {
  ink: [226, 230, 236],
  ink2: [162, 170, 182],
  ink3: [117, 125, 139],
  ink4: [74, 81, 94],
  accent: [194, 161, 95],
  accentSoft: [224, 199, 146],
};

const WARM_TOKENS = {
  ink: [230, 206, 168],
  ink2: [176, 153, 120],
  ink3: [134, 116, 91],
  ink4: [89, 77, 61],
  accent: [201, 149, 70],
  accentSoft: [232, 188, 124],
};

function mixColor(a, b, t) {
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)}, ${Math.round(a[1] + (b[1] - a[1]) * t)}, ${Math.round(a[2] + (b[2] - a[2]) * t)})`;
}

function warmthLabel(w) {
  if (w < 0.15) return 'Neutral';
  if (w < 0.45) return 'Soft warm';
  if (w < 0.78) return 'Candlelight';
  return 'Ember';
}

const nightToggle = document.getElementById('night-toggle');
const warmthSlider = document.getElementById('warmth-slider');
const warmthReadout = document.getElementById('warmth-readout');
const warmthReset = document.getElementById('warmth-reset');
const spectrumMarker = document.getElementById('spectrum-marker');

function applyWarmth(w) {
  state.warmth = Math.max(0, Math.min(1, w));
  const root = document.documentElement;
  root.style.setProperty('--c-ink', mixColor(BASE_TOKENS.ink, WARM_TOKENS.ink, state.warmth));
  root.style.setProperty('--c-ink-2', mixColor(BASE_TOKENS.ink2, WARM_TOKENS.ink2, state.warmth));
  root.style.setProperty('--c-ink-3', mixColor(BASE_TOKENS.ink3, WARM_TOKENS.ink3, state.warmth));
  root.style.setProperty('--c-ink-4', mixColor(BASE_TOKENS.ink4, WARM_TOKENS.ink4, state.warmth));
  root.style.setProperty('--c-accent', mixColor(BASE_TOKENS.accent, WARM_TOKENS.accent, state.warmth));
  root.style.setProperty('--c-accent-soft', mixColor(BASE_TOKENS.accentSoft, WARM_TOKENS.accentSoft, state.warmth));

  // Multiply amber veil leaves #000000 OLED black pure #000000
  const r = 255;
  const g = Math.round(255 - 42 * state.warmth);
  const b = Math.round(255 - 108 * state.warmth);
  root.style.setProperty('--night-tint', `rgb(${r}, ${g}, ${b})`);
  root.style.setProperty('--night-opacity', String(state.warmth * 0.55));

  warmthSlider.value = String(Math.round(state.warmth * 100));
  warmthReadout.textContent = warmthLabel(state.warmth);
  nightToggle.setAttribute('aria-pressed', String(state.warmth > 0.15));
  if (spectrumMarker) {
    spectrumMarker.style.left = `${66 + state.warmth * 26}%`;
  }
}

nightToggle.addEventListener('click', () => {
  applyWarmth(state.warmth > 0.15 ? 0 : 0.72);
});
warmthSlider.addEventListener('input', () => {
  applyWarmth(Number(warmthSlider.value) / 100);
});
warmthReset.addEventListener('click', () => applyWarmth(0));
applyWarmth(0);

/* ----------------------------------------------------------- Audio & Visuals Sync */

const orbButton = document.getElementById('orb-button');
const orbIcon = document.getElementById('orb-icon');
const orbCaption = document.getElementById('orb-caption');
const audioStatus = document.getElementById('audio-status');
const heroSection = document.getElementById('hero');
const scenePills = [...document.querySelectorAll('.scene-pill')];
const descentSlider = document.getElementById('descent-slider');
const descentReadout = document.getElementById('descent-readout');
const descentPlayBtn = document.getElementById('descent-play');
const playablePresets = [...document.querySelectorAll('.preset-item.is-playable')];

const getVisualState = () => ({ scene: state.scene, playing: state.audio === 'playing' });
const refreshScene = mountHeroScene(document.getElementById('scene-canvas'), getVisualState, reducedQuery);
const refreshOrb = mountOrbLens(document.getElementById('orb-canvas'), getVisualState, reducedQuery);
const refreshRibbon = mountSoundRibbon(document.getElementById('ribbon-canvas'), getVisualState, reducedQuery);

function updateLayerBars(sceneKey) {
  const layers = SCENE_META[sceneKey]?.layers;
  if (!layers) return;
  for (const [id, val] of Object.entries(layers)) {
    const row = document.querySelector(`.layer-row[data-layer="${id}"] .layer-fill`);
    if (row) row.style.setProperty('--w', `${Math.max(4, val)}%`);
  }
}

function syncAudioUI() {
  const playing = state.audio === 'playing';
  const loading = state.audio === 'loading';
  const meta = SCENE_META[state.scene];

  heroSection.dataset.scene = state.scene;
  orbButton.setAttribute('aria-pressed', String(playing));
  orbButton.setAttribute('aria-label', playing ? `Pause ${meta.name}` : `Play ${meta.name}`);

  orbIcon.innerHTML = playing
    ? '<svg viewBox="0 0 24 24" width="26" height="26"><rect fill="currentColor" x="6.5" y="5" width="3.8" height="14" rx="1.6"/><rect fill="currentColor" x="13.7" y="5" width="3.8" height="14" rx="1.6"/></svg>'
    : '<svg class="icon-play" viewBox="0 0 24 24" width="28" height="28"><path fill="currentColor" d="M8.5 5.4c0-.8.86-1.28 1.54-.86l9.6 5.95a1 1 0 0 1 0 1.7l-9.6 5.95c-.68.42-1.54-.07-1.54-.86V5.4Z"/></svg>';

  orbCaption.textContent = playing
    ? `Playing · ${meta.name}`
    : loading
      ? `Loading ${meta.name}…`
      : `Tap to listen · ${meta.name}`;

  descentPlayBtn.textContent = playing ? `Pause ${meta.name}` : `Play ${meta.name}`;

  for (const pill of scenePills) {
    pill.setAttribute('aria-pressed', String(pill.dataset.sound === state.scene));
  }

  for (const btn of playablePresets) {
    const active = playing && btn.dataset.preview === state.scene;
    btn.classList.toggle('is-playing', active);
    const badge = btn.querySelector('.preset-badge');
    if (badge) badge.textContent = active ? 'Playing' : 'Listen';
  }

  updateLayerBars(state.scene);
  refreshScene();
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
    audioStatus.textContent = `Playing ${SCENE_META[state.scene].name}`;
    syncAudioUI();
  } catch {
    if (!isCurrent()) return;
    pauseAudio();
    audioStatus.textContent = 'Audio preview unavailable.';
  }
}

function toggleAudio(useDescent = false) {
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

for (const pill of scenePills) {
  pill.addEventListener('click', () => {
    const next = pill.dataset.sound;
    if (next === state.scene) return;
    state.scene = next;
    if (state.audio === 'paused') syncAudioUI();
    else startAudio();
  });
}

for (const btn of playablePresets) {
  btn.addEventListener('click', () => {
    const next = btn.dataset.preview;
    if (state.audio === 'playing' && state.scene === next) {
      pauseAudio();
      return;
    }
    state.scene = next;
    state.descent = null;
    startAudio();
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

/* ----------------------------------------------------------- Science Curve & Pillar Tabs */

const descentCard = document.getElementById('descent-card');
const curveObs = new IntersectionObserver(
  ([entry]) => {
    if (entry.isIntersecting) {
      descentCard.classList.add('is-drawn');
      curveObs.disconnect();
    }
  },
  { threshold: 0.35 },
);
curveObs.observe(descentCard);

const pillarTabs = [...document.querySelectorAll('.pillar-tab')];
const pillarPanels = {
  attention: document.getElementById('panel-attention'),
  sound: document.getElementById('panel-sound'),
  light: document.getElementById('panel-light'),
};

for (const tab of pillarTabs) {
  tab.addEventListener('click', () => {
    const key = tab.dataset.pillar;
    for (const t of pillarTabs) {
      const sel = t === tab;
      t.setAttribute('aria-selected', String(sel));
      pillarPanels[t.dataset.pillar].hidden = !sel;
    }
    if (key === 'sound') refreshScope();
    if (window.matchMedia('(max-width: 920px)').matches) {
      pillarPanels[key].scrollIntoView({ block: 'nearest', behavior: reducedQuery.matches ? 'instant' : 'smooth' });
    }
  });
}

/* ----------------------------------------------------------- Oscilloscope (Pillar 2) */

const BANDS = {
  beta: {
    title: 'β Beta',
    hz: '13–30 Hz',
    desc: 'Active thinking and late-night racing thoughts. Where most busy minds start at bedtime.',
    cycles: 8.5,
    ghost: 12.5,
    amplitude: 16,
    seconds: 1.4,
  },
  alpha: {
    title: 'α Alpha',
    hz: '8–12 Hz',
    desc: 'Relaxed wakefulness, eyes resting, inner chatter loosening. Inverna begins near the Alpha-Theta border.',
    cycles: 4.8,
    ghost: 7,
    amplitude: 18,
    seconds: 2.6,
  },
  theta: {
    title: 'θ Theta',
    hz: '4–8 Hz',
    desc: 'Twilight drift, imagery loosening, pre-sleep calm. High frequencies gently melt away.',
    cycles: 2.8,
    ghost: 4,
    amplitude: 19,
    seconds: 4.2,
  },
  delta: {
    title: 'δ Delta',
    hz: '0.5–4 Hz',
    desc: 'The slowest rhythm, for lying in the dark once you are ready to sleep and letting sound fade on its own.',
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
const bandDesc = document.getElementById('band-desc');

const refreshScope = mountOscilloscope(
  document.getElementById('scope-canvas'),
  () => BANDS[activeBand],
  reducedQuery,
);

function selectBand(key) {
  activeBand = key;
  const info = BANDS[key];
  bandTitle.textContent = info.title;
  bandHz.textContent = info.hz;
  bandDesc.textContent = info.desc;
  for (const btn of bandBtns) {
    btn.setAttribute('aria-pressed', String(btn.dataset.band === key));
  }
  refreshScope();
}

for (const btn of bandBtns) {
  btn.addEventListener('click', () => selectBand(btn.dataset.band));
}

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
  dimStatus.textContent = lit === 0 ? 'All dark. Tap Reset for another board.' : `${lit} ${lit === 1 ? 'light' : 'lights'} left. Each tap plays in your sound's key.`;
}

function resetDim() {
  dimLights = Array(16).fill(false);
  for (const p of [5, 10]) flipDim(p);
  renderDim();
}

dimResetBtn.addEventListener('click', resetDim);
resetDim();

/* ----------------------------------------------------------- Playable Kumiko (Games Section) */

// 3x3 closed Japanese hairline knot. Ports: [N, E, S, W] in base orientation (rot = 0)
const KUMIKO_SHAPES = {
  corner: { ports: [0, 1, 1, 0], path: 'M 50 100 A 50 50 0 0 1 100 50' },
  tee: { ports: [0, 1, 1, 1], path: 'M 0 50 C 28 50 50 72 50 100 M 100 50 C 72 50 50 72 50 100 M 0 50 L 100 50' },
  weave: { ports: [1, 1, 1, 1], path: 'M 50 0 A 50 50 0 0 0 100 50 M 0 50 A 50 50 0 0 1 50 100' },
};

// Target solved orientations for a symmetric 3x3 Kumiko crest
const KUMIKO_SPEC = [
  { type: 'corner', target: 0 }, // (0,0) E,S
  { type: 'tee', target: 0 },    // (0,1) E,S,W
  { type: 'corner', target: 1 }, // (0,2) S,W
  { type: 'tee', target: 3 },    // (1,0) N,E,S
  { type: 'weave', target: 0 },  // (1,1) double-arc
  { type: 'tee', target: 1 },    // (1,2) N,S,W
  { type: 'corner', target: 3 }, // (2,0) N,E
  { type: 'tee', target: 2 },    // (2,1) N,E,W
  { type: 'corner', target: 2 }, // (2,2) N,W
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
  // Rotating clockwise 90 deg shifts N->E->S->W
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

    // North
    if (p[0]) {
      if (r > 0 && ports[i - 3][2]) matchedEdges++;
      else openEdges++;
    }
    // East
    if (p[1]) {
      if (c < 2 && ports[i + 1][3]) matchedEdges++;
      else openEdges++;
    }
    // South
    if (p[2]) {
      if (r < 2 && ports[i + 3][0]) matchedEdges++;
      else openEdges++;
    }
    // West
    if (p[3]) {
      if (c > 0 && ports[i - 1][1]) matchedEdges++;
      else openEdges++;
    }

    if (openEdges > 0) allClosed = false;
    const svg = kumikoEls[i].querySelector('svg');
    svg.style.transform = `rotate(${kumikoRots[i] * 90}deg)`;
    kumikoEls[i].classList.toggle('is-linked', openEdges === 0 && matchedEdges > 0);
  }

  kumikoSolved = allClosed;
  kumikoBoard.classList.toggle('is-solved', allClosed);
  kumikoSeal.classList.toggle('is-lit', allClosed);
  kumikoStatus.textContent = allClosed ? 'Knot closed. Tap Shuffle for a new weave.' : 'Tap open hairline tiles to close the knot';
}

function scrambleKumiko(deterministic = false) {
  // Deterministic start leaves bottom-left tiles already linked in warm brass so the visual rule is immediately clear
  const presetOffsets = [1, 0, 1, 0, 0, 0, 0, 0, 2];
  kumikoRots = KUMIKO_SPEC.map((spec, i) => {
    const offset = deterministic ? presetOffsets[i] : Math.floor(Math.random() * 4);
    return spec.target + offset;
  });
  // Guarantee at least 3 tiles need turning
  if (kumikoRots.every((rot, i) => (rot - KUMIKO_SPEC[i].target) % 4 === 0)) {
    kumikoRots[0] += 1;
    kumikoRots[2] += 1;
    kumikoRots[8] += 2;
  }
  renderKumiko();
}

kumikoResetBtn.addEventListener('click', () => scrambleKumiko(false));
scrambleKumiko(true);

/* ----------------------------------------------------------- 14-Game Catalog */

const GAMES = [
  { id: 'kumiko', name: 'Kumiko', classic: 'Endless loops', mood: 'calm', free: true, line: 'Turn hairline threads to close quiet knots in an endless weave.' },
  { id: 'pond', name: 'Pond', classic: 'Koi pond', mood: 'calm', free: true, line: 'Loop matching lotus buds so the koi paints the hidden picture.' },
  { id: 'nine', name: 'Nine', classic: 'Sudoku', mood: 'focus', free: true, line: 'Fill every row, column, and box from one to nine at your pace.' },
  { id: 'settle', name: 'Settle', classic: 'Falling blocks', mood: 'light', free: true, line: 'Stack falling blocks to clear rows with no timer or rush.' },
  { id: 'hue', name: 'Hue', classic: 'Colour gradient', mood: 'calm', free: false, line: 'Swap tiles until every row and column blends smoothly.' },
  { id: 'weave', name: 'Weave', classic: 'Nonogram', mood: 'focus', free: false, line: 'Use the number clues to uncover a hidden picture.' },
  { id: 'ember', name: 'Ember', classic: '2048', mood: 'focus', free: false, line: 'Slide matching numbers together at a calm pace.' },
  { id: 'thread', name: 'Thread', classic: 'Connect paths', mood: 'focus', free: false, line: 'Connect matching shapes without crossing lines.' },
  { id: 'dim', name: 'Dim', classic: 'Lights out', mood: 'calm', free: false, line: 'Flip tiles and their neighbours until the whole board is dark.' },
  { id: 'drift', name: 'Drift', classic: 'Sliding tiles', mood: 'calm', free: false, line: 'Slide the numbered tiles back into order.' },
  { id: 'lanterns', name: 'Lanterns', classic: 'Memory pairs', mood: 'calm', free: false, line: 'Flip two tiles at a time to find every matching pair.' },
  { id: 'cascade', name: 'Cascade', classic: 'Tile match', mood: 'light', free: false, line: 'Tap groups of matching stones and watch them fall away.' },
  { id: 'chime', name: 'Chime', classic: 'Brick breaker', mood: 'light', free: false, line: 'Bounce the ball off your paddle to clear each wall of blocks.' },
  { id: 'rally', name: 'Rally', classic: 'Table rally', mood: 'light', free: false, line: 'Bounce the ball back and forth as the pace slows for bed.' },
];

const gameListEl = document.getElementById('game-list');
const gameDetailName = document.getElementById('game-detail-name');
const gameDetailLine = document.getElementById('game-detail-line');
const filterPills = [...document.querySelectorAll('.filter-pill')];
let activeMood = 'all';
let activeGameId = 'kumiko';

function renderGames() {
  const filtered = activeMood === 'all' ? GAMES : GAMES.filter((g) => g.mood === activeMood);
  gameListEl.innerHTML = '';
  for (const g of filtered) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'game-row' + (g.id === activeGameId ? ' is-active' : '');
    btn.setAttribute('role', 'listitem');
    btn.innerHTML = `
      <span class="game-row-main">
        <strong>${g.name}</strong>
        <span>${g.classic}</span>
      </span>
      ${g.free ? '<span class="free-tag">Free</span>' : ''}
    `;
    const select = () => {
      activeGameId = g.id;
      gameDetailName.textContent = g.name;
      gameDetailLine.textContent = g.line;
      for (const el of gameListEl.children) el.classList.remove('is-active');
      btn.classList.add('is-active');
    };
    btn.addEventListener('click', select);
    btn.addEventListener('mouseenter', select);
    gameListEl.append(btn);
  }
}

for (const pill of filterPills) {
  pill.addEventListener('click', () => {
    activeMood = pill.dataset.mood;
    for (const p of filterPills) p.setAttribute('aria-pressed', String(p === pill));
    renderGames();
  });
}
renderGames();

/* ----------------------------------------------------------- Dynamic Island Breath */

const chamber = document.getElementById('breath-chamber');
const islandBtn = document.getElementById('island-btn');
const breathCaption = document.getElementById('breath-caption');
const breathCount = document.getElementById('breath-count');
const breathTiles = [...document.querySelectorAll('.breath-tile')];

const breathState = {
  scene: 'waves',
  stage: 'idle', // 'idle' | 'in' | 'hold' | 'ready' | 'out'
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
    tile.style.transform = lift > 0.01 ? `translateY(${(-9 * lift).toFixed(2)}px) scale(${(1 + 0.045 * lift).toFixed(3)})` : '';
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

const breathReadout = document.getElementById('breath-readout');
const breathTilesWrap = document.getElementById('breath-tiles');

function setPullDistance(dist) {
  const clamped = Math.max(0, Math.min(110, dist));
  const pullY = clamped > 72 ? 72 + (clamped - 72) * 0.22 : clamped;
  if (!reducedQuery.matches) {
    // Dynamic Island stays anchored at top with subtle rubber-band stretch; content pulls down below it
    const islandStretch = Math.min(10, pullY * 0.14);
    islandBtn.style.transform = `translateY(${islandStretch.toFixed(1)}px) scale(${(1 + Math.min(1, clamped / 72) * 0.05).toFixed(3)})`;
    breathReadout.style.transform = `translateY(${(pullY * 0.42).toFixed(1)}px)`;
    breathTilesWrap.style.transform = `translateY(${(pullY * 0.36).toFixed(1)}px)`;
  }
  if (breathState.stage === 'in') {
    breathState.charge = 0.72 * Math.min(1, clamped / 72);
  }
  if (breathState.stage === 'in' && clamped >= 68) {
    beginHold();
  } else if (breathState.stage === 'hold' && clamped < 38) {
    clearInterval(holdTimer);
    setBreathStage('in', 'Breathe in', '');
  }
}

function startBreath(meta, autoPull = false) {
  if (dragSession) return;
  clearTimeout(resetTimer);
  clearInterval(holdTimer);
  cancelAnimationFrame(autoPullRaf);
  dragSession = { ...meta, dist: 0, moved: false };
  setBreathStage('in', 'Breathe in', '');
  breathState.charge = 0.08;
  refreshBreath();

  if (autoPull) {
    const t0 = performance.now();
    const step = (now) => {
      if (!dragSession || dragSession.moved) return;
      const p = Math.min(1, (now - t0) / 680);
      setPullDistance(p * 74);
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

  breathState.waveStrength = stage === 'ready' ? 1 : 0.6;
  breathState.waveStart = performance.now();
  setBreathStage('out', 'Breathe out', '');
  playCue(state.scene, 'exhale').catch(() => {});

  resetTimer = setTimeout(() => {
    breathState.waveStart = 0;
    if (!dragSession) setBreathStage('idle', 'Pull down to breathe', '');
  }, reducedQuery.matches ? 700 : 2500);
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
