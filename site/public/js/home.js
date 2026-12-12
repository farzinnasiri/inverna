// One night, from the endless feed to the last lit window.
import { drawStars } from './stars.js?v=67';
import * as sound from './audio.js?v=67';
import { runGate } from './gate.js?v=67';
import { mountOrb, mountRibbon, shapeFor } from './light.js?v=67';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;

const light = {
  light: '#F8ECD8', bounce: '#E9D0AA', tint: '#F8ECD8', accent: '#D6B676',
  shape: shapeFor('nocturne'), motion: .35, breathHz: .1,
};
const lightState = () => ({ ...light, playing: sound.isPlaying() });
drawStars($('.stardust'));

// The gate and page share a sky. Wait for the hold before starting Skia
// so it never competes with the moving feed on large Retina displays.
let sky = null;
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
      worker = new Worker('/js/scene-warm.js?v=67', { type: 'module' });
      worker.onmessage = worker.onerror = finish;
      worker.postMessage({ wasm: '/js/canvaskit.wasm', scene: 'nocturne', width: 480, height: 800 });
      setTimeout(finish, 6000);
    } catch {
      finish();
    }
  });
}
let loadingSky = false;
function startSky() {
  if (!webgl || reduced.matches || loadingSky || sky) return;
  loadingSky = true;
  Promise.all([import('./scene.js?v=67'), warmSky()])
    .then(([{ mountScene }]) => mountScene($('#sky'), {
      wasm: '/js/canvaskit.wasm', scene: 'nocturne', stars: $('.stardust'),
    }))
    .then((scene) => {
      if (!scene) return;
      if (reduced.matches) return scene.stop();
      sky = scene;
      sky.setPlaying(sound.isPlaying());
      sky.onFrame(drawLight);
      sky.setGlass(glassPanes);
      root.classList.add('sky-ready');
    })
    .catch(() => {})
    .finally(() => { loadingSky = false; });
}

const orbBtn = $('#orb');
const notchSound = $('.notch-sound');
// Move the same canvas so neither the rings nor their phase restart on release.
const lens = $('canvas', orbBtn);
let gated = root.classList.contains('gated');
if (gated) $('#hold').prepend(lens);
const orb = mountOrb(lens, lightState, reduced);
const ribbon = mountRibbon($('.notch-ribbon'), lightState, reduced, { pad: 8, blur: 1.6 });
if (gated) {
  sound.prefetch();
  runGate({
    sound, reduced,
    onDone({ skipped, from }) {
      gated = false;
      orbBtn.insertBefore(lens, $('.orb-play'));
      $('#hero-title').focus({ preventScroll: true });
      // Carry the live rings from the press point to the hero. All positions
      // come from the two actual buttons, including after a phone rotation.
      if (!skipped && !reduced.matches) {
        const to = orbBtn.getBoundingClientRect();
        const dy = from.top + from.height / 2 - to.top - to.height / 2;
        orbBtn.animate([
          { transform: `translateY(${dy}px) scale(${from.width / to.width})` },
          { transform: 'none' },
        ], { duration: 840, easing: 'cubic-bezier(.36, 0, .18, 1)' });
      }
      startSky();
    },
  });
} else startSky();

function syncSound() {
  const on = sound.isPlaying();
  orbBtn.setAttribute('aria-pressed', String(on));
  orbBtn.setAttribute('aria-label', on ? 'Pause Nocturne' : 'Play Nocturne');
  root.classList.toggle('is-playing', on);
  sky?.setPlaying(on);
}
sound.onChange(syncSound);
orbBtn.addEventListener('click', () => sound.isPlaying() ? sound.pause() : sound.play());
notchSound.addEventListener('click', sound.pause);
syncSound();

/* The notch drops in once the first screen's button has gone by. */
new IntersectionObserver(([e]) => {
  const shown = !e.isIntersecting && e.boundingClientRect.top < 0;
  $('.notch').inert = !shown;
  root.classList.toggle('notched', shown);
}).observe($('#hero-cta'));

/* ------------------------------------------------------------ Drawing the light */

// The orb bends a patch of the sky it gets from the sky itself, so it draws
// right after the sky does. Until the sky is there (or where it can't be), it keeps its own time.
let orbOnScreen = true;
new IntersectionObserver(([e]) => (orbOnScreen = e.isIntersecting)).observe(orbBtn);

function drawLight() {
  if (gated) return orb.draw(false);
  if (orbOnScreen) orb.draw(!!sky && !reduced.matches);
  if (root.classList.contains('notched') && sound.isPlaying()) ribbon.draw();
}
let lastOwn = 0;
function ownClock(now) {
  if (sky && !reduced.matches) return;
  requestAnimationFrame(ownClock);
  if (now - lastOwn < 33) return;
  lastOwn = now;
  drawLight();
}
requestAnimationFrame(ownClock);

/* ------------------------------------------------------------ The glass */

// Each piece of glass holds a small canvas, and the sky shades it after every
// frame (scene.ts, GLASS_SKSL): it needs to know where the glass is, its corner,
// and whether it’s a lens. The notch isn't here: page content scrolls under
// it, which the sky can't see, so it keeps the browser's own frosted glass.
const glass = $$('main .glass, #orb').map((el) => {
  const pane = document.createElement('canvas');
  pane.className = 'pane';
  pane.setAttribute('aria-hidden', 'true');
  el.prepend(pane);
  return { el, ctx: pane.getContext('2d'), group: el.closest('.collection') };
});

// One light across the whole viewport. Moving a pointer changes the angle
// of its reflection, never the position of the tiles or the sky.
let aimX = .65, aimY = .25, lightX = aimX, lightY = aimY;
const notch = $('.notch');
const main = $('main');
function aim(x, y) {
  aimX = x;
  aimY = y;
  const glint = (x * 130 - 65).toFixed(1) + 'deg';
  if (gated) {
    $('#gate').style.setProperty('--glint', glint);
    $('.toasts').style.setProperty('--glint', glint);
  } else {
    notch.style.setProperty('--glint', glint);
    if (!sky) main.style.setProperty('--glint', glint);
  }
}
addEventListener('pointermove', (e) => {
  if (!reduced.matches && e.pointerType !== 'touch') aim(e.clientX / innerWidth, e.clientY / innerHeight);
}, { passive: true });
root.addEventListener('pointerleave', () => { if (!reduced.matches) aim(.65, .25); });

let showingGames = false, showingSounds = false;
function glassPanes() {
  if (gated) return [];
  lightX += (aimX - lightX) * .24;
  lightY += (aimY - lightY) * .24;
  const tilt = .32 * Math.sin(scrollY / innerHeight * 3);
  const moving = stage.classList.contains('moving');
  const out = [];
  for (const { el, ctx, group } of glass) {
    if (moving && group && !(group === games ? showingGames : showingSounds)) continue;
    const box = el.getBoundingClientRect();
    if (!box.width || box.bottom < 0 || box.top > innerHeight || box.right < 0 || box.left > innerWidth) continue;
    const lens = el === orbBtn;
    // Keep each backing canvas at rest while the collection unfolds.
    const w = el.offsetWidth, h = el.offsetHeight;
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    const r = lens ? w / 2 : Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius), h / 2);
    out.push({
      x: cx - w / 2, y: cy - h / 2, w, h, r, lens, ctx, scale: box.width / w,
      lightX: (lightX - cx / innerWidth) * 2.4 + tilt,
      lightY: -.82 + (lightY - cy / innerHeight) * .75,
    });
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
const night = $('#night');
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
  root.style.setProperty('--sky', (1 - smooth(.02, .72, p)).toFixed(3));
  sound.setLevel(asleep ? 0.3 : 1);
}

/* The phone stays put. Each pose has a stretch of scroll to rest in,
   and every pose is a function of position, so reversing works mid-turn. */
const tour = $('.tour');
const stage = $('.showcase');
const games = $('.games');
const sounds = $('.sounds');
const bedtime = $('.bedtime');
const slides = $$('.handset .phone-screen img');
const handset = $('.handset');
const fan = $('.fan');
const water = $('.water g');
// Seven lines with a broken reflection, as in BedtimePictures.Water.
for (let i = 0; i < 7; i++) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  let line = '';
  for (let x = -60; x <= 1060; x += 4) {
    const y = 12 + i * 16 + (1 + i * .45) * (Math.sin(x * .042 + i * 1.7) + .5 * Math.sin(x * .093 + i));
    line += (line ? 'L' : 'M') + x + ' ' + y.toFixed(1);
  }
  path.setAttribute('d', line);
  water.append(path);
}
const compact = matchMedia('(max-width: 849px)');
const short = matchMedia('(max-height: 610px)');
// A sticky section has no independent document position. Give each
// fragment its own stop only while the phone is pinned.
const stops = [games, sounds, bedtime].map((section) => {
  const marker = document.createElement('span');
  marker.className = 'stop';
  return { section, marker, id: section.id };
});
function layout() {
  const moving = !reduced.matches && !short.matches;
  if (stage.classList.contains('moving') !== moving) {
    stage.classList.toggle('moving', moving);
    for (const { section, marker, id } of stops) {
      if (moving) {
        section.removeAttribute('id');
        marker.id = id;
        tour.insertBefore(marker, stage);
      } else {
        marker.remove();
        section.id = id;
      }
    }
    if (!moving) {
      root.style.removeProperty('--warm');
      root.style.removeProperty('--dream');
      handset.style.scale = '';
    }
  }
  onScroll();
}
const number = (el, key, v) => el.style.setProperty(key, v.toFixed(3));
function onScroll() {
  onTownScroll();
  if (!stage.classList.contains('moving')) return;
  const r = tour.getBoundingClientRect();
  const t = -r.top / stage.clientHeight;
  const fold = smooth(.04, .63, t);
  const open = smooth(.32, .77, t);
  const sleep = smooth(2.02, 2.48, t);
  const listen = smooth(1.34, 1.68, t) * (1 - sleep);
  const finish = smooth(2.99, 3.48, t);
  number(stage, '--spread', (1 - fold) * smooth(-.95, -.12, t));
  const reveal = open * (1 - smooth(1.1, 1.42, t));
  showingGames = reveal > .001;
  showingSounds = listen > .001;
  number(stage, '--open', reveal);
  number(stage, '--listen', listen);
  number(games, 'opacity', 1 - smooth(1.16, 1.4, t));
  number(sounds, 'opacity', listen);
  number(bedtime, 'opacity', smooth(2.3, 2.54, t) * (1 - finish));
  // A paused scroll should always leave a readable screen.
  slides[1].classList.toggle('shown', t >= 1.39);
  slides[2].classList.toggle('shown', t >= 2.22);
  slides[3].classList.toggle('shown', t >= 2.7);
  number(root, '--dream', finish * (1 - smooth(3.72, 4.65, t)));
  number(stage, '--dream', finish);
  number(fan, 'opacity', 1 - fold);
  number(root, '--warm', .88 * smooth(1.24, 2.7, t) * (1 - finish));
  // On narrow screens the library lives under the phone. Give that space
  // back to the screenshots when the library folds up.
  if (compact.matches) {
    const full = 1 - open + sleep;
    handset.style.scale = 1 + .55 * full;
    stage.style.setProperty('--axis', `${38 + 17 * full}%`);
  } else {
    handset.style.scale = '';
    stage.style.removeProperty('--axis');
  }
}
let ticking = false;
addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => { ticking = false; onScroll(); });
}, { passive: true });
addEventListener('resize', layout);
reduced.addEventListener('change', () => {
  sky?.setActive(!reduced.matches);
  if (reduced.matches && sky) {
    requestAnimationFrame(ownClock);
    root.classList.remove('sky-ready');
    drawLight();
  } else if (sky) root.classList.add('sky-ready');
  else if (!gated && !reduced.matches) startSky();
  layout();
});
layout();
if (!gated && location.hash) {
  document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
}
