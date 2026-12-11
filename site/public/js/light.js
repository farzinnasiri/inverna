// The app's sound light, drawn on a plain 2D canvas: the orb's rings
// (src/ui/rn/sound/LensLightCanvas.tsx) and the sound ribbon
// (src/ui/rn/sound/RibbonCanvas.tsx), with the same numbers. The orb's glass
// itself is drawn by the sky (scene.ts, `setGlass`); this draws the light on it.

const TAU = Math.PI * 2;
const hexRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgba = (hex, a) => {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(4)})`;
};
const easeInOutQuad = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** A stable small number per sound, so each one draws its own rings (SoundField.tsx). */
export function shapeFor(key) {
  let h = 7;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h;
}

// Glow strokes, soft the way Skia's BlurMask makes them, without blur filters
// or canvas shadows (both are slow in Safari): the stroke is drawn a few times
// on a side layer, wider and fainter each time, then tinted and laid on.
// `draw(g, grow)` strokes on the layer, adding `grow` to its line width.
const layers = new WeakMap();
// Enough strokes that no steps show: widths bunch toward the middle, like a blur's falloff.
const SPREAD = Array.from({ length: 10 }, (_, i) => [3.6 * (1 - i / 10) ** 1.5, 0.11]);
function blurred(ctx, d, sigma, colour, draw) {
  const { width, height } = ctx.canvas;
  if (!layers.has(ctx)) layers.set(ctx, document.createElement('canvas').getContext('2d'));
  const g = layers.get(ctx);
  const layer = g.canvas;
  if (layer.width !== width || layer.height !== height) {
    layer.width = width;
    layer.height = height;
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.clearRect(0, 0, width, height);
  g.setTransform(ctx.getTransform());
  g.lineJoin = 'round';
  g.lineCap = 'round';
  for (const [k, a] of SPREAD) {
    g.globalAlpha = a;
    draw(g, sigma * k);
  }
  g.globalAlpha = 1;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = colour;
  g.fillRect(0, 0, width, height);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
}

/* ------------------------------------------------------------ The orb's rim */

// The glow round the rim: blurred strokes whose strength changes with the angle.
// Worked out a pixel at a time, once per size, with a little noise so that so
// faint a light doesn't show in steps; then only tinted and laid on.
// Each stroke: `inset` from the edge, `width`, `sigma` (blur), and `at`, its
// alpha round the circle (0 = right, clockwise) as [position, alpha] pairs.
const KEY = [0, 0.06, 0.74, 0.87, 0.96, 1];
const GLOWS = {
  all: () => [{ inset: 2, width: 3, sigma: 3, at: [[0, 0.1], [1, 0.1]] }],
  key: (S) => [
    { inset: 1.2, width: 4.5, sigma: 4, at: KEY.map((k, i) => [k, [0.12, 0, 0, 0.4, 0.16, 0.12][i]]) },
    { inset: S * 0.034, width: 3.2, sigma: 3.5, at: [[0, 0], [0.76, 0], [0.87, 0.18], [0.97, 0], [1, 0]] },
  ],
  bounce: () => [{ inset: 1.5, width: 2.4, sigma: 2, at: [[0, 0], [0.26, 0], [0.37, 0.45], [0.48, 0], [1, 0]] }],
};
function along(stops, t) {
  let i = 1;
  while (i < stops.length - 1 && t > stops[i][0]) i++;
  const [t0, a0] = stops[i - 1], [t1, a1] = stops[i];
  const u = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  return a0 + (a1 - a0) * u * u * (3 - 2 * u);
}
function glowMask(S, size, d, strokes) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const img = g.createImageData(size, size);
  for (let y = 0, i = 3; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    const dx = (x + 0.5 - size / 2) / d, dy = (y + 0.5 - size / 2) / d;
    const out = Math.hypot(dx, dy) - S / 2;
    if (out < -S * 0.1 - 14 || out > 18) continue;
    const t = (Math.atan2(dy, dx) / TAU + 1) % 1;
    let a = 0;
    for (const k of strokes) {
      const u = out + k.inset;
      const erf = (z) => Math.tanh(0.85 * z); // of z in sigmas; near enough
      a += along(k.at, t) * 0.5 * (erf((u + k.width / 2) / k.sigma) - erf((u - k.width / 2) / k.sigma));
    }
    if (a > 0.001) img.data[i] = Math.round(a * 255 + Math.random() - 0.5);
  }
  g.putImageData(img, 0, 0);
  return g;
}
/** The rim's glows for a size; `draw(ctx, name, colour, alpha)` lays one on. */
function rimGlows(S, size, d) {
  const made = {};
  return (ctx, name, colour, alpha) => {
    const m = (made[name] ??= { g: glowMask(S, size, d, GLOWS[name](S)) });
    if (m.colour !== colour) {
      m.colour = colour;
      m.g.globalCompositeOperation = 'source-in';
      m.g.fillStyle = colour;
      m.g.fillRect(0, 0, size, size);
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(m.g.canvas, 0, 0);
    ctx.restore();
  };
}

/* ------------------------------------------------------------ The orb */

const SHAPES = [
  [[3, 5], [4, 6], [5, 7]],
  [[2, 5], [3, 4], [5, 6]],
  [[3, 4], [5, 3], [4, 7]],
  [[4, 5], [2, 6], [6, 5]],
  [[3, 6], [4, 3], [5, 4]],
  [[2, 3], [4, 5], [6, 4]],
];
const RADIUS = [0.4, 0.37, 0.33];
const OFFSET = [0.03, 0.07, 0.12];
const TILT = [0.78, 0.98, 0.62];
const AZIMUTH = [0.4, 2.5, 4.5];
const PRECESS = [0.1, -0.075, 0.055];
const SPIN = [0.42, -0.3, 0.2];
const STEPS = 72;
/** Room round the orb for its glow, in px (.orb canvas in styles.css reaches this far out). */
const BLEED = 20;
const FAR = 0.18;
const RINGS = [
  { k: 2, accent: false, lineAlpha: 0.5, glowAlpha: 0.4, width: 1, blur: 8 },
  { k: 1, accent: true, lineAlpha: 0.95, glowAlpha: 0.65, width: 1.5, blur: 5 },
  { k: 0, accent: false, lineAlpha: 0.62, glowAlpha: 0.45, width: 1, blur: 4 },
];
/**
 * The sound orb. `state()` gives { playing, light, bounce, accent, shape, motion, breathHz }.
 * Call `draw(onSky)` once a frame (`onSky`: the sky is drawing the lens's glass
 * under this canvas); it eases and moves on its own clock.
 */
export function mountOrb(canvas, state, reduced) {
  const ctx = canvas.getContext('2d');
  let S = 0;
  let d = 1;
  let level = state().playing ? 1 : 0;
  let phase = 0;
  let last = performance.now();
  let shapeKey = -1;
  let rim = null;
  let tilts = TILT;
  let azimuths = AZIMUTH;

  function size() {
    S = canvas.clientWidth - BLEED * 2;
    d = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * d);
    canvas.height = canvas.width;
    rim = rimGlows(S, canvas.width, d);
  }
  size();
  new ResizeObserver(size).observe(canvas);

  function ringPath(k, n, m, tilt, azimuth) {
    const c = S / 2;
    const base = RADIUS[k] * S;
    const swing = 0.008 + (0.012 + 0.016 * state().motion) * level;
    const ph = phase * SPIN[k];
    const breathe = 1 + 0.018 * Math.sin(phase * 0.5 - k * 0.7) * level;
    const az = azimuth + phase * PRECESS[k];
    const st = Math.sin(tilt), ct = Math.cos(tilt), sa = Math.sin(az), ca = Math.cos(az);
    const dd = OFFSET[k] * S;
    const ox = st * ca * dd, oy = st * sa * dd;
    const p = new Path2D();
    for (let i = 0; i <= STEPS; i++) {
      const th = (i / STEPS) * TAU;
      const r = base * breathe * (1 + swing * Math.sin(n * th + ph) + swing * 0.5 * Math.sin(m * th - ph * 1.3 + k));
      const u = Math.cos(th) * r, v = Math.sin(th) * r;
      const x = c + ox + ct * ca * u - sa * v;
      const y = c + oy + ct * sa * u + ca * v;
      if (i === 0) p.moveTo(x, y);
      else p.lineTo(x, y);
    }
    p.closePath();
    const r = RADIUS[k] * S;
    const near = [c + ox - ct * ca * r, c + oy - ct * sa * r];
    const far = [c + ox + ct * ca * r, c + oy + ct * sa * r];
    return { p, near, far };
  }

  function sweep(c, positions, colours) {
    // Older Safari has no conic gradients: the rim then catches no light, and the rest still draws.
    if (!ctx.createConicGradient) return 'rgba(0,0,0,0)';
    const g = ctx.createConicGradient(0, c, c);
    positions.forEach((p, i) => g.addColorStop(p, colours[i]));
    return g;
  }

  function draw(onSky) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const st = state();
    if (S <= 0) return;

    // Playing: the light comes up over 1.1 s and the rings move; paused, they settle.
    const want = st.playing ? 1 : 0;
    if (reduced.matches) level = want;
    else if (level !== want) {
      const step = dt / 1.1;
      level = want > level ? Math.min(1, level + step) : Math.max(0, level - step);
    }
    const lv = easeInOutQuad(level);
    if (st.playing && !reduced.matches) phase += dt * TAU * Math.max(0.06, st.breathHz) * 1.6;

    if (st.shape !== shapeKey) {
      shapeKey = st.shape;
      const which = st.shape % SHAPES.length;
      const lean = st.shape % 7;
      tilts = TILT.map((t, k) => t + 0.12 * Math.sin(lean * 1.7 + k * 2.1));
      azimuths = AZIMUTH.map((a) => a + lean * 0.9 + which * 0.35);
    }
    const pair = SHAPES[st.shape % SHAPES.length];
    const { light, bounce, accent } = st;
    const c = S / 2;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(d, 0, 0, d, BLEED * d, BLEED * d);
    ctx.globalCompositeOperation = 'source-over';

    // The glass itself is drawn by the sky, under this canvas. Without the sky, a faint film stands in.
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, c, 0, TAU);
    ctx.clip();
    if (!onSky) {
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(0, 0, S, S);
    }

    // Thick glass darkens toward its edge.
    let g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.7, 'rgba(0,0,0,0)');
    g.addColorStop(0.9, 'rgba(0,0,0,0.26)');
    g.addColorStop(1, 'rgba(0,0,0,0.46)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);

    // The scene's colour pooling low on the left.
    const pool = 0.35 + 0.65 * lv;
    g = ctx.createRadialGradient(S * 0.3, S * 0.76, 0, S * 0.3, S * 0.76, S * 0.3);
    g.addColorStop(0, rgba(bounce, 0.2 * pool));
    g.addColorStop(1, rgba(bounce, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);

    // A warm core, brighter while it plays.
    const core = 0.18 + lv * (0.5 + 0.32 * Math.sin(phase / 1.6));
    ctx.globalCompositeOperation = 'lighter';
    g = ctx.createRadialGradient(c, c + S * 0.02, 0, c, c + S * 0.02, S * 0.26);
    g.addColorStop(0, rgba(accent, 0.4 * core));
    g.addColorStop(0.3, rgba(accent, 0.16 * core));
    g.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    ctx.restore();

    // The three rings, each glowing, brighter on the near side.
    const glow = 0.16 + 0.34 * lv;
    const line = 0.32 + 0.6 * lv;
    ctx.lineJoin = 'round';
    for (const ring of RINGS) {
      const hue = ring.accent ? accent : light;
      const [n, m] = pair[ring.k];
      const { p, near, far } = ringPath(ring.k, n, m, tilts[ring.k], azimuths[ring.k]);
      const lg = ctx.createLinearGradient(near[0], near[1], far[0], far[1]);
      lg.addColorStop(0, 'rgba(255,255,255,1)');
      lg.addColorStop(1, `rgba(255,255,255,${FAR})`);
      ctx.globalCompositeOperation = 'lighter';
      blurred(ctx, d, ring.blur, rgba(hue, ring.glowAlpha * glow), (g, grow) => {
        g.strokeStyle = lg;
        g.lineWidth = ring.width * 4 + grow;
        g.stroke(p);
      });
      ctx.globalCompositeOperation = 'source-over';
      const cg = ctx.createLinearGradient(near[0], near[1], far[0], far[1]);
      cg.addColorStop(0, rgba(hue, ring.lineAlpha * line));
      cg.addColorStop(1, rgba(hue, ring.lineAlpha * FAR * line));
      ctx.strokeStyle = cg;
      ctx.lineWidth = ring.width;
      ctx.stroke(p);
    }

    // The rim: a faint glow all round, the key light on the top right, the scene's colour on the lower left.
    const circle = (r) => {
      const p = new Path2D();
      p.arc(c, c, r, 0, TAU);
      return p;
    };
    ctx.globalCompositeOperation = 'lighter';
    const key = 0.88 + 0.12 * Math.sin(phase * 0.5);
    rim(ctx, 'all', light, pool);
    rim(ctx, 'key', light, key);
    rim(ctx, 'bounce', bounce, pool);
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = sweep(c, KEY, [0.3, 0, 0, 0.95, 0.45, 0.3].map((a) => rgba(light, a * key)));
    ctx.lineWidth = 1;
    ctx.stroke(circle(c - 0.9));
    return st.playing || level > 0 && level < 1;
  }

  return { draw };
}

/* ------------------------------------------------------------ The ribbon */

const STRANDS = 5;
const STEP = 6;
const FADE_POS = [0, 0.18, 0.5, 0.82, 1];

/** The sound ribbon: five strands, brass at the heart. `state()` as for the orb, plus `tint`. */
export function mountRibbon(canvas, state, reduced, { pad = 0, blur = 5 } = {}) {
  const ctx = canvas.getContext('2d');
  let w = 0, h = 0, d = 1;
  let level = state().playing ? 1 : 0;
  let phase = 0;
  let last = performance.now();

  function size() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    d = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
  }
  size();
  new ResizeObserver(size).observe(canvas);

  function strand(k, lv, motion) {
    const mid = h / 2;
    const band = h - pad * 2;
    const spread = (k - (STRANDS - 1) / 2) * (1.4 + 2 * lv);
    const amp = band * (0.03 + (0.12 + 0.08 * motion) * lv);
    const p = new Path2D();
    for (let x = 0; x <= w + STEP; x += STEP) {
      const u = x / w;
      const env = Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
      const wave = Math.sin(u * TAU * 1.1 + phase + k * 0.35) + 0.45 * Math.sin(u * TAU * 2.6 - phase * 0.7 + k * 0.6) + 0.2 * Math.sin(u * TAU * 4.3 + phase * 1.3);
      const y = mid + spread * env + wave * amp * env;
      if (x === 0) p.moveTo(x, y);
      else p.lineTo(x, y);
    }
    return p;
  }

  function fadeGradient(hex, a) {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    [0, a * 0.7, a, a * 0.7, 0].forEach((v, i) => g.addColorStop(FADE_POS[i], hex ? rgba(hex, v) : `rgba(255,255,255,${v})`));
    return g;
  }

  function draw() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const st = state();
    if (!w) return;
    const want = st.playing ? 1 : 0;
    if (reduced.matches) level = want;
    else if (level !== want) {
      const step = dt / 1.4;
      level = want > level ? Math.min(1, level + step) : Math.max(0, level - step);
    }
    const lv = easeInOutQuad(level);
    if (st.playing && !reduced.matches) phase += dt * TAU * Math.max(0.06, st.breathHz) * 2.2;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const glow = 0.12 + 0.55 * lv;
    const line = 0.3 + 0.62 * lv;
    const bands = [
      { ks: [0, 4], hex: st.tint, width: 0.8, alpha: 0.45 },
      { ks: [1, 3], hex: st.tint, width: 1, alpha: 0.65 },
      { ks: [2], hex: st.accent, width: 1.5, alpha: 1 },
    ];
    for (const b of bands) {
      for (const k of b.ks) {
        const p = strand(k, lv, st.motion);
        blurred(ctx, d, blur, rgba(b.hex, glow), (g, grow) => {
          g.strokeStyle = fadeGradient(null, b.alpha * 0.8);
          g.lineWidth = b.width * 4 + grow;
          g.stroke(p);
        });
        ctx.strokeStyle = fadeGradient(b.hex, b.alpha * line);
        ctx.lineWidth = b.width;
        ctx.stroke(p);
      }
    }
  }

  return { draw };
}
