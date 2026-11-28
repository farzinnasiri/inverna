import { isAudioRunning, playAmbient, playCue, setAmbientLevel, setDescent, stopTexture } from './audio.js';
import { mountDim, mountHue, mountKumiko, mountPond, mountSettle } from './games.js';
import { mountDescentSky, mountGlossyOrb, mountHorizonRibbon, mountMindTangle } from './visuals.js';

const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// Every reload starts cleanly at top in the pitch-black Hold Gate
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.scrollTo(0, 0);

/* ----------------------------------------------------------- Shared State */

const state = {
  entered: false,
  withWave: false,
  audio: 'paused', // 'paused' | 'loading' | 'playing'
  userMuted: false,
  reqId: 0,
  scrollFrac: 0,
  untangle: 0,     // 0 = 1:37 AM blue glare + knotted MindTangle -> 1 = calm OLED + untangled
  holdProgress: 0, // 0..1
  holdBeat: 0,     // pulse on each 3 · 2 · 1 count
};

const gateScreen = document.getElementById('gate-screen');
const holdOrb = document.getElementById('hold-orb');
const holdProgressEl = document.getElementById('hold-progress');
const holdCountEl = document.getElementById('hold-count');
const holdPromptEl = document.getElementById('hold-prompt');
const gateSkipBtn = document.getElementById('gate-skip');

function getGateOrbCenter() {
  const r = holdOrb.getBoundingClientRect();
  return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
}

/* ----------------------------------------------------------- Mount Lightweight GPU Visuals */

const refreshSky = mountDescentSky(
  document.getElementById('sky-canvas'),
  () => ({
    entered: state.entered,
    withWave: state.withWave,
    scrollFrac: state.scrollFrac,
    holdProgress: state.holdProgress,
    holdBeat: state.holdBeat,
    orbCenter: getGateOrbCenter(),
  }),
  reducedQuery,
);

const orbCtrl = mountGlossyOrb(
  document.getElementById('hold-orb-canvas'),
  () => state.holdProgress,
  reducedQuery,
);

const refreshRibbon = mountHorizonRibbon(
  document.getElementById('ribbon-canvas'),
  () => state.untangle,
  reducedQuery,
);

mountMindTangle(
  document.getElementById('tangle-canvas'),
  () => 1 - state.untangle,
  reducedQuery,
);

/* ----------------------------------------------------------- Audio Control */

const dockSoundBtn = document.getElementById('dock-sound');
const dockSoundLabel = document.getElementById('dock-sound-label');
const audioStatus = document.getElementById('audio-status');

function syncAudioUI() {
  const playing = state.audio === 'playing';
  dockSoundBtn.setAttribute('aria-pressed', String(playing));
  dockSoundLabel.textContent = playing ? 'Playing' : 'Sound';
}

function pauseAudio() {
  state.reqId++;
  state.audio = 'paused';
  stopTexture();
  syncAudioUI();
}

async function startAmbient(level = 0.78, fadeTau = 0.85) {
  const id = ++state.reqId;
  const isCurrent = () => id === state.reqId;
  state.audio = 'loading';
  syncAudioUI();
  try {
    await Promise.race([
      playAmbient(level, fadeTau, isCurrent, () => state.scrollFrac),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2400)),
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

dockSoundBtn.addEventListener('click', () => {
  if (state.audio !== 'paused') {
    state.userMuted = true;
    pauseAudio();
  } else {
    state.userMuted = false;
    startAmbient(0.78, 0.5);
  }
});

// Auto-start sound automatically on the very first user gesture after entering if browser deferred autoplay
function ensureAutoAudio() {
  if (!state.entered || holding || state.userMuted || state.audio !== 'paused' || isAudioRunning()) return;
  startAmbient(0.78, 0.9);
}
window.addEventListener('pointerdown', ensureAutoAudio, { passive: true });
window.addEventListener('keydown', ensureAutoAudio, { passive: true });

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.audio !== 'paused') pauseAudio();
});

/* ----------------------------------------------------------- STAGE 0: 3 · 2 · 1 BREATH-HOLD GATE */

const HOLD_MS = 2400; // 800ms per beat: 3 -> 2 -> 1
let holding = false;
let holdVal = 0;
let holdRaf = 0;
let lastHoldTs = 0;
let lastDigit = 0;
let audioStartedDuringHold = false;

function triggerCountDigit(digit) {
  holdCountEl.textContent = String(digit);
  holdCountEl.classList.add('is-visible');
  holdCountEl.classList.remove('is-beat');
  void holdCountEl.offsetWidth;
  holdCountEl.classList.add('is-beat');
  state.holdBeat = 1;
}

function enterExperience(withWave) {
  if (state.entered) return;
  state.entered = true;
  state.withWave = Boolean(withWave);
  cancelAnimationFrame(holdRaf);
  holding = false;
  state.holdProgress = 0;
  state.holdBeat = 0;
  window.scrollTo(0, 0);

  document.body.classList.remove('is-gated');
  document.body.classList.add('is-entered');
  refreshSky();
  refreshRibbon();
  updateScroll();

  // Always auto-play sound smoothly upon entering (unless user explicitly muted)
  if (!state.userMuted) {
    if (audioStartedDuringHold && state.audio === 'playing') {
      setAmbientLevel(0.78, 0.9);
    } else if (state.audio === 'paused') {
      startAmbient(0.78, 0.9);
    }
  }

  if (withWave && !reducedQuery.matches) {
    gateScreen.classList.add('is-leaving');
    playCue('exhale').catch(() => {});
    setTimeout(() => {
      gateScreen.classList.add('is-gone');
      orbCtrl?.setRunning(false);
    }, 660);
  } else {
    gateScreen.classList.add('is-gone');
    orbCtrl?.setRunning(false);
  }
}

function stepHold(now) {
  if (state.entered) return;
  const dt = Math.min(50, now - lastHoldTs);
  lastHoldTs = now;

  if (holding) {
    holdVal = Math.min(1, holdVal + dt / HOLD_MS);
    if (audioStartedDuringHold) setAmbientLevel(0.22 + holdVal * 0.56, 0.25);

    const digit = holdVal < 0.34 ? 3 : holdVal < 0.67 ? 2 : 1;
    if (digit !== lastDigit) {
      lastDigit = digit;
      triggerCountDigit(digit);
    }
  } else {
    holdVal = Math.max(0, holdVal - dt / 480);
    if (holdVal < 0.04) {
      lastDigit = 0;
      holdCountEl.classList.remove('is-visible');
    }
  }

  state.holdProgress = holdVal;
  state.holdBeat = Math.max(0, state.holdBeat - dt / 420);
  holdProgressEl.style.strokeDashoffset = String((1 - holdVal) * 100);
  holdProgressEl.style.opacity = holdVal > 0.01 ? '1' : '0';

  if (holdVal >= 1) {
    enterExperience(true);
    return;
  }

  if (holding || holdVal > 0.002) {
    holdRaf = requestAnimationFrame(stepHold);
  } else {
    holdPromptEl.textContent = 'Press and hold to begin';
    if (audioStartedDuringHold && !state.entered) {
      audioStartedDuringHold = false;
      pauseAudio();
    }
  }
}

function beginHold(e) {
  if (state.entered) return;
  if (e && e.button !== undefined && e.button !== 0) return;
  holding = true;
  holdOrb.classList.add('is-holding');
  gateScreen.classList.add('is-holding');
  holdPromptEl.textContent = 'Keep holding…';
  lastHoldTs = performance.now();
  if (!audioStartedDuringHold) {
    audioStartedDuringHold = true;
    startAmbient(0.22, 0.9);
  }
  cancelAnimationFrame(holdRaf);
  holdRaf = requestAnimationFrame(stepHold);
}

function endHold() {
  if (!holding) return;
  holding = false;
  holdOrb.classList.remove('is-holding');
  gateScreen.classList.remove('is-holding');
  lastHoldTs = performance.now();
  cancelAnimationFrame(holdRaf);
  holdRaf = requestAnimationFrame(stepHold);
}

holdOrb.addEventListener('pointerdown', (e) => {
  holdOrb.setPointerCapture?.(e.pointerId);
  beginHold(e);
});
holdOrb.addEventListener('pointerup', endHold);
holdOrb.addEventListener('pointercancel', endHold);
holdOrb.addEventListener('keydown', (e) => {
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    if (!holding) beginHold();
  }
});
holdOrb.addEventListener('keyup', (e) => {
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    endHold();
  }
});
holdOrb.addEventListener('blur', endHold);
gateSkipBtn.addEventListener('click', () => enterExperience(true));

/* ----------------------------------------------------------- SCROLL-DRIVEN DESCENT & PROBLEM -> UNTANGLE */

const problemStage = document.getElementById('problem-stage');
const problemInner = document.getElementById('problem-inner');
const blueGlare = document.getElementById('blue-glare');
const feedRow = document.getElementById('feed-row');
const problemCopy = document.getElementById('problem-copy');
const outcomeCopy = document.getElementById('outcome-copy');
const glareDot = document.getElementById('glare-dot');
const glareLeft = document.getElementById('glare-left');
const glareRight = document.getElementById('glare-right');
const horizonFoot = document.getElementById('horizon-foot');
const descentFill = document.getElementById('descent-fill');
const thumbDock = document.getElementById('thumb-dock');
const floorEl = document.getElementById('floor');
const idleWhisper = document.getElementById('idle-whisper');

let scrollScheduled = false;
let floorIdleTimer = 0;

function updateScroll() {
  scrollScheduled = false;
  const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  state.scrollFrac = clamp01(window.scrollY / maxScroll);
  descentFill.style.transform = `scaleY(${(0.06 + state.scrollFrac * 0.94).toFixed(4)})`;
  if (state.audio === 'playing') setDescent(state.scrollFrac);

  // Stage 1: Untangle runs over first 58% of sticky travel; remaining 42% is a calm, weighted resting dwell!
  if (!reducedQuery.matches && problemStage) {
    const rect = problemStage.getBoundingClientRect();
    const travel = Math.max(1, rect.height - window.innerHeight);
    const raw = clamp01(-rect.top / travel);
    const p = clamp01(raw / 0.58);
    const dwell = clamp01((raw - 0.62) / 0.38);
    state.untangle = p;

    // Cold blue glare drains smoothly away
    blueGlare.style.opacity = String(Math.max(0, 1 - p * 1.35).toFixed(3));

    // Ordered brand-colored social icons softly desaturate and dissolve as you untangle
    const rowAlpha = clamp01(1 - p * 1.75);
    feedRow.style.opacity = rowAlpha.toFixed(3);
    feedRow.style.transform = `translateY(${(p * 12).toFixed(1)}px) scale(${(1 - p * 0.08).toFixed(4)})`;
    feedRow.style.filter = `saturate(${(1 - p * 0.9).toFixed(2)})`;

    // Cross-fade Problem copy -> Outcome copy cleanly with zero layout jump
    const probA = clamp01(1 - p * 2.1);
    const outA = clamp01((p - 0.34) * 2.1);
    problemCopy.style.opacity = probA.toFixed(3);
    problemCopy.style.transform = `translateY(${(-p * 22).toFixed(1)}px)`;
    outcomeCopy.style.opacity = outA.toFixed(3);
    outcomeCopy.style.transform = `translateY(${((1 - outA) * 16).toFixed(1)}px)`;

    // Calm, weighted resting friction during dwell before handing off smoothly into Kumiko
    problemInner.style.transform = `translateY(${(-dwell * 18).toFixed(1)}px) scale(${(1 - dwell * 0.035).toFixed(4)})`;
    problemInner.style.opacity = (1 - dwell * 0.25).toFixed(3);

    // Glare meter dot glides from 470 nm blue -> Warm OLED
    glareDot.style.left = `${(6 + p * 88).toFixed(1)}%`;
    glareLeft.style.color = p < 0.45 ? 'rgba(156, 196, 255, 0.92)' : 'var(--c-ink-4)';
    glareRight.style.color = p > 0.55 ? 'var(--c-accent-soft)' : 'var(--c-ink-4)';

    // Horizon waveform stays luminous and gently softens during dwell
    horizonFoot.style.opacity = String(((0.48 + 0.52 * clamp01(p * 1.3)) * (1 - dwell * 0.35)).toFixed(3));
  }

  // Show minimal bottom thumb dock only across the games (never colliding with Stage 1 horizon cue or Floor CTA)
  const floorRect = floorEl.getBoundingClientRect();
  const pastIntro = window.scrollY > window.innerHeight * 1.35;
  const nearFloor = floorRect.top < window.innerHeight * 0.94;
  thumbDock.classList.toggle('is-visible', state.entered && pastIntro && !nearFloor);

  // Start gentle 12s idle whisper timer when resting at the floor
  clearTimeout(floorIdleTimer);
  if (nearFloor && state.entered) {
    floorIdleTimer = setTimeout(() => idleWhisper.classList.add('is-shown'), 12000);
  }
}

window.addEventListener(
  'scroll',
  () => {
    if (!scrollScheduled) {
      scrollScheduled = true;
      requestAnimationFrame(updateScroll);
    }
  },
  { passive: true },
);
window.addEventListener('resize', updateScroll, { passive: true });

// Smooth scroll for dock CTA anchor without leaving a #hash in URL
for (const a of document.querySelectorAll('a[href^="#"]')) {
  a.addEventListener('click', (e) => {
    const target = document.getElementById(a.getAttribute('href').slice(1));
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: reducedQuery.matches ? 'auto' : 'smooth' });
  });
}

/* ----------------------------------------------------------- Mount All 5 Signature Games */

mountKumiko(document.getElementById('canvas-kumiko'), playCue, reducedQuery);
mountPond(document.getElementById('canvas-pond'), playCue, reducedQuery);
mountSettle(document.getElementById('canvas-settle'), playCue, reducedQuery);
mountHue(document.getElementById('canvas-hue'), playCue, reducedQuery);
mountDim(document.getElementById('canvas-dim'), playCue, reducedQuery);

// Explicit dev/test bypass only via ?skip=1 (never on normal reload)
if (window.location.search.includes('skip=1')) {
  enterExperience(false);
}

syncAudioUI();
updateScroll();
