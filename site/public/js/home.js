// inverna.app home page. The page is one hour: 10:30 PM at the top, bedtime at
// the bottom, and everything reads the scroll position to know what time it is.
// It opens on 1:37 AM (gate.js) unless this visit has been through it already.
// Only the lamp behind the page and the orb draw on their own; both pause when
// they can't be seen.
import { mountGlossyOrb, mountLampField } from './visuals.js';
import * as sound from './audio.js';
import { runGate } from './gate.js';

const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 900px)');
const finePointer = matchMedia('(pointer: fine)');
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const HOUR_START = 22 * 60 + 30; // 10:30 PM

/* ------------------------------------------------------------ The lamp */

const TINTS = {
  rain: [0.55, 0.68, 1.0],
  hearth: [1.0, 0.42, 0.14],
  tide: [0.35, 0.8, 0.85],
  mist: [0.62, 0.85, 0.6],
  delta: [0.55, 0.45, 1.0],
  cove: [0.3, 0.55, 0.9],
  star: [0.7, 0.6, 1.0],
  dusk: [1.0, 0.55, 0.6],
};

const lamp = {
  light: [0.72, 0.56],
  target: [0.72, 0.56],
  pointerAt: 0,
  night: 0,
  dark: 0,
  tint: [...TINTS.rain],
  tintTo: TINTS.rain,
  tintAmt: 0,
  tintAmtTo: 0,
};

function lampState() {
  const k = 0.06;
  // With a mouse, the lamp follows it; otherwise it rests behind what the section is showing.
  const resting = performance.now() - lamp.pointerAt > 4000;
  const tx = resting ? (narrow.matches ? 0.5 : 0.7) : lamp.target[0];
  const ty = resting ? (narrow.matches ? 0.5 : 0.56) : lamp.target[1];
  lamp.light[0] += (tx - lamp.light[0]) * k;
  lamp.light[1] += (ty - lamp.light[1]) * k;
  for (let i = 0; i < 3; i++) lamp.tint[i] += (lamp.tintTo[i] - lamp.tint[i]) * 0.04;
  lamp.tintAmt += (lamp.tintAmtTo - lamp.tintAmt) * 0.05;
  const peek = root.classList.contains('peek');
  return { light: lamp.light, night: peek ? 0 : lamp.night, dark: peek ? 0 : lamp.dark, tint: lamp.tint, tintAmt: lamp.tintAmt };
}

const field = mountLampField($('#field'), lampState, reduced);
if (finePointer.matches) {
  addEventListener('pointermove', (e) => {
    lamp.target = [e.clientX / innerWidth, 1 - e.clientY / innerHeight];
    lamp.pointerAt = performance.now();
  }, { passive: true });
}

/* ------------------------------------------------------------ 1:37 AM, then 10:30 PM */

function enter() {
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('entered')));
}

if (root.classList.contains('gated')) {
  field?.setRunning(false);
  runGate({
    sound,
    reduced,
    onSound: () => syncSoundUI(),
    onDone() {
      field?.setRunning(true);
      syncSoundUI();
      setTimeout(enter, reduced.matches ? 0 : 450);
      setTimeout(() => $('#top h1').focus({ preventScroll: true }), 1200);
    },
  });
} else enter();
$('#top h1').tabIndex = -1;

/* ------------------------------------------------------------ The hour: corner chip, dial, dock */

const chip = $('.hour-chip');
const chipTime = $('.hc-time b', chip);
const chipAmpm = $('.hc-time', chip);
const chipLeft = $('.hc-left', chip);
const dial = $('.dial');
const dialDot = $('.dial-dot', dial);
const dock = $('.dock');

// The dial's ticks, one a minute, with the quarter hours named.
{
  const NS = 'http://www.w3.org/2000/svg';
  const g = $('.dial-ticks', dial);
  for (let m = 0; m < 60; m++) {
    const a = (m / 60) * Math.PI * 2 - Math.PI / 2;
    const major = m % 5 === 0;
    const r1 = major ? 166 : 171;
    const r2 = 178;
    const line = document.createElementNS(NS, 'line');
    line.setAttribute('x1', (200 + Math.cos(a) * r1).toFixed(2));
    line.setAttribute('y1', (200 + Math.sin(a) * r1).toFixed(2));
    line.setAttribute('x2', (200 + Math.cos(a) * r2).toFixed(2));
    line.setAttribute('y2', (200 + Math.sin(a) * r2).toFixed(2));
    if (major) line.setAttribute('class', 'major');
    g.append(line);
    if (m % 15 === 0) {
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', (200 + Math.cos(a) * 204).toFixed(2));
      t.setAttribute('y', (200 + Math.sin(a) * 204).toFixed(2));
      t.textContent = ['10:30', '10:45', '11:00', '11:15'][m / 15];
      g.append(t);
    }
  }
}

function clockText(min) {
  const m = Math.round(min) % 1440;
  const h24 = Math.floor(m / 60);
  return { time: `${h24 % 12 === 0 ? 12 : h24 % 12}:${String(m % 60).padStart(2, '0')}`, ampm: h24 >= 12 ? 'PM' : 'AM' };
}

let lastMinute = -1;
function showHour(p) {
  const minute = Math.min(60, Math.round(p * 60));
  dial.style.setProperty('--e', p.toFixed(4));
  dialDot.setAttribute('transform', `rotate(${(p * 360).toFixed(2)} 200 200)`);
  dock.style.setProperty('--hour-done', p.toFixed(4));
  chip.style.setProperty('--left', (1 - p).toFixed(4));
  if (minute === lastMinute) return;
  lastMinute = minute;
  const { time, ampm } = clockText(HOUR_START + minute);
  chipTime.textContent = time;
  chipAmpm.lastChild.textContent = ` ${ampm}`;
  const left = 60 - minute;
  chipLeft.textContent = left <= 0 ? 'Bedtime' : `${left} min until bed`;
}

// The dock's highlight slides to the section you're in.
const tabs = $$('.tab', dock);
const pill = $('.dock-pill', dock);
let activeTab = null;
function setTab(tab) {
  if (tab === activeTab) return;
  activeTab = tab;
  for (const t of tabs) t.classList.toggle('is-on', t === tab);
  dock.classList.toggle('has-active', !!tab);
  if (tab) {
    dock.style.setProperty('--pill-x', `${tab.offsetLeft}px`);
    dock.style.setProperty('--pill-w', `${tab.offsetWidth}px`);
  }
}
const tabSections = tabs.map((t) => [t, $(t.getAttribute('href'))]);

/* ------------------------------------------------------------ Games: the 14 around the phone */

const games = $('#games');
const stage = $('.games-stage', games);
const phoneMain = $('.phone-main', games);
const tiles = $$('.game', games);
const shots = new Map($$('[data-game-screen] img', games).map((img) => [img.dataset.shot, img]));
const poster = $('.poster', games);
const pickName = $('.pick-name', games);
const pickKind = $('.pick-kind', games);
const pickFree = $('.pick-free', games);

let orbitTurn = 0;
function layoutOrbit() {
  const items = tiles.map((t) => t.parentElement);
  if (narrow.matches) {
    for (const li of items) li.style.removeProperty('--x'), li.style.removeProperty('--y');
    return;
  }
  // Two arcs, one each side of the phone, bowing outward like brackets, evenly
  // spaced top to bottom so no name sits on the next tile.
  const sw = stage.clientWidth;
  const pw = phoneMain.offsetWidth;
  const ph = phoneMain.offsetHeight;
  const half = Math.min(stage.clientHeight / 2 - 34, Math.max(ph * 0.5, 3 * 88));
  const inner = pw / 2 + 64;
  const bow = Math.max(0, Math.min(sw / 2 - inner - 44, 56 + orbitTurn * 2));
  const per = Math.ceil(items.length / 2);
  items.forEach((li, i) => {
    const right = i >= per;
    const k = right ? i - per : i;
    const n = right ? items.length - per : per;
    const t = n > 1 ? k / (n - 1) : 0.5; // 0 top .. 1 bottom
    const y = (t * 2 - 1) * half;
    const x = inner + bow * (1 - Math.pow(t * 2 - 1, 2));
    li.style.setProperty('--x', `${((right ? 1 : -1) * x).toFixed(1)}px`);
    li.style.setProperty('--y', `${y.toFixed(1)}px`);
  });
}

function showGame(tile) {
  for (const t of tiles) {
    const on = t === tile;
    t.classList.toggle('is-on', on);
    t.setAttribute('aria-pressed', String(on));
  }
  const id = tile.dataset.game;
  pickName.textContent = $('.game-name', tile).textContent;
  pickKind.textContent = $('.game-kind', tile).textContent;
  pickFree.hidden = !$('.free', tile);
  const shot = shots.get(id);
  if (!shot) {
    $('.poster-glyph', poster).replaceChildren($('svg', tile).cloneNode(true));
    $('.poster-name', poster).textContent = pickName.textContent;
    $('.poster-kind', poster).textContent = pickKind.textContent;
  }
  for (const img of shots.values()) img.classList.toggle('is-on', img === shot);
  poster.classList.toggle('is-on', !shot);
}
for (const tile of tiles) {
  tile.addEventListener('click', () => {
    showGame(tile);
    if (sound.isPlaying()) sound.playCue('tap');
  });
}

// The free tier shows the free games' own glyphs.
$('.mini-games').append(...tiles.filter((t) => $('.free', t)).map((t) => $('svg', t).cloneNode(true)));

/* ------------------------------------------------------------ Sounds */

const soundToggles = $$('[data-sound-toggle]');
const orbButton = $('.orb');
const orbTitle = $('.orb-title');
const orbSub = $('.orb-sub');
const chips = $$('.chip');
const layers = new Map($$('.mixer li').map((li) => [li.dataset.layer, li]));
const sounds = $('#sounds');

// The mixer shows what the chosen sound is made of, from the levels it plays at.
function showMix(id) {
  const { mix, pad } = sound.SOUNDS[id];
  const v = { rain: mix.rain, waves: mix.waves, fire: mix.fire, wind: mix.wind, noise: (mix.pink || 0) + (mix.brown || 0), chords: pad };
  for (const [key, li] of layers) {
    const level = Math.min(1, (v[key] || 0) / 0.8);
    li.style.setProperty('--v', level.toFixed(3));
    li.classList.toggle('is-live', level > 0.05);
  }
}
showMix('theta-rain');

function syncSoundUI() {
  const on = sound.isPlaying();
  for (const b of soundToggles) b.setAttribute('aria-pressed', String(on));
  for (const l of $$('.btn-label')) l.textContent = on ? 'Turn off the sound' : 'Turn on the rain';
  orbButton.setAttribute('aria-label', `${on ? 'Pause' : 'Play'} ${orbTitle.textContent}`);
  if (on) startBars();
}

async function toggleSound() {
  if (sound.isPlaying()) sound.pause();
  else await sound.play();
  syncSoundUI();
}
for (const b of soundToggles) b.addEventListener('click', toggleSound);

for (const c of chips) {
  c.addEventListener('click', () => {
    for (const other of chips) {
      const on = other === c;
      other.classList.toggle('is-on', on);
      other.setAttribute('aria-pressed', String(on));
    }
    orbTitle.textContent = c.textContent;
    orbSub.textContent = c.dataset.sub;
    lamp.tintTo = TINTS[c.dataset.tint] || TINTS.rain;
    sound.setSound(c.dataset.sound);
    showMix(c.dataset.sound);
    if (!sound.isPlaying()) sound.play().then(syncSoundUI);
    syncSoundUI();
  });
}

// The bars on every sound button follow the sound itself.
const barSets = $$('.live-bars').map((el) => [...el.children]);
const levels = new Float32Array(5);
let barsRaf = 0;
function startBars() {
  if (barsRaf) return;
  const step = () => {
    sound.levels(levels);
    const on = sound.isPlaying();
    for (const bars of barSets) bars.forEach((b, i) => b.style.setProperty('--l', (on ? levels[[2, 0, 1, 3, 4][i]] : 0.1).toFixed(3)));
    barsRaf = on ? requestAnimationFrame(step) : 0;
  };
  barsRaf = requestAnimationFrame(step);
}
for (const bars of barSets) bars.forEach((b, i) => b.style.setProperty('--l', [0.15, 0.35, 0.6, 0.3, 0.12][i]));

// The orb glows a little brighter while the sound plays; it draws only on screen.
let orbGlow = 0;
const orb = mountGlossyOrb($('#orb'), () => (orbGlow += ((sound.isPlaying() ? 0.42 : 0) - orbGlow) * 0.03), reduced);
if (orb?.setRunning) new IntersectionObserver(([e]) => orb.setRunning(e.isIntersecting)).observe($('#orb'));

/* ------------------------------------------------------------ Bedtime: the wind down, run by scroll */

const bedtime = $('#bedtime');
const steps = $$('.steps li', bedtime);
const bedScreen = $('.night-screen', bedtime);
const bedShots = new Map($$('.night-screen img', bedtime).map((img) => [img.dataset.bed, img]));

function progressThrough(el) {
  const r = el.getBoundingClientRect();
  return clamp01(-r.top / Math.max(1, r.height - innerHeight));
}

function stepBedtime() {
  const p = progressThrough(bedtime);
  const idx = p < 0.2 ? 0 : p < 0.45 ? 1 : p < 0.68 ? 2 : 3;
  steps.forEach((li, i) => {
    li.classList.toggle('is-on', i === idx);
    li.classList.toggle('is-done', i < idx);
  });
  const shot = idx === 3 ? 'dark' : idx === 2 ? 'game' : 'play';
  for (const [key, img] of bedShots) img.classList.toggle('is-on', key === shot);
  bedScreen.style.setProperty('--warm', (smooth(0.2, 0.62, p) * 0.95).toFixed(3));
  bedScreen.style.setProperty('--dim', (idx === 3 ? 0 : smooth(0.22, 0.66, p) * 0.58).toFixed(3));
  // When the phone goes dark, so does the lamp behind the page.
  lamp.dark = smooth(0.66, 0.96, p) * 0.78;
}

/* ------------------------------------------------------------ Scroll */

const warm = $('.nl-warm');
const dim = $('.nl-dim');

let ticking = false;
function onScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const max = root.scrollHeight - innerHeight;
    const p = clamp01(scrollY / Math.max(1, max));
    showHour(p);

    // The page's night light: barely there at first, most of the way by the wind down.
    const w = smooth(0.25, 1, p);
    warm.style.opacity = (w * 0.2).toFixed(3);
    dim.style.opacity = (smooth(0.55, 1, p) * 0.1).toFixed(3);
    root.style.setProperty('--warmth', w.toFixed(3));
    lamp.night = smooth(0.08, 1, p);
    sound.setFade(smooth(0.9, 1, p) * 0.5);

    // Which section you're in.
    const mid = innerHeight * 0.5;
    let on = null;
    for (const [tab, sec] of tabSections) {
      const r = sec.getBoundingClientRect();
      if (r.top <= mid && r.bottom > mid) on = tab;
    }
    setTab(on);

    // The chosen sound tints the lamp while its section is on screen.
    const sr = sounds.getBoundingClientRect();
    lamp.tintAmtTo = 0.5 * clamp01(1 - Math.abs(sr.top + sr.height / 2 - mid) / innerHeight);

    // The games turn a little as they pass.
    const gr = games.getBoundingClientRect();
    if (gr.bottom > 0 && gr.top < innerHeight && !narrow.matches && !reduced.matches) {
      orbitTurn = ((gr.top + gr.height / 2 - mid) / innerHeight) * 14;
      layoutOrbit();
    }

    stepBedtime();
  });
}
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', () => {
  layoutOrbit();
  if (activeTab) {
    const t = activeTab;
    activeTab = null;
    setTab(t);
  }
  onScroll();
});
layoutOrbit();
onScroll();

/* ------------------------------------------------------------ The reveal: hold to see where the page started */

const peekBtn = $('.peek-btn');
const peek = (on) => root.classList.toggle('peek', on);
peekBtn.addEventListener('pointerdown', (e) => {
  peekBtn.setPointerCapture?.(e.pointerId);
  peek(true);
});
for (const ev of ['pointerup', 'pointercancel', 'blur']) peekBtn.addEventListener(ev, () => peek(false));
peekBtn.addEventListener('keydown', (e) => {
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    peek(true);
  }
});
peekBtn.addEventListener('keyup', () => peek(false));
peekBtn.addEventListener('contextmenu', (e) => e.preventDefault());
