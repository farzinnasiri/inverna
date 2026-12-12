// A fine trail like the wave cut into the mark. Draw once per viewport,
// leaving only the app's Nocturne scene and the live orb to animate.
export function drawStars(canvas) {
  const g = canvas.getContext('2d');
  function paint() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const d = Math.min(devicePixelRatio, 2, Math.sqrt(4200000 / (w * h)));
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
    g.scale(d, d);
    // Keep the stars in place through a resize.
    let seed = 137;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const spread = () => rnd() + rnd() + rnd() - 1.5;
    const glow = (x, y, radius, colour, opacity) => {
      const pool = g.createRadialGradient(x, y, 0, x, y, radius);
      pool.addColorStop(0, colour);
      pool.addColorStop(1, colour + '00');
      g.globalAlpha = opacity;
      g.fillStyle = pool;
      g.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
    };
    const portrait = w < h;
    const position = (u, k) => h * ((portrait ? .205 : .37)
      - (portrait ? .09 : .19) * Math.sin((u - .44) * 5.7)
      + k * (.046 + .08 * Math.cos(u * 8 + .6)));
    const n = Math.min(12000, w * 7);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 160; i++) {
      const u = rnd(), k = spread();
      glow(u * w, position(u, k) + h * spread() * .08, Math.min(h, w * 1.32) * (.025 + .13 * rnd()),
        k > .15 ? '#e09556' : '#8167fa', .018 + .032 * rnd());
    }
    for (let i = 0; i < 23; i++) {
      g.beginPath();
      const k = spread() * .8;
      for (let x = 0; x <= w + 6; x += 6) g.lineTo(x, position(x / w, k));
      g.strokeStyle = i % 3 ? '#c29dfc' : '#ffbd69';
      g.globalAlpha = .045 + rnd() * .13;
      g.lineWidth = .55;
      g.stroke();
    }
    for (let i = 0; i < n; i++) {
      const u = rnd(), x = u * w, k = spread();
      const y = i < n * .28 ? rnd() * h : position(u, k * .8) + h * spread() * rnd() * .17;
      const colour = k > .08 ? '#ffd198' : '#d4cfff';
      const size = .32 + 1.5 * rnd() ** 9;
      if (size > 1.7 && rnd() > .55) glow(x, y, size * 5, colour, .24);
      g.fillStyle = colour;
      g.globalAlpha = (.18 + .63 * rnd()) * Math.min(1, size);
      g.fillRect(x, y, size, size);
    }
  }
  new ResizeObserver(paint).observe(canvas);
}
