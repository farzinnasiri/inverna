// inverna.app: the home page.
//
// It opens on 1:37 AM (gate.js) unless this visit has seen it. Behind the whole
// page is the app's own night sky (scene.js, built from the app's code), in the
// scene of the sound that's chosen. The sound orb in the hero plays real
// recordings of the app's sounds (audio.js); its glass bends that sky. Once the
// first screen is gone, the notch drops in at the top. The page ends on a town
// at night whose windows go dark one by one as you reach the bottom.
import * as sound from './audio.js?v=65';
import { runGate } from './gate.js?v=65';
import { mountOrb, mountRibbon, shapeFor } from './light.js?v=65';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;

/* ------------------------------------------------------------ Sounds and their light */

// From src/core/sound/catalog.ts and src/core/backdrop/scenes.ts: each sound's
// name, icon, how much it moves, and its scene's light (detail) and bounce (caustic).
const SOUNDS = {
  'theta-rain': { name: 'Theta rain', icon: 'cloud-rain', motion: 0.7, light: '#D6EBFF', bounce: '#A8D0FA' },
  nocturne: { name: 'Nocturne', icon: 'piano', motion: 0.35, light: '#F8ECD8', bounce: '#E9D0AA' },
  hearth: { name: 'Hearth & drift', icon: 'flame', motion: 0.6, light: '#FFE5B8', bounce: '#F4C07C' },
  'low-tide': { name: 'Lunar tide', icon: 'waves', motion: 0.8, light: '#D0F7F5', bounce: '#94E4E2' },
  'still-horizon': { name: 'Still horizon', icon: 'wind', motion: 0.6, light: '#E6F1FC', bounce: '#C4D6EB' },
  'deep-drift': { name: 'Deep delta', icon: 'moon', motion: 0.4, light: '#EFE8FF', bounce: '#C7B6FA' },
};
const BRASS = '#C2A15F';
const lightState = () => {
  const id = sound.currentSound();
  const s = SOUNDS[id];
  return { playing: sound.isPlaying(), light: s.light, bounce: s.bounce, tint: s.light, accent: BRASS, shape: shapeFor(id), motion: s.motion, breathHz: 0.1 };
};

/* ------------------------------------------------------------ The night sky */

let sky = null; // the scene, once CanvasKit has loaded
let gateP = root.classList.contains('gated') ? 0 : 1;
let endP = 0; // how far into the end of the night the page is
let warm = 0; // the night light, 0..1, from the page's clock

function setSkyLevels() {
  if (!sky) return;
  // Nothing of the sky shows at the start of the gate, so it isn't drawn until you hold.
  sky.setActive(gateP > 0.01);
  sky.setGround(gateP * (1 - 0.5 * endP) * (1 - 0.22 * warm));
  sky.setField(gateP * (1 - 0.45 * endP) * (1 - 0.15 * warm));
}

const webgl = (() => {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
})();
// A worker draws the sky once first, where nobody sees it: compiling its shaders
// would freeze the page otherwise (scene-warm.js). Where a worker can't, or
// takes too long, the sky just starts.
function warmSky() {
  return new Promise((resolve) => {
    let worker;
    const finish = () => {
      worker?.terminate();
      resolve();
    };
    try {
      if (!window.OffscreenCanvas) return finish();
      worker = new Worker('/js/scene-warm.js?v=65', { type: 'module' });
      worker.onmessage = worker.onerror = finish;
      worker.postMessage({ wasm: '/js/canvaskit.wasm', scene: sound.currentSound(), width: 480, height: 800 });
      setTimeout(finish, 6000);
    } catch {
      finish();
    }
  });
}
if (webgl) {
  Promise.all([import('./scene.js?v=65'), warmSky()])
    .then(([{ mountScene }]) => mountScene($('#sky'), { wasm: '/js/canvaskit.wasm', scene: sound.currentSound(), reduced: reduced.matches }))
    .then((scene) => {
      if (!scene) return;
      sky = scene;
      setSkyLevels();
      sky.setPlaying(sound.isPlaying());
      sky.onFrame(drawLight);
      sky.setGlass(glassPanes);
      root.classList.add('sky-ready');
    })
    .catch(() => {});
}

/* ------------------------------------------------------------ The gate, then the page */

function enter() {
  root.classList.add('entered');
}

if (root.classList.contains('gated')) {
  sound.prefetch('theta-rain');
  runGate({
    sound,
    reduced,
    onSound: syncSound,
    onProgress(p) {
      gateP = p;
      setSkyLevels();
    },
    onDone({ clock, hold }) {
      handOver(clock, hold);
      // The sky comes the rest of the way up as the words lift away.
      const from = gateP;
      const t0 = performance.now();
      const rise = (now) => {
        const t = clamp01((now - t0) / 900);
        gateP = from + (1 - from) * (1 - Math.pow(1 - t, 3));
        setSkyLevels();
        if (t < 1) requestAnimationFrame(rise);
      };
      requestAnimationFrame(rise);
      syncSound();
      // The page comes in once the words are mostly gone.
      setTimeout(enter, 520);
      setTimeout(() => $('#hero-title').focus({ preventScroll: true }), 1400);
    },
  });
} else {
  enter();
}

/* ------------------------------------------------------------ The hand-over */

// Putting the phone down turns it into Inverna: the hold button flies up and
// becomes the sound orb, and the gate's big 10:30 PM shrinks into the hero's
// time. Each pair crosses over in flight, so nothing on screen just vanishes.
function handOver(clock, hold) {
  if (reduced.matches || !clock || !hold) return;
  const when = $('.hero .when');
  const wrap = $('.orb-wrap');
  const orbEl = $('#orb');
  clock.classList.add('is-flying');
  hold.classList.add('is-flying');
  when.classList.add('flown');
  wrap.classList.add('flown');

  const timing = { duration: 1150, easing: 'cubic-bezier(0.6, 0, 0.2, 1)', fill: 'both' };
  const centre = (r) => [r.left + r.width / 2, r.top + r.height / 2];
  // `from` flies onto `to`, fading out on the way; `to` flies in from where `from` was.
  function cross(from, fromBox, to, toBox) {
    const [ax, ay] = centre(fromBox);
    const [bx, by] = centre(toBox);
    const s = toBox.width / fromBox.width;
    const dx = bx - ax;
    const dy = by - ay;
    const out = from.animate([
      { transform: 'none', opacity: 1 },
      { opacity: 1, offset: 0.3 },
      { opacity: 0, offset: 0.78 },
      { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0 },
    ], timing);
    const inn = to.animate([
      { transform: `translate(${-dx}px, ${-dy}px) scale(${1 / s})`, opacity: 0 },
      { opacity: 0, offset: 0.3 },
      { opacity: 1, offset: 0.78 },
      { transform: 'none', opacity: 1 },
    ], timing);
    // Let go of the end state, so the page's own transforms (a press) work again.
    inn.onfinish = () => inn.cancel();
    out.onfinish = () => (from.style.visibility = 'hidden');
  }
  // The time: from the clock's digits to the hero's, each turning about its own digits.
  const digits = $('.gc-time', clock);
  const small = $('span', when);
  const a = digits.getBoundingClientRect();
  const b = small.getBoundingClientRect();
  const ca = clock.getBoundingClientRect();
  const cb = when.getBoundingClientRect();
  clock.style.transformOrigin = `${a.left + a.width / 2 - ca.left}px ${a.top + a.height / 2 - ca.top}px`;
  when.style.transformOrigin = `${b.left + b.width / 2 - cb.left}px ${b.top + b.height / 2 - cb.top}px`;
  cross(clock, a, when, b);
  cross(hold, hold.getBoundingClientRect(), orbEl, orbEl.getBoundingClientRect());
}

/* ------------------------------------------------------------ The orb, the chips, the notch */

const orbBtn = $('#orb');
const orbName = $('.orb-name');
const orbGlyph = $('.orb-glyph use');
const chips = $$('[data-sound]');
const notchSound = $('.notch-sound');
const notchName = $('.notch-name');

const orb = mountOrb($('canvas', orbBtn), lightState, reduced);
const ribbon = mountRibbon($('.notch-ribbon'), lightState, reduced, { pad: 8, blur: 1.6 });

function syncSound() {
  const id = sound.currentSound();
  const on = sound.isPlaying();
  const s = SOUNDS[id];
  for (const c of chips) c.setAttribute('aria-pressed', String(c.dataset.sound === id && on));
  orbBtn.setAttribute('aria-pressed', String(on));
  orbBtn.setAttribute('aria-label', `${on ? 'Pause' : 'Play'} ${s.name}`);
  orbGlyph.setAttribute('href', `#i-${s.icon}`);
  if (orbName.textContent !== s.name) orbName.textContent = s.name;
  notchName.textContent = s.name;
  notchSound.setAttribute('aria-label', `Pause ${s.name}`);
  root.classList.toggle('is-playing', on);
  sky?.setScene(id);
  sky?.setPlaying(on);
}
sound.onChange(syncSound);

function focusSky(el) {
  const r = el.getBoundingClientRect();
  sky?.setFocus(r.top + r.height / 2);
}

orbBtn.addEventListener('click', () => {
  sound.unlock();
  focusSky(orbBtn);
  if (sound.isPlaying()) sound.pause();
  else sound.play();
  syncSound();
});
for (const chip of chips) {
  chip.addEventListener('click', () => {
    sound.unlock();
    focusSky(chip);
    const id = chip.dataset.sound;
    if (id === sound.currentSound() && sound.isPlaying()) sound.pause();
    else {
      sound.setSound(id);
      if (!sound.isPlaying()) sound.play();
    }
    syncSound();
  });
}
notchSound.addEventListener('click', () => {
  sound.pause();
  syncSound();
});
syncSound();

/* The notch drops in once the first screen's button has gone by. */
new IntersectionObserver(([e]) => {
  root.classList.toggle('notched', !e.isIntersecting && e.boundingClientRect.top < 0);
}).observe($('#hero-cta'));

/* ------------------------------------------------------------ Drawing the light */

// The orb bends a patch of the sky it gets from the sky itself, so it draws
// right after the sky does. Until the sky is there (or where it can't be), it keeps its own time.
let orbOnScreen = true;
new IntersectionObserver(([e]) => (orbOnScreen = e.isIntersecting)).observe(orbBtn);

function drawLight() {
  // Under the gate nothing of the page shows, so nothing of it draws.
  if (root.classList.contains('gated')) return;
  if (orbOnScreen) orb.draw(true);
  if (root.classList.contains('notched') && sound.isPlaying()) ribbon.draw();
}
let lastOwn = 0;
function ownClock(now) {
  if (sky) return;
  requestAnimationFrame(ownClock);
  if (now - lastOwn < 33 || root.classList.contains('gated')) return;
  lastOwn = now;
  if (orbOnScreen) orb.draw(false);
  if (root.classList.contains('notched') && sound.isPlaying()) ribbon.draw();
}
requestAnimationFrame(ownClock);

/* ------------------------------------------------------------ Scroll: the fans, the end of the night */

const games = $('#games');
const night = $('#night');
function onScroll() {
  const g = games.getBoundingClientRect();
  games.style.setProperty('--spread', smooth(innerHeight * 0.95, innerHeight * 0.2, g.top).toFixed(3));
  // Toward the end the sky goes dim, like the app's wind down, and the town takes over.
  endP = smooth(innerHeight * 0.9, innerHeight * 0.1, night.getBoundingClientRect().top);
  setSkyLevels();
}
/* ------------------------------------------------------------ The clock */

// The page is one night. Each part of it is stamped with its time (data-at), and
// the notch keeps the time in between as you scroll: 10:30 PM at the top, 11:30
// at the end. As it gets later the night light comes up, as it does in the app.
const notchTime = $('.notch-time');
const stamps = $$('[data-at]').map((el) => {
  const [h, m] = el.dataset.at.split(':').map(Number);
  return { el, at: h * 60 + m };
});
const FIRST = stamps[0].at;
const LAST = stamps[stamps.length - 1].at;
let shown = '';
function onClock() {
  const probe = scrollY + innerHeight * 0.3;
  const end = document.documentElement.scrollHeight - innerHeight * 0.7;
  // Where on the page each time is: the top is the first, the very end the last.
  const points = stamps.map(({ el, at }, i) => ({
    y: i === 0 ? innerHeight * 0.3 : i === stamps.length - 1 ? end : el.getBoundingClientRect().top + scrollY,
    at,
  }));
  let t = FIRST;
  if (probe >= points[points.length - 1].y) t = LAST;
  else for (let i = 1; i < points.length; i++) {
    const p = points[i - 1];
    const q = points[i];
    if (probe < q.y) {
      t = p.at + (q.at - p.at) * clamp01((probe - p.y) / Math.max(1, q.y - p.y));
      break;
    }
  }
  const m = Math.floor(t);
  const text = `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m >= 720 && m < 1440 ? 'PM' : 'AM'}`;
  if (text !== shown) notchTime.textContent = shown = text;
  warm = smooth(FIRST, LAST, t);
  root.style.setProperty('--warm', warm.toFixed(3));
  setSkyLevels();
}

let ticking = false;
addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    onScroll();
    onClock();
  });
}, { passive: true });
addEventListener('resize', () => {
  onScroll();
  onClock();
});
onScroll();
onClock();

/* ------------------------------------------------------------ The fans: tap a phone to bring it forward */

for (const fan of $$('.fan, .trio')) {
  const phones = $$('.phone', fan);
  const place = (c) => phones.forEach((ph, i) => {
    ph.style.setProperty('--k', i - c);
    ph.style.setProperty('--a', Math.abs(i - c));
    ph.toggleAttribute('data-front', i === c);
  });
  place(Math.floor((phones.length - 1) / 2));
  phones.forEach((ph, i) => ph.addEventListener('click', () => place(i)));
}

/* ------------------------------------------------------------ Things rise in as they come up */

const rise = $$('.head, .fan, .trio, .pair, .sounds-copy > *, .price > *');
for (const el of rise) el.classList.add('rise');
const riser = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) {
    e.target.classList.add('in');
    riser.unobserve(e.target);
  }
}, { rootMargin: '0px 0px -12% 0px' });
rise.forEach((el) => riser.observe(el));

/* ------------------------------------------------------------ The glass */

// Each piece of glass holds a small canvas, and the sky shades it after every
// frame (scene.ts, GLASS_SKSL): it needs to know where the glass is, its corner,
// and whether it's selected. The notch isn't here: page content scrolls under
// it, which the sky can't see, so it keeps the browser's own frosted glass.
const glass = $$('main .glass, #orb').map((el) => {
  const pane = document.createElement('canvas');
  pane.className = 'pane';
  pane.setAttribute('aria-hidden', 'true');
  el.prepend(pane);
  return { el, ctx: pane.getContext('2d'), r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 };
});
function glassPanes() {
  if (root.classList.contains('gated')) return [];
  const out = [];
  for (const { el, ctx, r } of glass) {
    const box = el.getBoundingClientRect();
    if (!box.width || box.bottom < 0 || box.top > innerHeight) continue;
    const lens = el.id === 'orb';
    const warm = !lens && el.getAttribute('aria-pressed') === 'true' ? 0.22 : 0;
    // The element's own size, so a press that scales it doesn't resize its canvas.
    const w = el.offsetWidth, h = el.offsetHeight;
    out.push({ x: box.left, y: box.top, w, h, r: lens ? w / 2 : Math.min(r, h / 2), lens, warm, ctx });
  }
  return out;
}

/* Keyboard focus shows a ring; a tap or a click doesn't leave one. */
addEventListener('keydown', (e) => {
  if (e.key === 'Tab') root.classList.add('kbd');
});
addEventListener('pointerdown', () => root.classList.remove('kbd'));

/* ------------------------------------------------------------ The town goes to sleep */

// The footer is a town at night, painted in layers (img/night). As the page
// runs out the nearer layers rise into place, and the windows go dark a few at a time.
// When the last one is out, it says goodnight. Scrolling back up wakes it.
const town = $('.town');
const lights = $$('.town-lights', town);
function onTownScroll() {
  const r = night.getBoundingClientRect();
  // 0 as the footer's top comes up from the bottom of the window, 1 at the end of the page.
  const p = clamp01((innerHeight - r.top) / r.height);
  town.style.setProperty('--p', p.toFixed(3));
  lights.forEach((el, i) => el.classList.toggle('is-off', p > 0.45 + (i / lights.length) * 0.5));
  const asleep = p > 0.96;
  night.classList.toggle('is-asleep', asleep);
  // 11:30: the sound fades down, and comes back up if you scroll back into the night.
  sound.setLevel(asleep ? 0.3 : 1);
}
let townTicking = false;
addEventListener('scroll', () => {
  if (townTicking) return;
  townTicking = true;
  requestAnimationFrame(() => {
    townTicking = false;
    onTownScroll();
  });
}, { passive: true });
addEventListener('resize', onTownScroll);
onTownScroll();
