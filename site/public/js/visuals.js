/* Inverna Scroll-Transitioning Living Atmosphere
 * State 0 (Hero):       Blackish-Purple Deep Delta & Starfield (expanding pulse rings, velvet indigo-plum)
 * State 1 (How it works): Nocturne Harp Strings & Theta Rain (vibrating strings, window bokeh, backlit rain streaks)
 * State 2 (Games/Close):  Hearth Fire & Warm Embers (breathing heat bed, curling smoke threads, rising golden embers)
 */

const PAL = {
  delta: {
    canopy: [36, 24, 86],
    mid: [82, 56, 164],
    caustic: [196, 182, 252],
    detail: [236, 230, 255],
  },
  nocturne: {
    canopy: [44, 30, 96],
    mid: [92, 62, 162],
    caustic: [212, 194, 248],
    detail: [242, 232, 220],
  },
  hearth: {
    canopy: [78, 28, 36],
    mid: [176, 76, 36],
    caustic: [248, 194, 126],
    detail: [255, 228, 186],
  },
};

const BRASS = [207, 175, 110];
const rgba = (rgb, a) => `rgba(${rgb[0] | 0}, ${rgb[1] | 0}, ${rgb[2] | 0}, ${Math.max(0, Math.min(1, a))})`;
const lerp = (a, b, t) => a + (b - a) * t;
const lerpRgb = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (t) => t * t * (3 - 2 * t);
const h1 = (n) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/* ----------------------------------------------------------- 1. Scroll-Driven Living Sky */

export function mountLivingSky(canvas, getState, reducedQuery) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  let w = 0;
  let h = 0;
  let raf = 0;
  let last = 0;
  let mx = 0;
  let my = 0;
  let tx = 0;
  let ty = 0;
  let enteredBlend = 0;

  // Out-of-focus window bokeh for State 1 (Rain/Nocturne)
  const bokehs = Array.from({ length: 7 }, (_, i) => ({
    x: (0.14 + i * 0.37) % 1,
    y: 0.14 + ((i * 0.59) % 0.72),
    r: 0.055 + 0.05 * ((i * 0.73) % 1),
    phase: i * 1.9,
    warm: i === 5 || i === 2,
  }));

  // Ambient motes / rising embers
  const motes = Array.from({ length: 58 }, (_, i) => ({
    x: h1(i + 1),
    y: h1(i + 17),
    speed: 0.3 + h1(i + 31) * 0.9,
    size: 0.75 + h1(i + 47) * 1.65,
    phase: h1(i + 67) * Math.PI * 2,
  }));

  window.addEventListener(
    'pointermove',
    (e) => {
      if (reducedQuery.matches) return;
      tx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 24;
      ty = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 16;
    },
    { passive: true },
  );

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(performance.now() / 1000);
  }

  function draw(t) {
    const { entered, scrollFrac, playing, holdProgress } = getState();
    enteredBlend += ((entered ? 1 : 0) - enteredBlend) * (reducedQuery.matches ? 1 : 0.08);

    // Smooth three-chapter atmosphere weights driven directly by scroll position
    const wDelta = 1 - smooth(clamp01(scrollFrac / 0.42));
    const wNocturne = smooth(clamp01((scrollFrac - 0.14) / 0.28)) * (1 - smooth(clamp01((scrollFrac - 0.56) / 0.26)));
    const wHearth = smooth(clamp01((scrollFrac - 0.52) / 0.32));

    // Blend current canopy & mid colours cleanly across the 3 states (premium blackish-purple -> nocturne plum -> hearth ember)
    let curCanopy = lerpRgb(PAL.delta.canopy, PAL.nocturne.canopy, clamp01(scrollFrac * 2));
    let curMid = lerpRgb(PAL.delta.mid, PAL.nocturne.mid, clamp01(scrollFrac * 2));
    let curCaustic = lerpRgb(PAL.delta.caustic, PAL.nocturne.caustic, clamp01(scrollFrac * 2));
    curCanopy = lerpRgb(curCanopy, PAL.hearth.canopy, wHearth);
    curMid = lerpRgb(curMid, PAL.hearth.mid, wHearth);
    curCaustic = lerpRgb(curCaustic, PAL.hearth.caustic, wHearth);

    mx += (tx - mx) * 0.04;
    my += (ty - my) * 0.04;

    // Rich blackish-purple obsidian base
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#070511');
    bgGrad.addColorStop(0.52, '#06040E');
    bgGrad.addColorStop(1, '#040309');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const breathe = 1 + 0.045 * Math.sin(t * 0.62);
    const boost = (playing ? 1.18 : 1.0) + (holdProgress || 0) * 0.35;

    // Primary twilight bloom (centered behind the Hold Orb during ritual, gliding right behind Hero Sound Orb once entered)
    const cx = w * lerp(0.5, lerp(0.7, 0.5, scrollFrac), enteredBlend) + mx * 0.7;
    const cy = h * lerp(0.5, lerp(0.42, 0.32, wNocturne), enteredBlend) + my * 0.5;
    const g1 = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.62 * breathe);
    g1.addColorStop(0, rgba(curMid, 0.32 * boost));
    g1.addColorStop(0.44, rgba(curCanopy, 0.22 * boost));
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    // Secondary plum-violet depth upper-left
    const g2 = ctx.createRadialGradient(w * 0.16 - mx * 0.4, h * 0.14, 0, w * 0.16, h * 0.14, Math.max(w, h) * 0.52);
    g2.addColorStop(0, rgba(curCanopy, 0.32));
    g2.addColorStop(0.55, rgba(curCanopy, 0.08));
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);

    /* ---------- STATE 0: DELTA EXPANDING PULSE RINGS (from upper.ts deltaRings) ---------- */
    if (wDelta > 0.04) {
      const ox = w * lerp(0.5, 0.7, enteredBlend) + mx * 0.4;
      const oy = h * lerp(0.5, 0.45, enteredBlend) + my * 0.3;
      const pulse = (t * 0.11) % 1;
      for (let echo = 0; echo < 2; echo++) {
        const p = (pulse + 1 - echo * 0.22) % 1;
        const r = p * Math.max(w, h) * 0.82;
        if (r < 24) continue;
        const a = Math.pow(1 - p, 1.6) * (echo === 0 ? 0.22 : 0.1) * wDelta;
        ctx.strokeStyle = rgba(PAL.delta.caustic, a);
        ctx.lineWidth = echo === 0 ? 1.2 : 0.8;
        ctx.beginPath();
        ctx.arc(ox, oy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    /* ---------- STATE 1: NOCTURNE HARP STRINGS + WET WINDOW RAIN (draw.ts + upper.ts) ---------- */
    if (wNocturne > 0.04) {
      // Soft window bokeh lights
      for (const b of bokehs) {
        const bx = b.x * w + Math.sin(t * 0.09 + b.phase) * 22 + mx * 0.35;
        const by = b.y * h + Math.cos(t * 0.07 + b.phase) * 16 + my * 0.25;
        const br = b.r * Math.min(w, h);
        const col = b.warm ? [246, 198, 132] : PAL.nocturne.caustic;
        const g = ctx.createRadialGradient(bx, by, br * 0.1, bx, by, br);
        g.addColorStop(0, rgba(col, 0.12 * wNocturne));
        g.addColorStop(0.72, rgba(col, 0.05 * wNocturne));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }

      // Vibrating vertical Nocturne strings converging gently upward
      ctx.save();
      for (let k = 0; k < 11; k++) {
        const u = (k + 0.5) / 11;
        const xb = w * (0.06 + 0.88 * u);
        const xt = w * 0.5 + (xb - w * 0.5) * 0.66;
        const energy = Math.pow(0.5 + 0.5 * Math.sin(t * 0.7 + k * 1.45), 3);
        const sway = Math.sin(t * 14 + k * 2.1) * 3.5 * energy;
        ctx.strokeStyle = rgba(k % 3 === 1 ? BRASS : PAL.nocturne.detail, (0.06 + 0.22 * energy) * wNocturne);
        ctx.lineWidth = 0.75 + 0.7 * energy;
        ctx.beginPath();
        ctx.moveTo(xt, 0);
        ctx.quadraticCurveTo((xt + xb) / 2 + sway, h * 0.52, xb, h);
        ctx.stroke();
      }
      ctx.restore();

      // Long backlit rain streaks
      ctx.strokeStyle = rgba(PAL.nocturne.caustic, 0.17 * wNocturne);
      ctx.lineWidth = 0.9;
      for (let i = 0; i < 22; i++) {
        const spd = h * (0.24 + 0.2 * h1(i + 3));
        const len = 34 + 54 * h1(i + 11);
        const ry = ((t * spd + h1(i + 5) * h * 1.3) % (h * 1.3)) - h * 0.15;
        const rx = h1(i) * w * 1.06 + ry * 0.08;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - len * 0.08, ry - len);
        ctx.stroke();
      }
    }

    /* ---------- STATE 2: HEARTH HEAT BED + CURLING SMOKE THREADS (fieldShader.ts + upper.ts) ---------- */
    if (wHearth > 0.04) {
      // Breathing low bed of deep ember fire heat rising from bottom
      const bed = ctx.createRadialGradient(w * 0.5, h * 1.04, 12, w * 0.5, h * 1.04, Math.max(w * 0.68, 460) * breathe);
      bed.addColorStop(0, rgba(PAL.hearth.mid, 0.44 * wHearth));
      bed.addColorStop(0.45, rgba(PAL.hearth.canopy, 0.26 * wHearth));
      bed.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bed;
      ctx.fillRect(0, 0, w, h);

      // Curling translucent smoke threads drifting upward
      ctx.strokeStyle = rgba(PAL.hearth.detail, 0.12 * wHearth);
      ctx.lineWidth = 1.15;
      for (let k = 0; k < 5; k++) {
        const x0 = w * (0.28 + 0.11 * k);
        ctx.beginPath();
        for (let j = 0; j <= 28; j++) {
          const f = j / 28;
          const sy = h * (1.0 - f * 0.88);
          const sx = x0 + Math.sin(f * 6.5 + t * 0.42 + k * 1.9) * (10 + 44 * f * f);
          if (j === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }
    }

    /* ---------- SHARED LUMINOUS MOTES (Starlight -> Rain glint -> Rising Hearth Embers) ---------- */
    for (const m of motes) {
      const riseSpeed = lerp(0.004, -0.028, wHearth);
      const py = (((m.y + t * riseSpeed * m.speed) % 1) + 1) % 1 * h;
      const px = m.x * w + Math.sin(t * 0.42 + m.phase) * (12 + 8 * wHearth) + mx * 0.25;
      const alpha = (0.14 + 0.24 * (0.5 + 0.5 * Math.sin(t * 0.9 + m.phase))) * (0.85 + 0.35 * wHearth);
      const col = wHearth > 0.45 ? (m.phase < 2.4 ? PAL.hearth.caustic : BRASS) : m.phase < 1.8 ? BRASS : curCaustic;
      ctx.fillStyle = rgba(col, alpha);
      ctx.beginPath();
      ctx.arc(px, py, m.size * (1 + 0.25 * wHearth), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function loop(now) {
    if (document.hidden || reducedQuery.matches) return;
    if (now - last >= 30) {
      draw(now / 1000);
      last = now;
    }
    raf = requestAnimationFrame(loop);
  }

  function refresh() {
    cancelAnimationFrame(raf);
    draw(reducedQuery.matches ? 0 : performance.now() / 1000);
    if (!document.hidden && !reducedQuery.matches) {
      raf = requestAnimationFrame(loop);
    }
  }

  new ResizeObserver(resize).observe(canvas);
  document.addEventListener('visibilitychange', refresh);
  reducedQuery.addEventListener('change', refresh);
  resize();

  return refresh;
}

/* ----------------------------------------------------------- 2. Sound Orb (LensLightCanvas) */

export function mountOrbLens(canvas, getState, reducedQuery) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const RADII = [0.185, 0.295, 0.4];
  const SPIN = [0.46, -0.34, 0.22];
  const SHAPE = [[3, 5], [4, 6], [5, 7]];
  const STEPS = 112;

  let size = 280;
  let phase = 0;
  let level = 0;
  let lastTime = performance.now();
  let raf = 0;
  let visible = true;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    size = canvas.clientWidth || 280;
    canvas.width = Math.max(1, Math.round(size * dpr));
    canvas.height = Math.max(1, Math.round(size * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    render(0);
  }

  function traceRing(k, c) {
    const base = RADII[k] * size;
    const swing = 0.02 + 0.058 * level;
    const ph = phase * SPIN[k];
    const breathe = 1 + 0.022 * Math.sin(phase * 0.55 - k * 0.7) * (0.35 + 0.65 * level);
    const [n, m] = SHAPE[k];

    ctx.beginPath();
    for (let i = 0; i <= STEPS; i++) {
      const th = (i / STEPS) * Math.PI * 2;
      const r = base * breathe * (1 + swing * Math.sin(n * th + ph) + swing * 0.5 * Math.sin(m * th - ph * 1.3 + k));
      const x = c + Math.cos(th) * r;
      const y = c + Math.sin(th) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function render(dt) {
    const { playing } = getState();
    const targetLevel = playing ? 1 : 0;
    level += (targetLevel - level) * Math.min(1, dt * 3.0);
    if (!reducedQuery.matches) {
      phase += dt * (playing ? 1.05 : 0.24);
    }

    const c = size / 2;
    const pal = PAL.delta;
    ctx.clearRect(0, 0, size, size);

    // Optical edge vignette
    const depth = ctx.createRadialGradient(c, c, 0, c, c, c);
    depth.addColorStop(0, 'rgba(0,0,0,0)');
    depth.addColorStop(0.66, 'rgba(0,0,0,0.08)');
    depth.addColorStop(0.9, 'rgba(0,0,0,0.34)');
    depth.addColorStop(1, 'rgba(0,0,0,0.58)');
    ctx.fillStyle = depth;
    ctx.beginPath();
    ctx.arc(c, c, c, 0, Math.PI * 2);
    ctx.fill();

    // Violet bounce light at lower-left + warm brass heart
    const poolAlpha = 0.56 + 0.44 * level;
    const pool = ctx.createRadialGradient(size * 0.3, size * 0.76, 2, size * 0.3, size * 0.76, size * 0.44);
    pool.addColorStop(0, rgba(pal.caustic, 0.32 * poolAlpha));
    pool.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fill();

    const heart = ctx.createRadialGradient(c, c, 0, c, c, size * 0.2);
    heart.addColorStop(0, rgba(BRASS, 0.24 * poolAlpha));
    heart.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = heart;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Three glowing harmonograph rings
    const rings = [
      { k: 2, rgb: pal.detail, lineAlpha: 0.52, glowAlpha: 0.36, width: 1.05, blur: 10 },
      { k: 1, rgb: BRASS, lineAlpha: 0.96, glowAlpha: 0.62, width: 1.65, blur: 7 },
      { k: 0, rgb: pal.caustic, lineAlpha: 0.68, glowAlpha: 0.46, width: 1.05, blur: 6 },
    ];

    const glowFactor = 0.36 + 0.52 * level;
    const lineFactor = 0.54 + 0.46 * level;

    for (const r of rings) {
      ctx.save();
      traceRing(r.k, c);
      ctx.globalCompositeOperation = 'lighter';
      ctx.shadowColor = rgba(r.rgb, r.glowAlpha * glowFactor);
      ctx.shadowBlur = r.blur;
      ctx.strokeStyle = rgba(r.rgb, r.glowAlpha * glowFactor);
      ctx.lineWidth = r.width * 2.8;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      traceRing(r.k, c);
      ctx.strokeStyle = rgba(r.rgb, r.lineAlpha * lineFactor);
      ctx.lineWidth = r.width;
      ctx.stroke();
      ctx.restore();
    }

    // Specular glass rim
    ctx.strokeStyle = rgba(pal.detail, 0.14);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(c, c, c - 0.8, 0, Math.PI * 2);
    ctx.stroke();

    const keyGrad = ctx.createLinearGradient(size * 0.42, 0, size, size * 0.58);
    keyGrad.addColorStop(0, rgba(pal.detail, 0));
    keyGrad.addColorStop(0.5, rgba(pal.detail, 0.88));
    keyGrad.addColorStop(1, rgba(pal.detail, 0));
    ctx.save();
    ctx.strokeStyle = keyGrad;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(c, c, c - 1, -Math.PI * 0.62, Math.PI * 0.08);
    ctx.stroke();

    const bounceGrad = ctx.createLinearGradient(0, size * 0.55, size * 0.55, size);
    bounceGrad.addColorStop(0, rgba(pal.caustic, 0));
    bounceGrad.addColorStop(0.5, rgba(pal.caustic, 0.58 * poolAlpha));
    bounceGrad.addColorStop(1, rgba(pal.caustic, 0));
    ctx.strokeStyle = bounceGrad;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(c, c, c - 1.2, Math.PI * 0.52, Math.PI * 0.98);
    ctx.stroke();
    ctx.restore();
  }

  function loop(now) {
    if (!visible || document.hidden || reducedQuery.matches) return;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    render(dt);
    raf = requestAnimationFrame(loop);
  }

  function refresh() {
    cancelAnimationFrame(raf);
    lastTime = performance.now();
    render(0.016);
    if (visible && !document.hidden && !reducedQuery.matches) {
      raf = requestAnimationFrame(loop);
    }
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(canvas);
  document.addEventListener('visibilitychange', refresh);
  reducedQuery.addEventListener('change', refresh);
  resize();

  return refresh;
}

/* ----------------------------------------------------------- 3. Sound Ribbon */

export function mountSoundRibbon(canvas, getState, reducedQuery) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  let w = 0;
  let h = 0;
  let phase = 0;
  let level = 0;
  let last = performance.now();
  let raf = 0;
  let visible = true;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(0);
  }

  function draw(dt) {
    const { playing } = getState();
    const target = playing ? 1 : 0;
    level += (target - level) * Math.min(1, dt * 2.5);
    if (!reducedQuery.matches) {
      phase += dt * (playing ? 1.2 : 0.34);
    }

    ctx.clearRect(0, 0, w, h);
    const mid = h / 2;
    const band = Math.max(14, h - 22);
    const strands = [
      { k: 0, rgb: PAL.delta.caustic, width: 0.85, alpha: 0.38 },
      { k: 1, rgb: PAL.delta.caustic, width: 1.05, alpha: 0.56 },
      { k: 2, rgb: BRASS, width: 1.6, alpha: 0.95 },
      { k: 3, rgb: PAL.delta.caustic, width: 1.05, alpha: 0.56 },
      { k: 4, rgb: PAL.delta.caustic, width: 0.85, alpha: 0.38 },
    ];

    const step = 8;
    const lineMult = 0.52 + 0.48 * level;
    for (const s of strands) {
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      const a = s.alpha * lineMult;
      grad.addColorStop(0, rgba(s.rgb, 0));
      grad.addColorStop(0.18, rgba(s.rgb, a * 0.65));
      grad.addColorStop(0.5, rgba(s.rgb, a));
      grad.addColorStop(0.82, rgba(s.rgb, a * 0.65));
      grad.addColorStop(1, rgba(s.rgb, 0));

      const spread = (s.k - 2) * (2.1 + 2.2 * level);
      const amp = band * (0.11 + 0.17 * level);
      ctx.beginPath();
      for (let x = 0; x <= w + step; x += step) {
        const u = Math.min(1, x / Math.max(1, w));
        const env = Math.sin(Math.PI * u);
        const wave =
          Math.sin(u * Math.PI * 2 * 1.15 + phase + s.k * 0.35) +
          0.42 * Math.sin(u * Math.PI * 2 * 2.5 - phase * 0.7 + s.k * 0.6) +
          0.18 * Math.sin(u * Math.PI * 2 * 4.2 + phase * 1.25);
        const y = mid + spread * env + wave * amp * env;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = grad;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  function loop(now) {
    if (!visible || document.hidden || reducedQuery.matches) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    draw(dt);
    raf = requestAnimationFrame(loop);
  }

  function refresh() {
    cancelAnimationFrame(raf);
    last = performance.now();
    draw(0.016);
    if (visible && !document.hidden && !reducedQuery.matches) {
      raf = requestAnimationFrame(loop);
    }
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(canvas);
  document.addEventListener('visibilitychange', refresh);
  reducedQuery.addEventListener('change', refresh);
  resize();

  return refresh;
}

/* ----------------------------------------------------------- 4. Oscilloscope */

export function mountOscilloscope(canvas, getBandSpec, reducedQuery) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  let w = 260;
  let h = 70;
  let offset = 0;
  let last = performance.now();
  let raf = 0;
  let visible = false;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth || 260;
    h = canvas.clientHeight || 70;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(0);
  }

  function drawWave(cycles, amp, phaseOffset, stroke, width) {
    const mid = h / 2;
    ctx.beginPath();
    const steps = 140;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = u * w;
      const y = mid + Math.sin(u * Math.PI * 2 * cycles + offset + phaseOffset) * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  function draw(dt) {
    const spec = getBandSpec();
    if (!reducedQuery.matches) {
      offset += (dt * Math.PI * 2) / spec.seconds;
    }
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(226, 218, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    drawWave(spec.ghost, spec.amplitude * 0.45, Math.PI / 3, 'rgba(196, 184, 255, 0.28)', 1.2);
    drawWave(spec.cycles, spec.amplitude, 0, '#D4B574', 2.2);
  }

  function loop(now) {
    if (!visible || document.hidden || reducedQuery.matches) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    draw(dt);
    raf = requestAnimationFrame(loop);
  }

  function refresh() {
    cancelAnimationFrame(raf);
    last = performance.now();
    draw(0);
    if (visible && !document.hidden && !reducedQuery.matches) {
      raf = requestAnimationFrame(loop);
    }
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(canvas);
  document.addEventListener('visibilitychange', refresh);
  reducedQuery.addEventListener('change', refresh);
  resize();

  return refresh;
}
