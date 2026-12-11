/* The science page's picture: MindTangle, ported from src/ui/rn/MindTangle.tsx
 * (knotted busy loops that slow into a calm breath wave). */

const clamp01 = (v) => Math.max(0, Math.min(1, v));


export function mountMindTangle(canvas, getBusy, reducedQuery) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  const STRANDS = [
    { opacity: 0.92, width: 2.1 },
    { opacity: 0.52, width: 1.5 },
    { opacity: 0.28, width: 1.1 },
  ];
  const POINTS = 140;
  const TAU = Math.PI * 2;

  let w = 600;
  let h = 160;
  let busySmooth = getBusy();
  let start = performance.now();
  let raf = 0;
  let visible = true;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth || 600;
    h = canvas.clientHeight || 160;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(performance.now());
  }

  function draw(now) {
    const targetBusy = clamp01(getBusy());
    busySmooth += (targetBusy - busySmooth) * (reducedQuery.matches ? 1 : 0.14);
    const clock = reducedQuery.matches ? 0.18 : (((now - start) / 1000) / 14) % 1;

    ctx.clearRect(0, 0, w, h);
    const mid = h * 0.5;

    // Color transitions from restless cold-blue/hot-orange glare -> serene antique brass (#C2A15F)
    const rCol = Math.round(194 + (132 - 194) * busySmooth);
    const gCol = Math.round(161 + (174 - 161) * busySmooth);
    const bCol = Math.round(95 + (255 - 95) * busySmooth);
    const hotMix = Math.max(0, (busySmooth - 0.45) / 0.55);
    const rr = Math.round(rCol + (242 - rCol) * hotMix * 0.55);
    const gg = Math.round(gCol + (148 - gCol) * hotMix * 0.35);
    const bb = Math.round(bCol + (74 - bCol) * hotMix * 0.45);

    for (let s = STRANDS.length - 1; s >= 0; s--) {
      const spec = STRANDS[s];
      ctx.beginPath();
      for (let i = 0; i <= POINTS; i++) {
        const t = i / POINTS;
        const taper = Math.sin(t * Math.PI);
        const r = busySmooth * h * 0.24 * (0.35 + 0.65 * taper);
        const turns = 5 + s * 2;
        const ang = t * TAU * turns + clock * TAU * (s + 1) + s * 2.1;
        const wave = Math.sin(t * TAU * 1.5 + clock * TAU + s * 1.3) * h * (0.065 + busySmooth * 0.095);
        const x = t * w + r * Math.cos(ang) * taper;
        const y = mid + wave + r * Math.sin(ang * (1 + s * 0.5)) * taper;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${rr}, ${gg}, ${bb}, ${spec.opacity})`;
      ctx.lineWidth = spec.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }

  function loop(now) {
    if (!visible || document.hidden || reducedQuery.matches) return;
    draw(now);
    raf = requestAnimationFrame(loop);
  }

  function refresh() {
    cancelAnimationFrame(raf);
    draw(performance.now());
    if (visible && !document.hidden && !reducedQuery.matches) raf = requestAnimationFrame(loop);
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    refresh();
  }).observe(canvas);
  document.addEventListener('visibilitychange', refresh);
  reducedQuery.addEventListener('change', refresh);
  resize();
  refresh();
  return refresh;
}
