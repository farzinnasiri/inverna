/* Inverna live atmosphere & instruments — ported from fieldShader.ts, upper.ts, LensLightCanvas.tsx & RibbonCanvas.tsx */

const SCENES = {
  waves: {
    canopy: [16, 76, 94],
    mid: [38, 134, 148],
    horizon: [20, 62, 86],
    caustic: [148, 228, 232],
    detail: [216, 248, 248],
    shape: [[2, 5], [3, 4], [5, 6]],
  },
  rain: {
    canopy: [28, 66, 126],
    mid: [56, 108, 178],
    horizon: [22, 46, 92],
    caustic: [168, 210, 252],
    detail: [220, 238, 255],
    shape: [[3, 5], [4, 6], [5, 7]],
  },
  hearth: {
    canopy: [108, 42, 22],
    mid: [196, 94, 38],
    horizon: [134, 52, 24],
    caustic: [248, 198, 132],
    detail: [255, 232, 192],
    shape: [[3, 4], [5, 3], [4, 7]],
  },
  nocturne: {
    canopy: [48, 36, 106],
    mid: [94, 68, 158],
    horizon: [68, 44, 112],
    caustic: [228, 204, 166],
    detail: [246, 234, 216],
  },
};

const BRASS = [207, 175, 110];
const rgba = (rgb, a) => `rgba(${rgb[0] | 0}, ${rgb[1] | 0}, ${rgb[2] | 0}, ${Math.max(0, Math.min(1, a))})`;
const lerp = (a, b, t) => a + (b - a) * t;
const lerpRgb = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const h1 = (n) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/* ----------------------------------------------------------- 1. Continuous Full-Viewport Living Sky */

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

  let curCanopy = [...SCENES.waves.canopy];
  let curMid = [...SCENES.waves.mid];
  let curCaustic = [...SCENES.waves.caustic];
  let curDetail = [...SCENES.waves.detail];

  // Bokeh lights for Theta rain (matching fieldShader.ts sRain, index 5 is warm streetlamp amber)
  const bokehs = Array.from({ length: 8 }, (_, i) => ({
    x: (0.14 + i * 0.37) % 1,
    y: 0.12 + ((i * 0.61) % 0.78),
    r: 0.055 + 0.055 * ((i * 0.73) % 1),
    phase: i * 1.7,
    warm: i === 5 || i === 2,
  }));

  // Ambient motes / sparks
  const motes = Array.from({ length: 56 }, (_, i) => ({
    x: h1(i + 1),
    y: h1(i + 19),
    speed: 0.35 + h1(i + 37) * 0.85,
    size: 0.7 + h1(i + 53) * 1.6,
    phase: h1(i + 71) * Math.PI * 2,
  }));

  window.addEventListener(
    'pointermove',
    (e) => {
      if (reducedQuery.matches) return;
      tx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 26;
      ty = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 18;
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
    draw(performance.now() / 1000, 1);
  }

  function draw(t, blend = 0.05) {
    const { scene, playing, scrollFrac } = getState();
    const base = SCENES[scene] || SCENES.waves;
    const noc = SCENES.nocturne;

    // Smoothly blend hero scene toward Nocturne violet-indigo in the mid-page, then warm back gently at the close
    const midMix = Math.sin(Math.min(1, scrollFrac * 1.25) * Math.PI) * 0.52;
    const targetCanopy = lerpRgb(base.canopy, noc.canopy, midMix);
    const targetMid = lerpRgb(base.mid, noc.mid, midMix);
    const targetCaustic = lerpRgb(base.caustic, noc.caustic, midMix);
    const targetDetail = lerpRgb(base.detail, noc.detail, midMix);

    curCanopy = lerpRgb(curCanopy, targetCanopy, blend);
    curMid = lerpRgb(curMid, targetMid, blend);
    curCaustic = lerpRgb(curCaustic, targetCaustic, blend);
    curDetail = lerpRgb(curDetail, targetDetail, blend);

    mx += (tx - mx) * 0.04;
    my += (ty - my) * 0.04;

    // Deep luminous twilight base (never dead flat #000 void!)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#040710');
    bgGrad.addColorStop(0.55, '#050811');
    bgGrad.addColorStop(1, '#03050a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const heroWeight = Math.max(0.18, 1 - scrollFrac * 1.4);
    const boost = playing ? 1.26 : 1.0;
    const breathe = 1 + 0.045 * Math.sin(t * 0.62);

    // 1. Primary atmospheric bloom (moves softly with scroll + cursor)
    const cx = w * 0.72 + mx * 0.7;
    const cy = h * (0.42 - scrollFrac * 0.16) + my * 0.6;
    const rMain = Math.max(w, h) * 0.62 * breathe;
    const g1 = ctx.createRadialGradient(cx, cy, 12, cx, cy, rMain);
    g1.addColorStop(0, rgba(curMid, 0.34 * boost));
    g1.addColorStop(0.42, rgba(curCanopy, 0.24 * boost));
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    // 2. Secondary horizon / canopy counterbalance light (upper-left & lower-center)
    const g2 = ctx.createRadialGradient(w * 0.18 - mx * 0.4, h * 0.16, 0, w * 0.18, h * 0.16, Math.max(w, h) * 0.56);
    g2.addColorStop(0, rgba(curCanopy, 0.3));
    g2.addColorStop(0.55, rgba(curCanopy, 0.09));
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);

    // Warm antique-brass lantern glow on the lower horizon as you scroll toward Games & Close
    const warmLow = 0.08 + scrollFrac * 0.14;
    const g3 = ctx.createRadialGradient(w * 0.5, h * 1.05, 0, w * 0.5, h * 1.05, Math.max(w * 0.65, 420));
    g3.addColorStop(0, rgba(scene === 'hearth' ? curMid : BRASS, warmLow));
    g3.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g3;
    ctx.fillRect(0, 0, w, h);

    // 3. Scene-specific physical light structures (from upper.ts & fieldShader.ts)
    if (scene === 'waves' && heroWeight > 0.22) {
      // Glowing pale moon + drifting cloud veils + moonlight shimmer bands
      const moonX = w * 0.72 + mx * 0.35;
      const moonY = h * 0.19 + my * 0.25;
      const mr = Math.min(w, h) * 0.032;
      const halo = ctx.createRadialGradient(moonX, moonY, mr * 0.4, moonX, moonY, mr * 6.5);
      halo.addColorStop(0, rgba(curDetail, 0.22 * heroWeight));
      halo.addColorStop(0.35, rgba(curCaustic, 0.09 * heroWeight));
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(moonX, moonY, mr * 6.5, 0, Math.PI * 2);
      ctx.fill();

      // Subtle perspective moonlight water reflections in lower half
      ctx.save();
      for (let i = 0; i < 9; i++) {
        const z = (i + 1) / 10;
        const wy = h * (0.56 + z * 0.4);
        const span = w * (0.08 + z * 0.28);
        const shimmer = 0.5 + 0.5 * Math.sin(t * 0.7 - i * 0.85);
        const grad = ctx.createLinearGradient(moonX - span, wy, moonX + span, wy);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(0.5, rgba(curCaustic, (0.05 + 0.07 * shimmer) * heroWeight));
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1 + z * 1.4;
        ctx.beginPath();
        ctx.moveTo(moonX - span, wy);
        ctx.lineTo(moonX + span, wy);
        ctx.stroke();
      }
      ctx.restore();
    } else if (scene === 'rain') {
      // Out-of-focus wet window bokeh lights + angled backlit rain streaks
      for (const b of bokehs) {
        const bx = (b.x * w) + Math.sin(t * 0.08 + b.phase) * 24 + mx * 0.4;
        const by = (b.y * h) + Math.cos(t * 0.06 + b.phase) * 18 + my * 0.3;
        const br = b.r * Math.min(w, h);
        const col = b.warm ? [248, 198, 132] : curCaustic;
        const g = ctx.createRadialGradient(bx, by, br * 0.1, bx, by, br);
        g.addColorStop(0, rgba(col, 0.11 * heroWeight));
        g.addColorStop(0.75, rgba(col, 0.055 * heroWeight));
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = rgba(curDetail, 0.16 * heroWeight);
      ctx.lineWidth = 0.9;
      for (let i = 0; i < 24; i++) {
        const spd = h * (0.24 + 0.2 * h1(i + 3));
        const len = 34 + 54 * h1(i + 11);
        const ry = ((t * spd + h1(i + 5) * h * 1.3) % (h * 1.3)) - h * 0.15;
        const rx = h1(i) * w * 1.06 + ry * 0.08;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - len * 0.08, ry - len);
        ctx.stroke();
      }
    } else if (scene === 'hearth') {
      // Warm breathing ember bed + curling translucent smoke threads
      const bed = ctx.createRadialGradient(w * 0.55, h * 0.96, 10, w * 0.55, h * 0.96, Math.max(w * 0.6, 420) * breathe);
      bed.addColorStop(0, rgba(curMid, 0.36 * heroWeight));
      bed.addColorStop(0.5, rgba(curCanopy, 0.18 * heroWeight));
      bed.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bed;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = rgba(curDetail, 0.09 * heroWeight);
      ctx.lineWidth = 1.1;
      for (let k = 0; k < 4; k++) {
        const x0 = w * (0.56 + 0.08 * k);
        ctx.beginPath();
        for (let j = 0; j <= 24; j++) {
          const f = j / 24;
          const sy = h * (0.95 - f * 0.85);
          const sx = x0 + Math.sin(f * 6.5 + t * 0.35 + k * 2) * (10 + 36 * f * f);
          if (j === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }
    }

    // 4. Nocturne faint luminous harp strings emerging smoothly in the Science mid-section
    if (midMix > 0.08) {
      ctx.save();
      const strAlpha = midMix * 0.16;
      for (let k = 0; k < 9; k++) {
        const u = (k + 1) / 10;
        const xb = w * (0.08 + 0.84 * u);
        const xt = w * 0.5 + (xb - w * 0.5) * 0.72;
        const hum = Math.sin(t * 1.4 + k * 1.7) * 2.5 * midMix;
        ctx.strokeStyle = rgba(k % 3 === 1 ? BRASS : curDetail, strAlpha * (0.55 + 0.45 * Math.sin(t * 0.8 + k)));
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(xt, 0);
        ctx.quadraticCurveTo((xt + xb) / 2 + hum, h * 0.5, xb, h);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Delicate drifting light motes across the whole viewport
    for (const m of motes) {
      const dir = scene === 'hearth' ? -0.024 : 0.005;
      const py = (((m.y + t * dir * m.speed) % 1) + 1) % 1 * h;
      const px = m.x * w + Math.sin(t * 0.35 + m.phase) * 14 + mx * 0.25;
      const alpha = 0.12 + 0.22 * (0.5 + 0.5 * Math.sin(t * 0.85 + m.phase));
      ctx.fillStyle = rgba(m.phase < 1.8 ? BRASS : curCaustic, alpha);
      ctx.beginPath();
      ctx.arc(px, py, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function loop(now) {
    if (document.hidden || reducedQuery.matches) return;
    if (now - last >= 30) {
      draw(now / 1000, 0.055);
      last = now;
    }
    raf = requestAnimationFrame(loop);
  }

  function refresh() {
    cancelAnimationFrame(raf);
    draw(reducedQuery.matches ? 0 : performance.now() / 1000, 0.22);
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

  const RADII = [0.185, 0.295, 0.40];
  const SPIN = [0.48, -0.36, 0.24];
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

  function traceRing(k, pair, c) {
    const base = RADII[k] * size;
    const swing = 0.02 + 0.058 * level;
    const ph = phase * SPIN[k];
    const breathe = 1 + 0.022 * Math.sin(phase * 0.55 - k * 0.7) * (0.35 + 0.65 * level);
    const [n, m] = pair[k];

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
    const { scene, playing } = getState();
    const pal = SCENES[scene] || SCENES.waves;
    const targetLevel = playing ? 1 : 0;
    level += (targetLevel - level) * Math.min(1, dt * 3.0);
    if (!reducedQuery.matches) {
      // Gentle living drift even at rest, fuller motion when playing
      phase += dt * (playing ? 1.05 : 0.22);
    }

    const c = size / 2;
    ctx.clearRect(0, 0, size, size);

    // 1. Glass optical depth vignette
    const depth = ctx.createRadialGradient(c, c, 0, c, c, c);
    depth.addColorStop(0, 'rgba(0,0,0,0)');
    depth.addColorStop(0.66, 'rgba(0,0,0,0.08)');
    depth.addColorStop(0.9, 'rgba(0,0,0,0.34)');
    depth.addColorStop(1, 'rgba(0,0,0,0.56)');
    ctx.fillStyle = depth;
    ctx.beginPath();
    ctx.arc(c, c, c, 0, Math.PI * 2);
    ctx.fill();

    // 2. Scene colour pooling low on lower-left wall + warm brass heart glow
    const poolAlpha = 0.55 + 0.45 * level;
    const pool = ctx.createRadialGradient(size * 0.3, size * 0.76, 2, size * 0.3, size * 0.76, size * 0.42);
    pool.addColorStop(0, rgba(pal.caustic, 0.3 * poolAlpha));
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

    // 3. Three double-pass glowing harmonograph rings
    const rings = [
      { k: 2, rgb: pal.detail, lineAlpha: 0.52, glowAlpha: 0.36, width: 1.05, blur: 10 },
      { k: 1, rgb: BRASS, lineAlpha: 0.96, glowAlpha: 0.62, width: 1.65, blur: 7 },
      { k: 0, rgb: pal.detail, lineAlpha: 0.64, glowAlpha: 0.42, width: 1.05, blur: 6 },
    ];

    const glowFactor = 0.34 + 0.54 * level;
    const lineFactor = 0.52 + 0.48 * level;

    for (const r of rings) {
      ctx.save();
      traceRing(r.k, pal.shape, c);
      ctx.globalCompositeOperation = 'lighter';
      ctx.shadowColor = rgba(r.rgb, r.glowAlpha * glowFactor);
      ctx.shadowBlur = r.blur;
      ctx.strokeStyle = rgba(r.rgb, r.glowAlpha * glowFactor);
      ctx.lineWidth = r.width * 2.8;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      traceRing(r.k, pal.shape, c);
      ctx.strokeStyle = rgba(r.rgb, r.lineAlpha * lineFactor);
      ctx.lineWidth = r.width;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Specular rim: full faint edge + crisp key arc at 1:30 + scene bounce at 7:30
    ctx.strokeStyle = rgba(pal.detail, 0.14);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(c, c, c - 0.8, 0, Math.PI * 2);
    ctx.stroke();

    const keyGrad = ctx.createLinearGradient(size * 0.42, 0, size, size * 0.58);
    keyGrad.addColorStop(0, rgba(pal.detail, 0));
    keyGrad.addColorStop(0.5, rgba(pal.detail, 0.85));
    keyGrad.addColorStop(1, rgba(pal.detail, 0));
    ctx.save();
    ctx.strokeStyle = keyGrad;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(c, c, c - 1, -Math.PI * 0.62, Math.PI * 0.08);
    ctx.stroke();

    ctx.strokeStyle = rgba(pal.detail, 0.18);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(c, c, c - size * 0.036, -Math.PI * 0.52, -Math.PI * 0.12);
    ctx.stroke();

    const bounceGrad = ctx.createLinearGradient(0, size * 0.55, size * 0.55, size);
    bounceGrad.addColorStop(0, rgba(pal.caustic, 0));
    bounceGrad.addColorStop(0.5, rgba(pal.caustic, 0.55 * poolAlpha));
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
    const { scene, playing } = getState();
    const pal = SCENES[scene] || SCENES.waves;
    const target = playing ? 1 : 0;
    level += (target - level) * Math.min(1, dt * 2.5);
    if (!reducedQuery.matches) {
      phase += dt * (playing ? 1.2 : 0.34);
    }

    ctx.clearRect(0, 0, w, h);
    const mid = h / 2;
    const band = Math.max(14, h - 22);

    const strands = [
      { k: 0, rgb: pal.caustic, width: 0.85, alpha: 0.36 },
      { k: 1, rgb: pal.caustic, width: 1.05, alpha: 0.56 },
      { k: 2, rgb: BRASS, width: 1.6, alpha: 0.96 },
      { k: 3, rgb: pal.caustic, width: 1.05, alpha: 0.56 },
      { k: 4, rgb: pal.caustic, width: 0.85, alpha: 0.36 },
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

    ctx.strokeStyle = 'rgba(230, 236, 248, 0.09)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    drawWave(spec.ghost, spec.amplitude * 0.45, Math.PI / 3, 'rgba(178, 187, 201, 0.25)', 1.2);
    drawWave(spec.cycles, spec.amplitude, 0, '#CFAF6E', 2.2);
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

/* ----------------------------------------------------------- 5. Dynamic Island Breath Field (with lens rays & particle attraction) */

export function mountBreathField(canvas, getState, onTileLift, reducedQuery) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const motes = Array.from({ length: 28 }, (_, i) => ({
    bx: h1(i + 11),
    by: 0.2 + 0.72 * h1(i + 29),
    x: h1(i + 11),
    y: 0.2 + 0.72 * h1(i + 29),
    size: 0.9 + h1(i + 47) * 1.4,
    phase: h1(i + 61) * Math.PI * 2,
  }));

  let w = 0;
  let h = 0;
  let raf = 0;
  let visible = false;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(performance.now());
  }

  function draw(now) {
    const st = getState();
    const pal = SCENES[st.scene] || SCENES.waves;
    const ox = w / 2;
    const oy = 56;

    ctx.clearRect(0, 0, w, h);

    // 1. Atmospheric canopy + occasional upward beckon pulse
    const idlePulse = reducedQuery.matches ? 0.5 : 0.5 + 0.5 * Math.sin(now * 0.0016);
    const canopy = ctx.createRadialGradient(ox, oy, 8, ox, oy, Math.max(w * 0.75, 260));
    canopy.addColorStop(0, rgba(pal.mid, 0.34 + 0.1 * idlePulse));
    canopy.addColorStop(0.52, rgba(pal.canopy, 0.14));
    canopy.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = canopy;
    ctx.fillRect(0, 0, w, h);

    if (st.stage === 'idle' && st.waveStart === 0 && !reducedQuery.matches) {
      const cycle = (now % 5800) / 5800;
      if (cycle < 0.44) {
        const p = cycle / 0.44;
        const by = lerp(h * 0.88, oy + 4, 1 - Math.pow(1 - p, 2));
        const ba = Math.sin(Math.PI * p) * 0.26;
        const beckon = ctx.createRadialGradient(ox, by, 4, ox, by, 96);
        beckon.addColorStop(0, rgba(BRASS, ba));
        beckon.addColorStop(0.55, rgba(pal.caustic, ba * 0.55));
        beckon.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = beckon;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // 2. Motes physically drawn toward the Dynamic Island while breathing in!
    const pullForce = st.charge;
    for (const m of motes) {
      const targetX = pullForce > 0.02 ? lerp(m.bx, 0.5, pullForce * 0.58) : m.bx;
      const targetY = pullForce > 0.02 ? lerp(m.by, 0.16, pullForce * 0.62) : m.by;
      m.x += (targetX - m.x) * 0.06;
      m.y += (targetY - m.y) * 0.06;
      const px = m.x * w + Math.sin(now * 0.001 + m.phase) * (5 * (1 - pullForce * 0.6));
      const py = m.y * h + Math.cos(now * 0.0008 + m.phase) * 4;
      const alpha = (0.18 + 0.35 * pullForce) * (0.65 + 0.35 * Math.sin(now * 0.002 + m.phase));
      ctx.fillStyle = rgba(pullForce > 0.4 ? BRASS : pal.caustic, alpha);
      ctx.beginPath();
      ctx.arc(px, py, m.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Gathering breath light + anamorphic horizontal lens streak + soft rays (from fieldShader.ts breathLight!)
    if (st.charge > 0.005) {
      const ch = st.charge;
      const beat = st.beat || 0;
      const rad = 52 + ch * 140 + beat * 26;
      const gather = ctx.createRadialGradient(ox, oy + 4, 2, ox, oy + 4, rad);
      gather.addColorStop(0, rgba([255, 250, 236], Math.min(0.95, 0.42 + ch * 0.52 + beat * 0.2)));
      gather.addColorStop(0.28, rgba(BRASS, 0.44 * ch + 0.16 * beat));
      gather.addColorStop(0.64, rgba(pal.caustic, 0.22 * ch));
      gather.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gather;
      ctx.fillRect(0, 0, w, h);

      // Thin horizontal anamorphic lens streak once charge builds
      if (ch > 0.25) {
        const shine = (ch - 0.25) / 0.75;
        const streakW = 70 + 170 * shine + beat * 35;
        const streak = ctx.createLinearGradient(ox - streakW, oy + 4, ox + streakW, oy + 4);
        streak.addColorStop(0, 'rgba(255,248,230,0)');
        streak.addColorStop(0.5, rgba([255, 248, 232], (0.38 + 0.22 * beat) * shine));
        streak.addColorStop(1, 'rgba(255,248,230,0)');
        ctx.fillStyle = streak;
        ctx.fillRect(ox - streakW, oy + 2.5, streakW * 2, 3);
      }
    }

    // 4. Two-crest expanding exhale ring wave
    if (st.waveStart > 0) {
      const dur = reducedQuery.matches ? 600 : 2300;
      const u = (now - st.waveStart) / dur;
      if (u >= 0 && u < 1) {
        const easeU = 1 - Math.pow(1 - u, 2.2);
        const maxR = Math.hypot(w * 0.64, h);
        const radius = easeU * maxR;
        const fade = Math.sin(Math.PI * Math.min(1, u * 1.15)) * (1 - u * 0.42) * st.waveStrength;

        const band = ctx.createRadialGradient(ox, oy, Math.max(0, radius - 52), ox, oy, radius + 38);
        band.addColorStop(0, 'rgba(0,0,0,0)');
        band.addColorStop(0.52, rgba(pal.caustic, 0.36 * fade));
        band.addColorStop(0.75, rgba(BRASS, 0.48 * fade));
        band.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = band;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = rgba([255, 246, 224], 0.72 * fade);
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(ox, oy, radius, 0, Math.PI * 2);
        ctx.stroke();

        if (radius > 44) {
          ctx.strokeStyle = rgba(pal.caustic, 0.32 * fade);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(ox, oy, radius - 40, 0, Math.PI * 2);
          ctx.stroke();
        }

        onTileLift(radius, fade, ox, oy);
      } else {
        onTileLift(-1, 0, ox, oy);
      }
    } else {
      onTileLift(-1, 0, ox, oy);
    }
  }

  function loop(now) {
    if (!visible || document.hidden) return;
    draw(now);
    raf = requestAnimationFrame(loop);
  }

  function refresh() {
    cancelAnimationFrame(raf);
    draw(performance.now());
    if (visible && !document.hidden) {
      raf = requestAnimationFrame(loop);
    }
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(canvas);
  document.addEventListener('visibilitychange', refresh);
  resize();

  return refresh;
}
