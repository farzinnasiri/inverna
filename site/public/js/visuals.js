/* Inverna live canvas visuals — faithfully ported from src/ui/rn/sound/ & src/ui/rn/backdrop/ */

const PALETTES = {
  rain: {
    canopy: [30, 70, 122],
    mid: [52, 100, 162],
    caustic: [168, 208, 250],
    detail: [214, 235, 255],
    shape: [[3, 5], [4, 6], [5, 7]],
  },
  waves: {
    canopy: [16, 80, 92],
    mid: [35, 130, 138],
    caustic: [148, 228, 226],
    detail: [208, 247, 245],
    shape: [[2, 5], [3, 4], [5, 6]],
  },
  hearth: {
    canopy: [94, 38, 18],
    mid: [185, 88, 31],
    caustic: [244, 192, 124],
    detail: [255, 229, 184],
    shape: [[3, 4], [5, 3], [4, 7]],
  },
};

const BRASS = [194, 161, 95];

const rgba = (rgb, a) => `rgba(${rgb[0] | 0}, ${rgb[1] | 0}, ${rgb[2] | 0}, ${a})`;
const lerp = (a, b, t) => a + (b - a) * t;
const lerpRgb = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/* ----------------------------------------------------------- 1. Hero Living Backdrop */

export function mountHeroScene(canvas, getState, reducedQuery) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const seeds = Array.from({ length: 48 }, (_, i) => {
    const hash = (s) => {
      const v = Math.sin(i * 43.17 + s) * 43758.5453;
      return v - Math.floor(v);
    };
    return { x: hash(1), y: hash(7), speed: 0.35 + hash(13) * 0.85, phase: hash(29), size: 0.7 + hash(41) * 1.4 };
  });

  let w = 0;
  let h = 0;
  let raf = 0;
  let visible = true;
  let last = 0;
  let curCanopy = [...PALETTES.waves.canopy];
  let curMid = [...PALETTES.waves.mid];
  let curCaustic = [...PALETTES.waves.caustic];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(performance.now() / 1000, 1);
  }

  function draw(t, blendSpeed = 0.06) {
    const { scene, playing } = getState();
    const target = PALETTES[scene] || PALETTES.waves;
    curCanopy = lerpRgb(curCanopy, target.canopy, blendSpeed);
    curMid = lerpRgb(curMid, target.mid, blendSpeed);
    curCaustic = lerpRgb(curCaustic, target.caustic, blendSpeed);

    ctx.clearRect(0, 0, w, h);

    const orbEl = document.getElementById('orb-button');
    const cRect = canvas.getBoundingClientRect();
    let ox = w * 0.72;
    let oy = h * 0.48;
    let or = Math.min(w, h) * 0.25;
    if (orbEl && cRect.width > 0) {
      const oRect = orbEl.getBoundingClientRect();
      ox = oRect.left - cRect.left + oRect.width / 2;
      oy = oRect.top - cRect.top + oRect.height / 2;
      or = oRect.width * 0.5;
    }

    const boost = playing ? 1.2 : 0.92;
    const breath = 1 + 0.04 * Math.sin(t * 0.62);

    // Primary nocturnal pool behind the Sound Orb
    const r1 = Math.max(or * 2.5, 290) * breath;
    const g1 = ctx.createRadialGradient(ox, oy, 8, ox, oy, r1);
    g1.addColorStop(0, rgba(curMid, 0.28 * boost));
    g1.addColorStop(0.42, rgba(curCanopy, 0.16 * boost));
    g1.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    // Subtle upper-left canopy depth
    const g2 = ctx.createRadialGradient(w * 0.18, h * 0.12, 0, w * 0.18, h * 0.12, Math.max(w * 0.52, 320));
    g2.addColorStop(0, rgba(curCanopy, 0.16));
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);

    // Delicate physical particles (rain trails, moonlit motes, hearth sparks)
    for (const p of seeds) {
      const isHearth = scene === 'hearth';
      const isRain = scene === 'rain';
      const driftY = isHearth ? -0.022 : isRain ? 0.032 : 0.004;
      const py = (((p.y + t * driftY * p.speed) % 1) + 1) % 1 * h;
      const px = p.x * w + Math.sin(t * 0.35 + p.phase * 6.28) * (isRain ? 2 : 12);
      const dist = Math.hypot(px - ox, py - oy);
      const proximity = Math.max(0.15, 1 - dist / Math.max(w * 0.72, 420));
      const alpha = (0.08 + 0.22 * p.phase + 0.06 * Math.sin(t * 0.8 + p.phase * 10)) * proximity;

      if (isRain && p.speed > 0.72) {
        ctx.strokeStyle = rgba(curCaustic, alpha * 0.85);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(px, py - 14);
        ctx.lineTo(px, py);
        ctx.stroke();
      } else {
        ctx.fillStyle = rgba(p.phase < 0.22 ? BRASS : curCaustic, alpha);
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function loop(now) {
    if (!visible || document.hidden || reducedQuery.matches) return;
    if (now - last >= 32) {
      draw(now / 1000, 0.06);
      last = now;
    }
    raf = requestAnimationFrame(loop);
  }

  function refresh() {
    cancelAnimationFrame(raf);
    draw(reducedQuery.matches ? 0 : performance.now() / 1000, 0.25);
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

/* ----------------------------------------------------------- 2. Sound Orb (LensLightCanvas) */

export function mountOrbLens(canvas, getState, reducedQuery) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const RADII = [0.185, 0.29, 0.395];
  const SPIN = [0.46, -0.34, 0.22];
  const STEPS = 110;

  let size = 260;
  let phase = 0;
  let level = 0;
  let lastTime = performance.now();
  let raf = 0;
  let visible = true;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    size = canvas.clientWidth || 260;
    canvas.width = Math.max(1, Math.round(size * dpr));
    canvas.height = Math.max(1, Math.round(size * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    render(0);
  }

  function traceRing(k, pair, c) {
    const base = RADII[k] * size;
    const swing = 0.015 + 0.056 * level;
    const ph = phase * SPIN[k];
    const breathe = 1 + 0.02 * Math.sin(phase * 0.5 - k * 0.7) * level;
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
    const pal = PALETTES[scene] || PALETTES.waves;
    const targetLevel = playing ? 1 : 0;
    level += (targetLevel - level) * Math.min(1, dt * 3.2);
    if (playing && !reducedQuery.matches) {
      phase += dt * 0.95;
    }

    const c = size / 2;
    ctx.clearRect(0, 0, size, size);

    // 1. Thick glass darkens toward its outer edge
    const depth = ctx.createRadialGradient(c, c, 0, c, c, c);
    depth.addColorStop(0, 'rgba(0,0,0,0)');
    depth.addColorStop(0.68, 'rgba(0,0,0,0.06)');
    depth.addColorStop(0.9, 'rgba(0,0,0,0.34)');
    depth.addColorStop(1, 'rgba(0,0,0,0.56)');
    ctx.fillStyle = depth;
    ctx.beginPath();
    ctx.arc(c, c, c, 0, Math.PI * 2);
    ctx.fill();

    // 2. Scene colour pooling low on the lower-left inner wall + subtle brass heart
    const poolAlpha = 0.42 + 0.58 * level;
    const pool = ctx.createRadialGradient(size * 0.3, size * 0.76, 2, size * 0.3, size * 0.76, size * 0.38);
    pool.addColorStop(0, rgba(pal.caustic, 0.24 * poolAlpha));
    pool.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fill();

    const heart = ctx.createRadialGradient(c, c, 0, c, c, size * 0.16);
    heart.addColorStop(0, rgba(BRASS, 0.2 * poolAlpha));
    heart.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = heart;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.16, 0, Math.PI * 2);
    ctx.fill();

    // 3. Three closed harmonograph rings (soft additive glow + crisp hairline)
    const rings = [
      { k: 2, rgb: pal.detail, lineAlpha: 0.46, glowAlpha: 0.32, width: 1.0, blur: 9 },
      { k: 1, rgb: BRASS, lineAlpha: 0.94, glowAlpha: 0.56, width: 1.5, blur: 6 },
      { k: 0, rgb: pal.detail, lineAlpha: 0.58, glowAlpha: 0.38, width: 1.0, blur: 5 },
    ];

    const glowFactor = 0.22 + 0.46 * level;
    const lineFactor = 0.38 + 0.62 * level;

    for (const r of rings) {
      ctx.save();
      traceRing(r.k, pal.shape, c);
      ctx.globalCompositeOperation = 'lighter';
      ctx.shadowColor = rgba(r.rgb, r.glowAlpha * glowFactor);
      ctx.shadowBlur = r.blur;
      ctx.strokeStyle = rgba(r.rgb, r.glowAlpha * glowFactor);
      ctx.lineWidth = r.width * 2.6;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      traceRing(r.k, pal.shape, c);
      ctx.strokeStyle = rgba(r.rgb, r.lineAlpha * lineFactor);
      ctx.lineWidth = r.width;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Specular glass rim: faint full hairline + bright key arc at 1:30 + scene bounce at 7:30
    ctx.strokeStyle = rgba(pal.detail, 0.11);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(c, c, c - 0.8, 0, Math.PI * 2);
    ctx.stroke();

    // Key light arc (top-right, ~ -110 deg to +12 deg)
    const keyGrad = ctx.createLinearGradient(size * 0.42, 0, size, size * 0.58);
    keyGrad.addColorStop(0, rgba(pal.detail, 0));
    keyGrad.addColorStop(0.5, rgba(pal.detail, 0.72));
    keyGrad.addColorStop(1, rgba(pal.detail, 0));
    ctx.save();
    ctx.strokeStyle = keyGrad;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(c, c, c - 1, -Math.PI * 0.62, Math.PI * 0.06);
    ctx.stroke();

    // Inner specular reflection
    ctx.strokeStyle = rgba(pal.detail, 0.14);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(c, c, c - size * 0.036, -Math.PI * 0.52, -Math.PI * 0.12);
    ctx.stroke();

    // Opposite scene bounce arc (lower-left)
    const bounceGrad = ctx.createLinearGradient(0, size * 0.55, size * 0.55, size);
    bounceGrad.addColorStop(0, rgba(pal.caustic, 0));
    bounceGrad.addColorStop(0.5, rgba(pal.caustic, 0.48 * poolAlpha));
    bounceGrad.addColorStop(1, rgba(pal.caustic, 0));
    ctx.strokeStyle = bounceGrad;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(c, c, c - 1.2, Math.PI * 0.52, Math.PI * 0.98);
    ctx.stroke();
    ctx.restore();
  }

  function loop(now) {
    if (!visible || document.hidden) return;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    render(dt);
    const { playing } = getState();
    const settling = Math.abs((playing ? 1 : 0) - level) > 0.004;
    if (!reducedQuery.matches && (playing || settling)) {
      raf = requestAnimationFrame(loop);
    } else {
      raf = 0;
    }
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

/* ----------------------------------------------------------- 3. Sound Ribbon (RibbonCanvas) */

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
    const pal = PALETTES[scene] || PALETTES.waves;
    const target = playing ? 1 : 0;
    level += (target - level) * Math.min(1, dt * 2.4);
    if (!reducedQuery.matches) {
      phase += dt * (playing ? 1.15 : 0.24);
    }

    ctx.clearRect(0, 0, w, h);
    const mid = h / 2;
    const pad = 16;
    const band = Math.max(10, h - pad * 2);

    const strands = [
      { k: 0, rgb: pal.caustic, width: 0.8, alpha: 0.34 },
      { k: 1, rgb: pal.caustic, width: 1.0, alpha: 0.52 },
      { k: 2, rgb: BRASS, width: 1.5, alpha: 0.92 },
      { k: 3, rgb: pal.caustic, width: 1.0, alpha: 0.52 },
      { k: 4, rgb: pal.caustic, width: 0.8, alpha: 0.34 },
    ];

    const step = 8;
    const lineMult = 0.46 + 0.54 * level;

    for (const s of strands) {
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      const a = s.alpha * lineMult;
      grad.addColorStop(0, rgba(s.rgb, 0));
      grad.addColorStop(0.18, rgba(s.rgb, a * 0.65));
      grad.addColorStop(0.5, rgba(s.rgb, a));
      grad.addColorStop(0.82, rgba(s.rgb, a * 0.65));
      grad.addColorStop(1, rgba(s.rgb, 0));

      const spread = (s.k - 2) * (1.8 + 2.2 * level);
      const amp = band * (0.09 + 0.17 * level);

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

/* ----------------------------------------------------------- 4. Oscilloscope (Science Pillar 2) */

export function mountOscilloscope(canvas, getBandSpec, reducedQuery) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  let w = 280;
  let h = 68;
  let offset = 0;
  let last = performance.now();
  let raf = 0;
  let visible = false;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth || 280;
    h = canvas.clientHeight || 68;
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
      offset += dt * (Math.PI * 2) / spec.seconds;
    }
    ctx.clearRect(0, 0, w, h);

    // Axis hairline
    ctx.strokeStyle = 'rgba(220, 226, 235, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    drawWave(spec.ghost, spec.amplitude * 0.45, Math.PI / 3, 'rgba(162, 170, 182, 0.22)', 1.2);
    drawWave(spec.cycles, spec.amplitude, 0, '#C2A15F', 2.1);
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

/* ----------------------------------------------------------- 5. Dynamic Island Breath Field */

export function mountBreathField(canvas, getState, onTileLift, reducedQuery) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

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
    const pal = PALETTES[st.scene] || PALETTES.waves;
    const ox = w / 2;
    const oy = 58;

    ctx.clearRect(0, 0, w, h);

    // Subtle ambient twilight canopy at top + occasional beckon pulse rising into the island
    const idlePulse = reducedQuery.matches ? 0.5 : 0.5 + 0.5 * Math.sin(now * 0.0014);
    const canopy = ctx.createRadialGradient(ox, oy, 10, ox, oy, Math.max(w * 0.72, 240));
    canopy.addColorStop(0, rgba(pal.mid, 0.26 + 0.09 * idlePulse));
    canopy.addColorStop(0.55, rgba(pal.canopy, 0.11));
    canopy.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = canopy;
    ctx.fillRect(0, 0, w, h);

    if (st.stage === 'idle' && st.waveStart === 0 && !reducedQuery.matches) {
      const cycle = (now % 6400) / 6400;
      if (cycle < 0.42) {
        const p = cycle / 0.42;
        const by = lerp(h * 0.86, oy + 6, 1 - Math.pow(1 - p, 2));
        const ba = Math.sin(Math.PI * p) * 0.2;
        const beckon = ctx.createRadialGradient(ox, by, 4, ox, by, 92);
        beckon.addColorStop(0, rgba(BRASS, ba));
        beckon.addColorStop(0.6, rgba(pal.caustic, ba * 0.5));
        beckon.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = beckon;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // Gathering light beneath the island during pull & hold
    const charge = st.charge;
    if (charge > 0.005) {
      const beat = st.beat || 0;
      const rad = 46 + charge * 135 + beat * 24;
      const gather = ctx.createRadialGradient(ox, oy + 10, 4, ox, oy + 10, rad);
      gather.addColorStop(0, rgba([255, 246, 224], Math.min(0.88, 0.34 + charge * 0.52 + beat * 0.18)));
      gather.addColorStop(0.32, rgba(BRASS, 0.34 * charge + 0.12 * beat));
      gather.addColorStop(0.68, rgba(pal.caustic, 0.18 * charge));
      gather.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gather;
      ctx.fillRect(0, 0, w, h);
    }

    // Expanding exhale light wave + echo ring
    if (st.waveStart > 0) {
      const dur = reducedQuery.matches ? 600 : 2400;
      const u = (now - st.waveStart) / dur;
      if (u >= 0 && u < 1) {
        const easeU = 1 - Math.pow(1 - u, 2.2);
        const maxR = Math.hypot(w * 0.62, h);
        const radius = easeU * maxR;
        const fade = Math.sin(Math.PI * Math.min(1, u * 1.15)) * (1 - u * 0.45) * st.waveStrength;

        // Soft glowing band
        const band = ctx.createRadialGradient(ox, oy, Math.max(0, radius - 46), ox, oy, radius + 34);
        band.addColorStop(0, 'rgba(0,0,0,0)');
        band.addColorStop(0.55, rgba(pal.caustic, 0.32 * fade));
        band.addColorStop(0.75, rgba(BRASS, 0.42 * fade));
        band.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = band;
        ctx.fillRect(0, 0, w, h);

        // Crisp luminous wave crest
        ctx.strokeStyle = rgba([255, 243, 214], 0.65 * fade);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(ox, oy, radius, 0, Math.PI * 2);
        ctx.stroke();

        // Trailing echo wave
        if (radius > 44) {
          ctx.strokeStyle = rgba(pal.caustic, 0.28 * fade);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(ox, oy, radius - 38, 0, Math.PI * 2);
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
