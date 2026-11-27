/* Inverna 5 Signature Games — Live Attract-Mode Loops + Instant Tap-to-Play
 * Ordered per founder direction: Kumiko -> Pond -> Settle -> Hue -> Dim
 * Performance guarantee: IntersectionObserver pauses every off-screen canvas automatically.
 * Ergonomics: Tap-only interaction with CSS `touch-action: pan-y` so scrolling is never trapped.
 */

const BRASS = '#C2A15F';
const BRASS_SOFT = '#E4C992';
const INK = '#E6E9EF';
const INK_MUTED = 'rgba(220, 226, 235, 0.34)';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function setupCanvasLoop(canvas, reducedQuery, onFrame) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  let size = 440;
  let visible = false;
  let raf = 0;
  let last = performance.now();

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    size = canvas.clientWidth || 440;
    canvas.width = Math.max(1, Math.round(size * dpr));
    canvas.height = Math.max(1, Math.round(size * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    onFrame(ctx, size, 0, performance.now());
  }

  function loop(now) {
    if (!visible || document.hidden || reducedQuery.matches) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    onFrame(ctx, size, dt, now);
    raf = requestAnimationFrame(loop);
  }

  function refresh() {
    cancelAnimationFrame(raf);
    last = performance.now();
    onFrame(ctx, size, 0, last);
    if (visible && !document.hidden && !reducedQuery.matches) {
      raf = requestAnimationFrame(loop);
    }
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      refresh();
    },
    { threshold: 0.05 },
  ).observe(canvas);
  document.addEventListener('visibilitychange', refresh);
  reducedQuery.addEventListener('change', refresh);
  resize();

  return {
    getSize: () => size,
    renderOnce: () => onFrame(ctx, size, 0, performance.now()),
  };
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* =========================================================== 1. KUMIKO (Climbing Endless Joinery) */

export function mountKumiko(canvas, playCue, reducedQuery) {
  // 3x3 closed knot specification (same clean geometry as the app)
  const SHAPES = {
    corner: { ports: [0, 1, 1, 0], draw: (ctx, s) => { ctx.beginPath(); ctx.arc(s, s, s * 0.5, Math.PI, Math.PI * 1.5); ctx.stroke(); } },
    tee: {
      ports: [0, 1, 1, 1],
      draw: (ctx, s) => {
        ctx.beginPath();
        ctx.moveTo(0, s * 0.5); ctx.lineTo(s, s * 0.5);
        ctx.moveTo(0, s * 0.5); ctx.quadraticCurveTo(s * 0.5, s * 0.5, s * 0.5, s);
        ctx.moveTo(s, s * 0.5); ctx.quadraticCurveTo(s * 0.5, s * 0.5, s * 0.5, s);
        ctx.stroke();
      },
    },
    weave: {
      ports: [1, 1, 1, 1],
      draw: (ctx, s) => {
        ctx.beginPath();
        ctx.arc(s, 0, s * 0.5, Math.PI * 0.5, Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, s, s * 0.5, -Math.PI * 0.5, 0);
        ctx.stroke();
      },
    },
  };

  const SPEC = [
    { type: 'corner', target: 0 }, { type: 'tee', target: 0 }, { type: 'corner', target: 1 },
    { type: 'tee', target: 3 }, { type: 'weave', target: 0 }, { type: 'tee', target: 1 },
    { type: 'corner', target: 3 }, { type: 'tee', target: 2 }, { type: 'corner', target: 2 },
  ];

  // Start with ONE clear loose tile (index 2 — top-right corner) so the break is immediately obvious!
  let looseIdx = 2;
  let rots = SPEC.map((s, i) => s.target + (i === looseIdx ? 3 : 0));
  let visualRots = rots.map((r) => r * Math.PI * 0.5);
  let solved = false;
  let solvedGlow = 0;
  let climb = 0;       // 0..1 upward weave climb animation after solving
  let climbing = false;
  let timer = 0;
  let userIdle = 99;
  let tapPulse = 0;
  let tapIdx = -1;

  function rotatedPorts(type, rot) {
    const b = SHAPES[type].ports;
    const r = ((rot % 4) + 4) % 4;
    return [b[(4 - r) % 4], b[(5 - r) % 4], b[(6 - r) % 4], b[(7 - r) % 4]];
  }

  function checkSolved() {
    const ports = SPEC.map((s, i) => rotatedPorts(s.type, rots[i]));
    let all = true;
    const linked = Array(9).fill(false);
    for (let i = 0; i < 9; i++) {
      const r = Math.floor(i / 3), c = i % 3, p = ports[i];
      let open = 0, conn = 0;
      if (p[0]) (r > 0 && ports[i - 3][2] ? conn++ : open++);
      if (p[1]) (c < 2 && ports[i + 1][3] ? conn++ : open++);
      if (p[2]) (r < 2 && ports[i + 3][0] ? conn++ : open++);
      if (p[3]) (c > 0 && ports[i - 1][1] ? conn++ : open++);
      if (open > 0) all = false;
      linked[i] = open === 0 && conn > 0;
    }
    return { all, linked };
  }

  function nextKnot() {
    const candidates = [0, 2, 6, 8, 1, 5];
    looseIdx = candidates[(candidates.indexOf(looseIdx) + 1) % candidates.length];
    rots = SPEC.map((s, i) => s.target + (i === looseIdx ? 3 : 0));
    visualRots = rots.map((r) => r * Math.PI * 0.5);
    solved = false;
    solvedGlow = 0;
    climbing = false;
    climb = 0;
    timer = 0;
  }

  function drawGridAt(ctx, size, yOffset, rotAngles, linkedArr, isAllSolved, glowAmt, highlightIdx) {
    const pad = size * 0.14;
    const cell = (size - pad * 2) / 3;

    for (let i = 0; i < 9; i++) {
      const r = Math.floor(i / 3);
      const c = i % 3;
      const cx = pad + (c + 0.5) * cell;
      const cy = pad + (r + 0.5) * cell + yOffset;

      // Subtle tactile tile outline
      roundedRect(ctx, cx - cell * 0.46, cy - cell * 0.46, cell * 0.92, cell * 0.92, 10);
      if (i === highlightIdx && !isAllSolved) {
        const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.004);
        ctx.fillStyle = `rgba(194, 161, 95, ${0.04 + 0.04 * pulse})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(224, 197, 142, ${0.22 + 0.22 * pulse})`;
      } else {
        ctx.strokeStyle = 'rgba(220, 226, 235, 0.065)';
      }
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotAngles[i]);
      ctx.translate(-cell * 0.5, -cell * 0.5);

      if (isAllSolved && glowAmt > 0.05) {
        ctx.shadowColor = `rgba(228, 201, 146, ${0.65 * glowAmt})`;
        ctx.shadowBlur = 14 * glowAmt;
        ctx.strokeStyle = BRASS_SOFT;
        ctx.lineWidth = 2.6;
      } else if (linkedArr[i]) {
        ctx.strokeStyle = BRASS;
        ctx.lineWidth = 2.2;
      } else {
        ctx.strokeStyle = INK_MUTED;
        ctx.lineWidth = 2.2;
      }
      ctx.lineCap = 'round';
      SHAPES[SPEC[i].type].draw(ctx, cell);
      ctx.restore();
    }
  }

  const ctrl = setupCanvasLoop(canvas, reducedQuery, (ctx, size, dt) => {
    timer += dt;
    userIdle += dt;
    if (tapPulse > 0) tapPulse = Math.max(0, tapPulse - dt * 2.5);

    for (let i = 0; i < 9; i++) {
      const target = rots[i] * Math.PI * 0.5;
      visualRots[i] += (target - visualRots[i]) * Math.min(1, dt * 13);
    }

    const status = checkSolved();
    if (status.all && !solved) {
      solved = true;
      timer = 0;
    }

    if (solved) {
      solvedGlow = Math.min(1, solvedGlow + dt * 2.6);
      if (!climbing && timer > 1.35) {
        climbing = true;
        climb = 0;
      }
      if (climbing) {
        climb = Math.min(1, climb + dt * 0.85);
        if (climb >= 1) nextKnot();
      }
    } else if (userIdle > 5.5 && timer > 2.2) {
      // Attract mode: turn the open tile automatically once to close the knot!
      const openIdx = SPEC.findIndex((s, i) => ((rots[i] - s.target) % 4 + 4) % 4 !== 0);
      if (openIdx >= 0) {
        rots[openIdx] += 1;
        timer = 0;
      }
    }

    ctx.clearRect(0, 0, size, size);
    const shiftY = climbing ? -easeInOut(climb) * size : 0;

    drawGridAt(ctx, size, shiftY, visualRots, status.linked, solved, solvedGlow, solved ? -1 : looseIdx);

    // Draw incoming next weave sliding smoothly upward right behind the solved knot!
    if (climbing) {
      const nextIdx = [0, 2, 6, 8, 1, 5][([0, 2, 6, 8, 1, 5].indexOf(looseIdx) + 1) % 6];
      const nextRots = SPEC.map((s, i) => (s.target + (i === nextIdx ? 3 : 0)) * Math.PI * 0.5);
      drawGridAt(ctx, size, shiftY + size, nextRots, Array(9).fill(true).map((_, i) => i !== nextIdx), false, 0, nextIdx);
    }

    // Subtle tap ripple feedback
    if (tapPulse > 0 && tapIdx >= 0) {
      const pad = size * 0.14;
      const cell = (size - pad * 2) / 3;
      const cx = pad + ((tapIdx % 3) + 0.5) * cell;
      const cy = pad + (Math.floor(tapIdx / 3) + 0.5) * cell;
      ctx.strokeStyle = `rgba(228, 201, 146, ${tapPulse * 0.45})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, cell * (0.3 + (1 - tapPulse) * 0.35), 0, Math.PI * 2);
      ctx.stroke();
    }
  });

  canvas.addEventListener('click', (e) => {
    if (climbing) return;
    const rect = canvas.getBoundingClientRect();
    const pad = rect.width * 0.14;
    const cell = (rect.width - pad * 2) / 3;
    const col = Math.floor((e.clientX - rect.left - pad) / cell);
    const row = Math.floor((e.clientY - rect.top - pad) / cell);
    if (col < 0 || col > 2 || row < 0 || row > 2) return;
    const idx = row * 3 + col;
    userIdle = 0;
    timer = 0;
    tapIdx = idx;
    tapPulse = 1;
    const wasSolved = solved;
    rots[idx] += 1;
    const nowSolved = checkSolved().all;
    playCue(!wasSolved && nowSolved ? 'chime' : 'tap').catch(() => {});
    ctrl?.renderOnce();
  });
}

/* =========================================================== 2. POND (Koi Circling Lotus Buds -> Ink Painting) */

export function mountPond(canvas, playCue, reducedQuery) {
  // 3 lotus bud clusters; circling each reveals an ink stroke of a serene bamboo & moon brush painting!
  const CLUSTERS = [
    { x: 0.30, y: 0.34, r: 0.145, buds: [[0, -0.02], [-0.03, 0.025], [0.032, 0.02]], revealed: 0 },
    { x: 0.69, y: 0.40, r: 0.145, buds: [[-0.025, -0.02], [0.03, -0.005], [0.0, 0.03]], revealed: 0 },
    { x: 0.49, y: 0.69, r: 0.145, buds: [[-0.03, 0.0], [0.025, -0.022], [0.018, 0.028]], revealed: 0 },
  ];

  let activeCluster = 0;
  let orbitAngle = -Math.PI * 0.5;
  let orbitSwept = 0;
  let koiX = 0.30;
  let koiY = 0.20;
  let koiHeading = 0;
  const spine = Array.from({ length: 14 }, () => ({ x: 0.30, y: 0.20 }));
  const ripples = [];
  let tAccum = 0;

  function addRipple(x, y, warm = false) {
    ripples.push({ x, y, r: 0.015, a: 0.55, warm });
    if (ripples.length > 10) ripples.shift();
  }

  function drawBrushArt(ctx, size) {
    // Stroke 0: Crescent moon arc in upper-left water
    if (CLUSTERS[0].revealed > 0.02) {
      const a = CLUSTERS[0].revealed;
      ctx.save();
      ctx.strokeStyle = `rgba(228, 201, 146, ${0.42 * a})`;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.shadowColor = `rgba(228, 201, 146, ${0.3 * a})`;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(size * 0.5, size * 0.5, size * 0.34, -Math.PI * 0.92, -Math.PI * 0.92 + Math.PI * 0.62 * a);
      ctx.stroke();
      ctx.restore();
    }
    // Stroke 1: Sweeping sumi-e reed stem
    if (CLUSTERS[1].revealed > 0.02) {
      const a = CLUSTERS[1].revealed;
      ctx.save();
      ctx.strokeStyle = `rgba(226, 232, 242, ${0.34 * a})`;
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(size * 0.78, size * 0.84);
      ctx.quadraticCurveTo(size * 0.68, size * 0.52, size * (0.78 - 0.32 * a), size * (0.84 - 0.64 * a));
      ctx.stroke();
      // Delicate bamboo leaves
      if (a > 0.5) {
        const la = (a - 0.5) * 2;
        ctx.strokeStyle = `rgba(228, 201, 146, ${0.38 * la})`;
        ctx.beginPath();
        ctx.moveTo(size * 0.64, size * 0.48);
        ctx.quadraticCurveTo(size * 0.74, size * 0.42, size * 0.80, size * 0.35);
        ctx.moveTo(size * 0.60, size * 0.38);
        ctx.quadraticCurveTo(size * 0.49, size * 0.34, size * 0.43, size * 0.28);
        ctx.stroke();
      }
      ctx.restore();
    }
    // Stroke 2: Completing zen enso brush ring at bottom
    if (CLUSTERS[2].revealed > 0.02) {
      const a = CLUSTERS[2].revealed;
      ctx.save();
      ctx.strokeStyle = `rgba(228, 201, 146, ${0.38 * a})`;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(size * 0.5, size * 0.5, size * 0.34, Math.PI * 0.15, Math.PI * 0.15 + Math.PI * 0.72 * a);
      ctx.stroke();
      ctx.restore();
    }
  }

  const ctrl = setupCanvasLoop(canvas, reducedQuery, (ctx, size, dt) => {
    tAccum += dt;
    const cl = CLUSTERS[activeCluster];

    // Advance koi smoothly along orbital loop around active lotus cluster
    const speed = 1.25;
    orbitAngle += dt * speed;
    orbitSwept += dt * speed;

    const targetX = cl.x + Math.cos(orbitAngle) * cl.r;
    const targetY = cl.y + Math.sin(orbitAngle) * cl.r;
    const prevX = koiX;
    const prevY = koiY;
    koiX += (targetX - koiX) * Math.min(1, dt * 6.5);
    koiY += (targetY - koiY) * Math.min(1, dt * 6.5);

    const dx = koiX - prevX;
    const dy = koiY - prevY;
    if (Math.hypot(dx, dy) > 0.0002) koiHeading = Math.atan2(dy, dx);

    // Update articulated koi spine (follows head smoothly)
    spine[0].x = koiX;
    spine[0].y = koiY;
    const segLen = 0.0125;
    for (let i = 1; i < spine.length; i++) {
      const a = spine[i - 1];
      const b = spine[i];
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const d = Math.hypot(vx, vy) || 0.0001;
      b.x = a.x + (vx / d) * segLen;
      b.y = a.y + (vy / d) * segLen;
    }

    // As the koi completes its circle around a lotus family, illuminate that brush stroke!
    if (orbitSwept > Math.PI * 0.6) {
      cl.revealed = Math.min(1, cl.revealed + dt * 0.55);
    }
    if (orbitSwept > Math.PI * 2.15) {
      addRipple(cl.x, cl.y, true);
      orbitSwept = 0;
      activeCluster = (activeCluster + 1) % CLUSTERS.length;
      if (CLUSTERS.every((c) => c.revealed >= 0.98) && activeCluster === 0) {
        // Gently fade ink back out for a fresh meditation cycle
        for (const c of CLUSTERS) c.revealed = 0;
      }
    }

    // Subtle dark ink-water surface
    ctx.clearRect(0, 0, size, size);
    const bg = ctx.createRadialGradient(size * 0.5, size * 0.48, size * 0.05, size * 0.5, size * 0.5, size * 0.55);
    bg.addColorStop(0, 'rgba(30, 42, 64, 0.24)');
    bg.addColorStop(1, 'rgba(5, 6, 10, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // Revealed brush painting strokes in the water
    drawBrushArt(ctx, size);

    // Subtle glowing loop trail around active lotus cluster
    const sweepFrac = clamp01(orbitSwept / (Math.PI * 2));
    if (sweepFrac > 0.04) {
      ctx.save();
      ctx.strokeStyle = 'rgba(224, 197, 142, 0.28)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cl.x * size, cl.y * size, cl.r * size, orbitAngle - sweepFrac * Math.PI * 1.4, orbitAngle);
      ctx.stroke();
      ctx.restore();
    }

    // Expanding water ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += dt * 0.14;
      rp.a -= dt * 0.28;
      if (rp.a <= 0) { ripples.splice(i, 1); continue; }
      ctx.strokeStyle = rp.warm ? `rgba(228, 201, 146, ${rp.a})` : `rgba(180, 198, 224, ${rp.a * 0.7})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(rp.x * size, rp.y * size, rp.r * size, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Lotus bud clusters
    CLUSTERS.forEach((c, idx) => {
      const isAct = idx === activeCluster;
      // Faint guide halo around cluster
      ctx.strokeStyle = isAct ? 'rgba(224, 197, 142, 0.14)' : 'rgba(220, 226, 235, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(c.x * size, c.y * size, c.r * size * 0.62, 0, Math.PI * 2);
      ctx.stroke();

      for (const [bx, by] of c.buds) {
        const px = (c.x + bx) * size;
        const py = (c.y + by) * size;
        const budR = size * 0.017;
        // Soft lily pad shadow
        ctx.fillStyle = 'rgba(78, 124, 105, 0.22)';
        ctx.beginPath();
        ctx.arc(px + 2, py + 3, budR * 1.65, 0, Math.PI * 2);
        ctx.fill();
        // Lotus bud glow
        ctx.fillStyle = c.revealed > 0.3 || isAct ? 'rgba(232, 206, 152, 0.85)' : 'rgba(210, 218, 230, 0.45)';
        ctx.beginPath();
        ctx.arc(px, py, budR * 0.68, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // Luminous articulated Koi fish (body taper + translucent sweeping tail)
    ctx.save();
    for (let i = spine.length - 1; i >= 0; i--) {
      const p = spine[i];
      const u = i / (spine.length - 1); // 0 = head, 1 = tail
      const sway = Math.sin(tAccum * 6.5 - u * 4.2) * u * size * 0.012;
      const nx = -Math.sin(koiHeading);
      const ny = Math.cos(koiHeading);
      const px = p.x * size + nx * sway;
      const py = p.y * size + ny * sway;
      const rad = size * 0.022 * Math.sin(Math.pow(1 - u, 0.72) * Math.PI * 0.88 + 0.12);
      ctx.fillStyle = u < 0.38
        ? `rgba(244, 218, 168, ${0.9 - u * 0.35})`
        : `rgba(216, 162, 104, ${0.82 - u * 0.55})`;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1.5, rad), 0, Math.PI * 2);
      ctx.fill();
    }
    // Delicate tail fin
    const tail = spine[spine.length - 1];
    ctx.translate(tail.x * size, tail.y * size);
    ctx.rotate(koiHeading + Math.PI + Math.sin(tAccum * 6.5 - 4.2) * 0.35);
    ctx.fillStyle = 'rgba(242, 222, 184, 0.34)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(size * 0.032, -size * 0.026, size * 0.048, -size * 0.012);
    ctx.quadraticCurveTo(size * 0.024, 0, size * 0.048, size * 0.012);
    ctx.quadraticCurveTo(size * 0.032, size * 0.026, 0, 0);
    ctx.fill();
    ctx.restore();
  });

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    // Send the koi to circle the nearest lotus cluster!
    let best = 0;
    let bestD = 99;
    CLUSTERS.forEach((c, idx) => {
      const d = Math.hypot(nx - c.x, ny - c.y);
      if (d < bestD) { bestD = d; best = idx; }
    });
    activeCluster = best;
    orbitSwept = 0;
    addRipple(nx, ny, true);
    playCue('tap').catch(() => {});
    ctrl?.renderOnce();
  });
}

/* =========================================================== 3. SETTLE (Calm Unhurried Falling Block) */

export function mountSettle(canvas, playCue, reducedQuery) {
  const COLS = 6;
  const ROWS = 7;
  // Exact Watchmaker Ink & Brass stone tones from tokens.ts
  const TONES = ['#446582', '#67608C', '#4E7C69', '#C2A15F'];

  // Bottom settled foundation with one crisp T-shaped gap at columns 2,3,4
  const BASE_LOCKED = [
    [0, 6, 0], [1, 6, 1], [5, 6, 2],
    [0, 5, 2], [1, 5, 0], [4, 5, 1], [5, 5, 0],
  ];
  // T-piece cells relative to pivot: rot 0 (pointing up) -> rot 2 (pointing down into the gap!)
  const T_SHAPES = [
    [[-1, 0], [0, 0], [1, 0], [0, -1]], // rot 0: stem up
    [[0, -1], [0, 0], [0, 1], [1, 0]],  // rot 1: stem right
    [[-1, 0], [0, 0], [1, 0], [0, 1]],  // rot 2: stem down — fits the gap cleanly!
    [[0, -1], [0, 0], [0, 1], [-1, 0]], // rot 3: stem left
  ];

  let pieceY = 0.7;
  let pieceRot = 1; // starts one quarter-turn away from fitting!
  let rotVis = 0;
  let phase = 'fall'; // 'fall' | 'clear' | 'rest'
  let phaseT = 0;
  let clearFlash = 0;
  let userRotated = false;

  function resetCycle() {
    pieceY = 0.6;
    pieceRot = 1;
    rotVis = 0;
    phase = 'fall';
    phaseT = 0;
    clearFlash = 0;
    userRotated = false;
  }

  const ctrl = setupCanvasLoop(canvas, reducedQuery, (ctx, size, dt) => {
    phaseT += dt;
    rotVis *= Math.max(0, 1 - dt * 12);

    if (phase === 'fall') {
      // Unhurried slow drift (about 1/3 speed of arcade Tetris)
      pieceY += dt * 0.92;
      // Attract mode: cleanly quarter-turns into alignment halfway down if user hasn't tapped!
      if (!userRotated && pieceRot !== 2 && pieceY > 2.35) {
        pieceRot = 2;
        rotVis = 1;
      }
      if (pieceY >= 5.0) {
        pieceY = 5.0;
        phase = 'clear';
        phaseT = 0;
      }
    } else if (phase === 'clear') {
      clearFlash = Math.sin(Math.min(1, phaseT / 1.1) * Math.PI);
      if (phaseT >= 1.15) {
        phase = 'rest';
        phaseT = 0;
        clearFlash = 0;
      }
    } else if (phase === 'rest') {
      if (phaseT >= 1.25) resetCycle();
    }

    ctx.clearRect(0, 0, size, size);
    const padX = size * 0.14;
    const cell = (size - padX * 2) / COLS;
    const padY = (size - cell * ROWS) * 0.5;

    // Whisper-faint architectural grid wells
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        roundedRect(ctx, padX + c * cell + 3, padY + r * cell + 3, cell - 6, cell - 6, 8);
        ctx.strokeStyle = 'rgba(220, 226, 235, 0.045)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Draw settled blocks
    for (const [c, r, toneIdx] of BASE_LOCKED) {
      const isClearingRow = phase === 'clear' && r === 6;
      const isDropped = phase === 'rest' && r === 6;
      if (isDropped) continue;
      const drawR = phase === 'rest' ? r + 1 : r;
      const x = padX + c * cell + 4;
      const y = padY + drawR * cell + 4;
      roundedRect(ctx, x, y, cell - 8, cell - 8, 9);
      ctx.fillStyle = isClearingRow ? `rgba(228, 201, 146, ${0.42 + 0.45 * clearFlash})` : TONES[toneIdx];
      ctx.globalAlpha = isClearingRow ? 1 - phaseT * 0.65 : 0.78;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Draw active piece
    if (phase !== 'rest') {
      const shape = T_SHAPES[pieceRot];
      const pivotX = 3;
      const alpha = phase === 'clear' ? Math.max(0.2, 1 - clearFlash * 0.6) : 1;

      // Subtle landing shadow guide
      if (phase === 'fall') {
        for (const [dx, dy] of shape) {
          const x = padX + (pivotX + dx) * cell + 6;
          const y = padY + (5 + dy) * cell + 6;
          roundedRect(ctx, x, y, cell - 12, cell - 12, 7);
          ctx.strokeStyle = 'rgba(194, 161, 95, 0.16)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      for (const [dx, dy] of shape) {
        const x = padX + (pivotX + dx) * cell + 4;
        const y = padY + (pieceY + dy) * cell + 4;
        roundedRect(ctx, x, y, cell - 8, cell - 8, 9);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = phase === 'clear' ? BRASS_SOFT : BRASS;
        ctx.shadowColor = 'rgba(194, 161, 95, 0.35)';
        ctx.shadowBlur = phase === 'clear' ? 18 * clearFlash : 10;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 245, 224, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }
    }
  });

  canvas.addEventListener('click', () => {
    if (phase !== 'fall') {
      resetCycle();
    } else {
      userRotated = true;
      pieceRot = (pieceRot + 1) % 4;
      rotVis = 1;
    }
    playCue('tap').catch(() => {});
    ctrl?.renderOnce();
  });
}

/* =========================================================== 4. HUE (Dusk-to-Brass Seam Healing) */

export function mountHue(canvas, playCue, reducedQuery) {
  // Exact Watchmaker nocturnal tones from tokens.ts
  const CORNERS = {
    tl: [44, 65, 92],   // Deep Navy Slate
    tr: [90, 82, 126],  // Smoky Indigo
    bl: [122, 66, 74],  // Oxblood
    br: [194, 161, 95], // Antique Brass
  };
  const LOCKED = new Set([0, 3, 12, 15]);
  const COLORS = Array.from({ length: 16 }, (_, i) => {
    const u = (i % 4) / 3;
    const v = Math.floor(i / 4) / 3;
    const rgb = [0, 1, 2].map((ch) => {
      const top = CORNERS.tl[ch] * (1 - u) + CORNERS.tr[ch] * u;
      const bot = CORNERS.bl[ch] * (1 - u) + CORNERS.br[ch] * u;
      return Math.round(top * (1 - v) + bot * v);
    });
    return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  });

  const PAIRS = [[5, 10], [6, 9], [1, 14], [4, 11]];
  let pairIdx = 0;
  let order = Array.from({ length: 16 }, (_, i) => i);
  let picked = null;
  let swapAnim = null; // { a, b, t }
  let timer = 0;
  let userIdle = 99;

  function loadSingleSeam() {
    order = Array.from({ length: 16 }, (_, i) => i);
    const [a, b] = PAIRS[pairIdx % PAIRS.length];
    [order[a], order[b]] = [order[b], order[a]];
    pairIdx++;
    picked = null;
    swapAnim = null;
    timer = 0;
  }
  loadSingleSeam();

  function triggerSwap(a, b, isUser = false) {
    swapAnim = { a, b, t: 0, isUser };
  }

  function slotXY(slot, size) {
    const pad = size * 0.12;
    const gap = 8;
    const cell = (size - pad * 2 - gap * 3) / 4;
    const c = slot % 4;
    const r = Math.floor(slot / 4);
    return { x: pad + c * (cell + gap), y: pad + r * (cell + gap), cell };
  }

  const ctrl = setupCanvasLoop(canvas, reducedQuery, (ctx, size, dt) => {
    timer += dt;
    userIdle += dt;

    if (swapAnim) {
      swapAnim.t = Math.min(1, swapAnim.t + dt * 2.1);
      if (swapAnim.t >= 1) {
        const { a, b, isUser } = swapAnim;
        [order[a], order[b]] = [order[b], order[a]];
        swapAnim = null;
        timer = 0;
        const solved = order.every((v, i) => v === i);
        if (isUser) playCue(solved ? 'chime' : 'tap').catch(() => {});
      }
    } else if (userIdle > 5.5) {
      const solved = order.every((v, i) => v === i);
      if (!solved && timer > 1.8) {
        // Find first misplaced pair and trade them smoothly!
        const wrong = order.findIndex((v, i) => v !== i);
        if (wrong >= 0) triggerSwap(wrong, order[wrong], false);
      } else if (solved && timer > 2.2) {
        loadSingleSeam();
      }
    }

    ctx.clearRect(0, 0, size, size);

    const drawTile = (slot, colorIdx, x, y, cell, scale = 1, glow = false) => {
      ctx.save();
      ctx.translate(x + cell * 0.5, y + cell * 0.5);
      ctx.scale(scale, scale);
      roundedRect(ctx, -cell * 0.5, -cell * 0.5, cell, cell, 12);
      ctx.fillStyle = COLORS[colorIdx];
      if (glow) {
        ctx.shadowColor = 'rgba(240, 224, 190, 0.45)';
        ctx.shadowBlur = 16;
      }
      ctx.fill();
      ctx.strokeStyle = glow ? 'rgba(255, 250, 240, 0.72)' : 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = glow ? 1.8 : 1;
      ctx.stroke();

      if (LOCKED.has(slot)) {
        ctx.rotate(Math.PI * 0.25);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
        ctx.fillRect(-3, -3, 6, 6);
      }
      ctx.restore();
    };

    // Draw stationary tiles first
    for (let slot = 0; slot < 16; slot++) {
      if (swapAnim && (slot === swapAnim.a || slot === swapAnim.b)) continue;
      const { x, y, cell } = slotXY(slot, size);
      drawTile(slot, order[slot], x, y, cell, slot === picked ? 0.93 : 1, slot === picked);
    }

    // Draw physically gliding swap pair on top!
    if (swapAnim) {
      const e = easeInOut(swapAnim.t);
      const pa = slotXY(swapAnim.a, size);
      const pb = slotXY(swapAnim.b, size);
      const lift = 1 + Math.sin(e * Math.PI) * 0.07;
      const ax = pa.x + (pb.x - pa.x) * e;
      const ay = pa.y + (pb.y - pa.y) * e;
      const bx = pb.x + (pa.x - pb.x) * e;
      const by = pb.y + (pa.y - pb.y) * e;
      drawTile(swapAnim.b, order[swapAnim.b], bx, by, pb.cell, 0.97, true);
      drawTile(swapAnim.a, order[swapAnim.a], ax, ay, pa.cell, lift, true);
    }
  });

  canvas.addEventListener('click', (e) => {
    if (swapAnim) return;
    const rect = canvas.getBoundingClientRect();
    const pad = rect.width * 0.12;
    const gap = 8;
    const cell = (rect.width - pad * 2 - gap * 3) / 4;
    const col = Math.floor((e.clientX - rect.left - pad) / (cell + gap));
    const row = Math.floor((e.clientY - rect.top - pad) / (cell + gap));
    if (col < 0 || col > 3 || row < 0 || row > 3) return;
    const slot = row * 4 + col;
    if (LOCKED.has(slot)) return;
    userIdle = 0;
    timer = 0;
    if (picked === null) {
      picked = slot;
      playCue('tap').catch(() => {});
    } else if (picked === slot) {
      picked = null;
    } else {
      const a = picked;
      picked = null;
      triggerSwap(a, slot, true);
    }
    ctrl?.renderOnce();
  });
}

/* =========================================================== 5. DIM (One Last Tap Turns Out the Lights) */

export function mountDim(canvas, playCue, reducedQuery) {
  let lights = Array(16).fill(false);
  let glow = Array(16).fill(0);
  let timer = 0;
  let userIdle = 99;
  let ripple = null; // { slot, t }

  function flip(idx) {
    const r = Math.floor(idx / 4);
    const c = idx % 4;
    for (const [nr, nc] of [[r, c], [r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
      if (nr >= 0 && nr < 4 && nc >= 0 && nc < 4) lights[nr * 4 + nc] = !lights[nr * 4 + nc];
    }
  }

  function resetFinalMove() {
    lights = Array(16).fill(false);
    // Genuine board state where tapping tile 5 (row 2, col 2) extinguishes ALL remaining lights!
    flip(5);
    timer = 0;
  }
  resetFinalMove();
  glow = lights.map((on) => (on ? 1 : 0));

  const ctrl = setupCanvasLoop(canvas, reducedQuery, (ctx, size, dt) => {
    timer += dt;
    userIdle += dt;
    const allDark = lights.every((v) => !v);
    canvas.classList.toggle('is-dim-dark', allDark);

    for (let i = 0; i < 16; i++) {
      const target = lights[i] ? 1 : 0;
      glow[i] += (target - glow[i]) * Math.min(1, dt * 6.5);
    }

    if (ripple) {
      ripple.t += dt * 1.9;
      if (ripple.t >= 1) ripple = null;
    }

    if (userIdle > 5.5) {
      if (!allDark && timer > 2.2) {
        flip(5);
        ripple = { slot: 5, t: 0 };
        timer = 0;
      } else if (allDark && timer > 2.6) {
        resetFinalMove();
      }
    }

    ctx.clearRect(0, 0, size, size);

    // Subtle warm night-light pool remaining when the whole board goes dark!
    const darkFactor = 1 - glow.reduce((a, b) => a + b, 0) / 5;
    if (darkFactor > 0.05) {
      const pool = ctx.createRadialGradient(size * 0.5, size * 0.5, 4, size * 0.5, size * 0.5, size * 0.44);
      pool.addColorStop(0, `rgba(194, 161, 95, ${0.12 * darkFactor})`);
      pool.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = pool;
      ctx.fillRect(0, 0, size, size);
    }

    const pad = size * 0.13;
    const gap = 10;
    const cell = (size - pad * 2 - gap * 3) / 4;

    for (let i = 0; i < 16; i++) {
      const c = i % 4;
      const r = Math.floor(i / 4);
      const x = pad + c * (cell + gap);
      const y = pad + r * (cell + gap);
      const g = glow[i];

      roundedRect(ctx, x, y, cell, cell, 13);
      if (g > 0.02) {
        ctx.save();
        ctx.fillStyle = `rgba(194, 161, 95, ${0.04 + 0.34 * g})`;
        ctx.shadowColor = `rgba(224, 197, 142, ${0.42 * g})`;
        ctx.shadowBlur = 20 * g;
        ctx.fill();
        ctx.strokeStyle = `rgba(232, 208, 158, ${0.12 + 0.54 * g})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.022)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(220, 226, 235, 0.065)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Gentle breathing cue on the center tile when waiting for the last tap
      if (i === 5 && lights[5] && !allDark) {
        const p = 0.5 + 0.5 * Math.sin(performance.now() * 0.004);
        ctx.fillStyle = `rgba(255, 244, 220, ${0.35 + 0.35 * p})`;
        ctx.beginPath();
        ctx.arc(x + cell * 0.5, y + cell * 0.5, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (ripple) {
      const c = ripple.slot % 4;
      const r = Math.floor(ripple.slot / 4);
      const cx = pad + c * (cell + gap) + cell * 0.5;
      const cy = pad + r * (cell + gap) + cell * 0.5;
      ctx.strokeStyle = `rgba(228, 201, 146, ${(1 - ripple.t) * 0.5})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, cell * (0.4 + easeOut(ripple.t) * 1.4), 0, Math.PI * 2);
      ctx.stroke();
    }
  });

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const pad = rect.width * 0.13;
    const gap = 10;
    const cell = (rect.width - pad * 2 - gap * 3) / 4;
    const col = Math.floor((e.clientX - rect.left - pad) / (cell + gap));
    const row = Math.floor((e.clientY - rect.top - pad) / (cell + gap));
    if (col < 0 || col > 3 || row < 0 || row > 3) return;
    const idx = row * 4 + col;
    userIdle = 0;
    timer = 0;
    if (lights.every((v) => !v)) {
      resetFinalMove();
      playCue('tap').catch(() => {});
    } else {
      flip(idx);
      ripple = { slot: idx, t: 0 };
      const nowDark = lights.every((v) => !v);
      playCue(nowDark ? 'chime' : 'tap').catch(() => {});
    }
    ctrl?.renderOnce();
  });
}
