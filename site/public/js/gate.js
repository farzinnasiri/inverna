// 1:37 AM: the page opens on the night most people already know. An endless
// feed scrolls in cold screen light, flicked along like a thumb would, and
// notifications keep landing on top. Holding (anywhere, or Space on the
// button) slows the feed, runs the clock back to 10:30 PM, drains the blue
// to warm, and starts the rain. Letting go early springs it all back.
//
// The feed is made of the shapes of those apps, never their logos.

const HOLD_MS = 2400;
const START = 25 * 60 + 37; // 1:37 AM, in minutes past midnight the day before
const AGAIN = 22 * 60 + 30; // 10:30 PM

const $ = (s, el = document) => el.querySelector(s);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const icon = (id, cls = '') => `<svg class="i ${cls}"><use href="#i-${id}"/></svg>`;

function clockText(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { time: `${h12}:${String(m % 60).padStart(2, '0')}`, ampm: h24 >= 12 ? 'PM' : 'AM' };
}

/* ------------------------------------------------------------ The feed */

const COLOURS = [
  ['#ff2d7a', '#ffb02e', '#3a0a2a'],
  ['#2f6bff', '#00e0ff', '#06123a'],
  ['#00e0a4', '#2f6bff', '#022a2a'],
  ['#ff4d4d', '#8a3dff', '#1a0630'],
  ['#ffd23f', '#ff3d00', '#2a0d00'],
  ['#b84dff', '#ff7ad9', '#1c0a2e'],
  ['#29ffc6', '#ff2d55', '#071d24'],
];
const HANDLES = ['@nightowl', '@just.one.more', '@latenight.clips', '@3am.thoughts', '@scrollclub', '@daily.dose', '@insomnia.fm'];
const NUM = () => pick(['1.2M', '843K', '2.4M', '96K', '12.8M', '431K', '5.1M']);
const SMALL = () => pick(['8,431', '12K', '2,104', '960', '31K', '4,877']);

function blob() {
  const [c1, c2, c3] = pick(COLOURS);
  const pos = () => `${Math.round(rnd(15, 85))}%`;
  return `<span class="blob" style="--c1:${c1};--c2:${c2};--c3:${c3};--x1:${pos()};--y1:${pos()};--x2:${pos()};--y2:${pos()}"></span>`;
}
const bars = (...w) => w.map((x, i) => `<span class="skel${i ? ' dim' : ''}" style="width:${x}%"></span>`).join('');

const CARDS = {
  reel: () => `<div class="card card-reel">${blob()}
      ${Math.random() < 0.3 ? '<span class="tagp">LIVE</span>' : ''}
      <span class="views">${icon('play')}${NUM()}</span>
      <div class="rail"><span>${icon('heart', Math.random() < 0.4 ? 'hot' : 'fill')}${NUM()}</span><span>${icon('message-circle', 'fill')}${SMALL()}</span><span>${icon('send')}Share</span></div>
      <div class="reel-meta"><b>${pick(HANDLES)}</b>${bars(rnd(60, 90), rnd(40, 70))}</div>
      <div class="reel-prog"><i style="--w:${Math.round(rnd(10, 90))}%"></i></div></div>`,
  post: () => `<div class="card"><div class="post-head"><span class="avatar" style="--av:${pick(COLOURS)[2]}"></span>${bars(45)}</div>
      <div class="post-img">${blob()}</div>
      <div class="post-act">${icon('heart', 'hot')}${icon('message-circle')}${icon('send')}</div>
      <div class="post-likes">${pick(['2,381', '18,204', '947', '5,630'])} likes</div></div>`,
  ep: () => `<div class="card card-ep">${blob()}<span class="ep-meta">S${Math.ceil(rnd(1, 4))} · E${Math.ceil(rnd(2, 9))}</span>
      <span class="ep-next">${icon('play')}Next episode in <span data-count>5</span></span></div>`,
  still: () => `<div class="card card-pad"><p class="still-q">Are you still watching?</p><span class="btn-w">Continue watching</span><span class="btn-g">Back</span></div>`,
  news: () => `<div class="card card-pad"><span class="news-tag">BREAKING</span><p class="news-h">${pick(['You won’t believe what happened next', 'Everyone is talking about this', 'The one thing you missed today', '27 photos you need to see'])}</p>${bars(90, 70)}<span class="meta">${Math.ceil(rnd(1, 9))}m ago</span></div>`,
  shop: () => `<div class="card"><div class="shop-img">${blob()}</div><div class="card-pad"><span class="urgent">Only ${Math.ceil(rnd(1, 3))} left!</span><span class="shop-row"><b>$${pick(['24.99', '39.00', '12.49', '59.99'])}</b><s>$${pick(['49.99', '79.00', '29.99'])}</s></span></div></div>`,
  chat: () => `<div class="card card-pad"><span class="chat-head">Group chat <span class="badge">${pick(['143', '57', '99+', '212'])}</span></span>
      <span class="bubble">${bars(80, 50)}</span><span class="bubble me">${bars(60)}</span><span class="bubble">${bars(70)}</span></div>`,
  streak: () => `<div class="card card-pad"><div class="streak"><span class="streak-ic">${icon('flame')}</span><span><b>Don’t lose your streak</b><span class="meta">Your ${pick(['212', '87', '365', '41'])}-day streak ends in 1 hour</span></span></div></div>`,
  apps: () => `<div class="card"><div class="apps">${APPS.slice().sort(() => Math.random() - 0.5).slice(0, 6)
      .map(([bg, ic]) => `<span class="app" style="--app-bg:${bg}">${icon(ic)}${Math.random() < 0.75 ? `<span class="badge">${pick(['3', '12', '47', '99+', '8', '21'])}</span>` : ''}</span>`).join('')}</div></div>`,
};
const MIX = ['reel', 'reel', 'reel', 'reel', 'post', 'post', 'ep', 'still', 'news', 'shop', 'chat', 'streak', 'apps'];

const APPS = [
  ['linear-gradient(140deg,#ffcf3f,#ff2d7a 55%,#8a3dff)', 'camera'],
  ['linear-gradient(140deg,#111,#333)', 'play'],
  ['#e50914', 'tv'],
  ['#2f6bff', 'message-circle'],
  ['linear-gradient(140deg,#ffb02e,#ff3d3d)', 'flame'],
  ['#00c389', 'shopping-bag'],
  ['#ff3b30', 'newspaper'],
  ['linear-gradient(140deg,#8a3dff,#ff2d7a)', 'heart'],
  ['#ff9500', 'bell'],
];

// What lands on the lock screen at 1 AM.
const TOASTS = [
  [APPS[1][0], 'play', 'Videos', '12 new videos from people you follow'],
  [APPS[2][0], 'tv', 'Up next', 'Episode 8 starts in 5 seconds'],
  [APPS[3][0], 'message-circle', 'Group chat', '143 new messages'],
  [APPS[6][0], 'newspaper', 'Breaking', 'You won’t believe what happened next'],
  [APPS[4][0], 'flame', 'Don’t lose it', 'Your 212-day streak ends in 1 hour'],
  [APPS[7][0], 'heart', 'Photos', 'Sam and 48 others liked your post'],
  [APPS[5][0], 'shopping-bag', 'Shop', 'Only 2 left in your cart'],
  [APPS[8][0], 'bell', 'For you', 'See what everyone’s watching tonight'],
  [APPS[0][0], 'camera', 'Memories', 'You have a new memory from 3 years ago'],
];

function buildFeed(tilt) {
  const w = Math.max(innerWidth * 1.5, 1500);
  const colW = Math.min(250, Math.max(168, innerWidth * 0.16));
  const n = Math.min(10, Math.ceil(w / (colW + 22)));
  const cols = [];
  let i = 0;
  for (let c = 0; c < n; c++) {
    const set = Array.from({ length: 6 }, () => CARDS[pick(MIX)]()).join('');
    const col = document.createElement('div');
    col.className = 'feed-col';
    col.innerHTML = `<div class="feed-track">${set}${set}</div>`;
    tilt.append(col);
    const track = col.firstChild;
    for (const card of track.children) card.style.setProperty('--i', i++ % 120);
    cols.push({
      track,
      y: -rnd(0, 1200),
      base: rnd(14, 30),
      h: 0,
      flick: 0,
      nextFlick: rnd(0.3, 3.2),
    });
  }
  return cols;
}

/* ------------------------------------------------------------ The gate */

export function runGate({ sound, reduced, onDone, onSound }) {
  const root = document.documentElement;
  const gate = $('#gate');
  const holdBtn = $('#hold');
  const skipBtn = $('.gate-skip', gate);
  const clockEl = $('.gate-clock', gate);
  const timeEl = $('.gc-time', gate);
  const ampmEl = $('.gc-ampm', gate);
  const toasts = $('.toasts', gate);

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  scrollTo(0, 0);

  const cols = buildFeed($('.feed-tilt', gate));
  const counters = [...gate.querySelectorAll('[data-count]')];

  let p = 0;
  let holding = false;
  let done = false;
  let drift = 0; // minutes the clock has slipped while you watched
  let last = performance.now();
  let raf = 0;
  let toastTimer = 0;
  let countTimer = 0;
  let startedSound = false;

  holdBtn.focus({ preventScroll: true });

  /* Notifications */
  function toast() {
    if (done || holding) return schedule();
    const [bg, ic, title, body] = pick(TOASTS);
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span class="app" style="--app-bg:${bg}">${icon(ic)}</span><b>${title}</b><time>now</time><p>${body}</p>`;
    const narrow = innerWidth < 700;
    if (narrow) {
      el.style.left = '50%';
      el.style.marginLeft = `${-Math.min(350, innerWidth * 0.88) / 2}px`;
      el.style.top = `${rnd(14, 24) + 72 * (toasts.children.length % 2)}px`;
    } else {
      const band = Math.random() < 0.6 ? [6, 24] : [72, 84];
      el.style.left = `${rnd(4, 70)}%`;
      el.style.top = `${rnd(band[0], band[1])}%`;
    }
    toasts.append(el);
    while (toasts.children.length > (narrow ? 2 : 4)) toasts.firstChild.remove();
    setTimeout(() => el.classList.add('is-out'), narrow ? 2600 : 3600);
    setTimeout(() => el.remove(), narrow ? 3200 : 4200);
    schedule();
  }
  function schedule() {
    clearTimeout(toastTimer);
    if (!done && !reduced.matches) toastTimer = setTimeout(toast, rnd(900, 1900));
  }
  schedule();

  // "Next episode in 5, 4, 3…" never actually gets there.
  let count = 5;
  countTimer = setInterval(() => {
    count = count <= 1 ? 5 : count - 1;
    for (const c of counters) c.textContent = count;
  }, 1000);

  /* The loop: feed, clock, hold */
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    if (holding) p = clamp01(p + (dt * 1000) / HOLD_MS);
    else if (!done) p = clamp01(p - (dt * 1000) / 600);
    const e = easeInOut(p);

    gate.style.setProperty('--p', e.toFixed(4));
    gate.classList.toggle('is-turning', e > 0.42);

    // The feed: a slow crawl with a thumb flick every few seconds, stopping as you hold.
    const slow = Math.pow(1 - e, 2.4);
    if (!reduced.matches) {
      for (const c of cols) {
        if (!holding && !done) {
          c.nextFlick -= dt;
          if (c.nextFlick <= 0) {
            c.flick = rnd(500, 950);
            c.nextFlick = rnd(1.6, 4.2);
          }
        }
        c.flick *= Math.exp(-dt * (holding ? 9 : 2.6));
        c.y -= (c.base + c.flick) * slow * dt;
        if (!c.h) c.h = c.track.scrollHeight / 2;
        if (c.h > 0 && -c.y > c.h) c.y += c.h;
        c.track.style.transform = `translate3d(0, ${c.y.toFixed(1)}px, 0)`;
      }
    }

    // The clock: slipping forward while you watch, running back to 10:30 as you hold.
    if (!holding && p === 0 && !done) drift += dt / 1.8;
    const { time, ampm } = clockText(START + drift + (AGAIN - START - drift) * e);
    if (timeEl.textContent !== time) timeEl.textContent = time;
    if (ampmEl.textContent !== ampm) ampmEl.textContent = ampm;

    if (p >= 1 && holding && !done) finish(false);
    if (!done) raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  /* Holding */
  function begin(e) {
    if (done || holding) return;
    if (e.type === 'keydown') {
      if (e.repeat || (e.key !== ' ' && e.key !== 'Enter')) return;
    } else if (e.button > 0 || e.target.closest('.gate-skip')) return;
    e.preventDefault();
    holding = true;
    gate.classList.add('is-holding');
    if (!sound.isPlaying()) {
      startedSound = true;
      sound.play().then(onSound, () => {});
    }
  }
  function release(e) {
    if (!holding) return;
    if (e?.type === 'keyup' && e.key !== ' ' && e.key !== 'Enter') return;
    holding = false;
    gate.classList.remove('is-holding');
    if (done) {
      // Some phones only let sound start on a release; make sure the rain is on.
      if (!sound.isPlaying()) sound.play().then(onSound, () => {});
      return;
    }
    if (startedSound) {
      startedSound = false;
      sound.pause();
      onSound?.();
    }
  }
  gate.addEventListener('pointerdown', begin);
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  holdBtn.addEventListener('keydown', begin);
  holdBtn.addEventListener('keyup', release);
  gate.addEventListener('contextmenu', (e) => e.preventDefault());
  skipBtn.addEventListener('click', () => finish(true));
  gate.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') finish(true);
  });

  /* Put down */
  function finish(skipped) {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    clearTimeout(toastTimer);
    clearInterval(countTimer);
    try { sessionStorage.setItem('inverna.gate', 'done'); } catch {}

    if (skipped) {
      gate.style.setProperty('--p', '1');
      timeEl.textContent = '10:30';
      ampmEl.textContent = 'PM';
    }
    gate.classList.add('is-done');
    gate.setAttribute('aria-hidden', 'true');

    // The big clock flies up into the corner, where the hour goes on.
    const target = $('.hc-time b');
    const from = clockEl.getBoundingClientRect();
    const fromTime = timeEl.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const scale = to.height / fromTime.height;
    const dx = to.left + to.width / 2 - (fromTime.left + fromTime.width / 2);
    const dy = to.top + to.height / 2 - (fromTime.top + fromTime.height / 2);
    const ox = fromTime.left + fromTime.width / 2 - from.left;
    const oy = fromTime.top + fromTime.height / 2 - from.top;
    clockEl.style.transformOrigin = `${ox}px ${oy}px`;
    if (!reduced.matches && clockEl.animate) {
      clockEl.animate(
        [
          { transform: 'none', opacity: 1 },
          { transform: `translate(${dx * 0.5}px, ${dy * 0.42}px) scale(${0.3 + scale * 0.5})`, opacity: 1, offset: 0.55 },
          { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0 },
        ],
        { duration: 1250, easing: 'cubic-bezier(0.7, 0, 0.2, 1)', fill: 'forwards', delay: skipped ? 0 : 120 },
      );
    } else clockEl.style.opacity = '0';

    root.classList.remove('gated');
    onDone?.();
    setTimeout(() => {
      gate.remove();
      removeEventListener('pointerup', release);
      removeEventListener('pointercancel', release);
    }, reduced.matches ? 300 : 1900);
  }
}
