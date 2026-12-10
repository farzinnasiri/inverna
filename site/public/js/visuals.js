/* Inverna's WebGL pictures for the site, plus the MindTangle port:
 * - Glossy glass orb (the sound player on the home page)
 * - The lamp: the home page background, a warm light in a dark room
 * - Authentic MindTangle port from src/ui/rn/MindTangle.tsx (knotted busy loops -> slow calm breath wave)
 */

const clamp01 = (v) => Math.max(0, Math.min(1, v));

const VERT_SRC = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

function buildWebGL(canvas, fragSrc, opts = { alpha: false }) {
  const gl = canvas.getContext('webgl', { ...opts, antialias: true, powerPreference: 'high-performance' });
  if (!gl) return null;
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error('Shader error:', gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  return { gl, prog };
}

/* ----------------------------------------------------------- 2. GLOSSY VOLUMETRIC SILK-SHELL ORB */

const ORB_FRAG_SRC = `
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uCharge; // 0 = calm idle, 0..1 = holding brighter & brighter

const float PI = 3.14159265;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Razor-crisp blown-glass silk caustic membrane (zero foggy interior haze)
vec2 silkShell(vec2 p, float baseR, float a1, float n1, float p1, float a2, float n2, float p2, vec2 tilt) {
  vec2 q = p - tilt;
  float ang = atan(q.y, q.x);
  float r = length(q);
  float bound = baseR * (1.0 + a1 * sin(n1 * ang + p1) + a2 * cos(n2 * ang - p2));
  float d = r - bound;
  // Tight crisp glass filament edge
  float edge = exp(-abs(d) / 0.0052);
  // Subtle translucent glossy refraction immediately hugging the inner edge (never fills the whole orb with fog!)
  float veil = d < 0.0 ? exp(d / 0.095) * 0.16 : exp(-d / 0.015) * 0.09;
  return vec2(edge, veil);
}

void main() {
  vec2 uv = (gl_FragCoord.xy / uRes - 0.5) * 2.0;
  float R = 0.76;
  float r = length(uv);
  float ang = atan(uv.y, uv.x);

  float t = uTime * (0.26 + 0.55 * uCharge);
  float rad = R * (1.0 + 0.012 * sin(uTime * 0.85));

  vec3 cPeriwinkle = vec3(0.56, 0.54, 0.86);
  vec3 cSilver     = vec3(0.84, 0.84, 0.96);
  vec3 cGold       = vec3(0.95, 0.74, 0.48);
  vec3 cWarmWhite  = vec3(1.00, 0.94, 0.82);

  // Dual opposing champagne-gold crescent lights at ~10:30 & ~4:30
  float keyTL = pow(max(0.0, cos(ang - 2.26)), 3.8);
  float keyBR = pow(max(0.0, cos(ang + 0.62)), 4.2);
  float warmMask = clamp(keyTL * 1.15 + keyBR * 0.92, 0.0, 1.0);

  vec3 col = vec3(0.0);

  // 1. Tight outer atmospheric rim glow (pure light, zero matte grey aura)
  float outGlow = exp(-max(0.0, r - rad) / 0.055) * smoothstep(rad + 0.18, rad - 0.01, r);
  col += mix(cPeriwinkle * 0.38, cGold * 0.72, warmMask) * outGlow * (0.22 + 0.24 * uCharge);

  // Inside sphere mask
  float inSphere = 1.0 - smoothstep(rad - 0.006, rad + 0.006, r);
  float rn = clamp(r / rad, 0.0, 1.0);

  // 2. Crystal-clear glossy obsidian glass body: dark & clear in middle, tight Fresnel light ONLY near the rim!
  float fresnel = pow(rn, 4.6);
  col += mix(cPeriwinkle * 0.32, cGold * 0.36, warmMask * 0.6) * fresnel * inSphere * 0.42;

  // Glossy curved specular dome reflection at top-left (unmistakably glossy blown glass!)
  float domeArc = exp(-pow(rn - 0.87, 2.0) / 0.0022) * pow(max(0.0, cos(ang - 2.28)), 9.0) * inSphere;
  col += cWarmWhite * domeArc * 0.32;

  // 3. Four overlapping razor-crisp translucent silk-glass inner membranes
  float swing = 0.065 + 0.05 * uCharge;
  vec2 s1 = silkShell(uv, rad * 0.85, swing * 1.3, 2.0, t * 0.60 + 0.8,  swing * 0.6, 3.0, t * 0.42 + 1.1, vec2( 0.055, -0.045) * rad);
  vec2 s2 = silkShell(uv, rad * 0.72, swing * 1.4, 2.0, -t * 0.50 + 2.3, swing * 0.65, 3.0, t * 0.36 + 0.4, vec2(-0.065,  0.035) * rad);
  vec2 s3 = silkShell(uv, rad * 0.60, swing * 1.15, 3.0, t * 0.44 + 4.0, swing * 0.5, 2.0, -t * 0.54 + 1.8, vec2( 0.035,  0.055) * rad);
  vec2 s4 = silkShell(uv, rad * 0.91, swing * 0.72, 2.0, -t * 0.32 + 3.4, swing * 0.38, 3.0, t * 0.26 + 2.6, vec2(-0.025, -0.035) * rad);

  float veilSum = (s1.y + s2.y + s3.y * 0.9 + s4.y * 0.8) * inSphere;
  col += mix(cPeriwinkle, cGold, warmMask * 0.55) * veilSum * (0.42 + 0.15 * uCharge);

  float edgeSum = (s1.x + s2.x * 0.92 + s3.x * 0.78 + s4.x * 0.68) * inSphere;
  float crossBoost = (s1.x * s2.x + s2.x * s3.x + s1.x * s4.x) * 1.85 * inSphere;
  vec3 edgeCol = mix(cSilver, cWarmWhite, clamp(warmMask * 0.75 + crossBoost, 0.0, 1.0));
  col += edgeCol * (edgeSum * 0.32 + crossBoost * 0.48);

  // 4. Razor-sharp outer glass specular rim
  float rimSharp = exp(-abs(r - rad) / 0.0055);
  float rimSoft  = exp(-abs(r - rad) / 0.024) * smoothstep(rad + 0.04, rad - 0.09, r);
  vec3 rimCol = mix(cSilver * 0.88, cWarmWhite, clamp(warmMask * 0.96, 0.0, 1.0));
  vec3 rimGlow = mix(cPeriwinkle, cGold, clamp(warmMask * 1.15, 0.0, 1.0));

  col += rimCol * rimSharp * (0.38 + 0.72 * warmMask);
  col += rimGlow * rimSoft * (0.14 + 0.42 * warmMask);

  // 5. Velvety warm cream-gold core that swells brightly on hold
  float pulse = 0.9 + 0.08 * sin(uTime * 1.1) + 0.65 * uCharge;
  float coreTight = exp(-r * r / (0.0055 + 0.012 * uCharge));
  float coreMid   = exp(-r * r / (0.028 + 0.045 * uCharge));
  col += cWarmWhite * coreTight * 0.74 * pulse;
  col += cGold * coreMid * 0.44 * pulse;

  float dither = (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  col = clamp(col + dither, 0.0, 1.0);
  // Pure light-derived alpha: dark obsidian core stays crystal transparent over #000000!
  float alpha = clamp(max(max(col.r, col.g), col.b) * 1.15 + inSphere * 0.14, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
}
`;

export function mountGlossyOrb(canvas, getCharge, reducedQuery) {
  const ctx = buildWebGL(canvas, ORB_FRAG_SRC, { alpha: true, premultipliedAlpha: true });
  if (!ctx) return () => {};
  const { gl, prog } = ctx;
  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uTime = gl.getUniformLocation(prog, 'uTime');
  const uCharge = gl.getUniformLocation(prog, 'uCharge');

  let elapsed = 2.4;
  let last = performance.now();
  let raf = 0;
  let active = true;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 300;
    const h = canvas.clientHeight || 300;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
    render(0);
  }

  function render(dt) {
    if (!reducedQuery.matches) elapsed += dt;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, elapsed);
    gl.uniform1f(uCharge, getCharge());
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function loop(now) {
    if (!active || document.hidden || reducedQuery.matches) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    render(dt);
    raf = requestAnimationFrame(loop);
  }

  function setRunning(on) {
    active = on;
    cancelAnimationFrame(raf);
    last = performance.now();
    if (active && !document.hidden && !reducedQuery.matches) {
      render(0.016);
      raf = requestAnimationFrame(loop);
    }
  }

  new ResizeObserver(resize).observe(canvas);
  document.addEventListener('visibilitychange', () => setRunning(active));
  reducedQuery.addEventListener('change', () => setRunning(active));
  resize();
  setRunning(true);
  return { setRunning, renderOnce: () => render(0) };
}

/* ----------------------------------------------------------- 3. THE LAMP (the home page's background) */

// One warm lamp in a dark room: a soft pool of light that follows the pointer,
// slow haze drifting through it, a few motes of dust catching the light, and an
// ember glow low on the horizon. As the hour goes on (uNight) the lamp burns
// redder and lower; uDark puts it out. Drawn at half resolution, 30 fps.
const FIELD_FRAG_SRC = `
precision mediump float;

uniform vec2 uRes;
uniform float uTime;
uniform vec2 uLight;   // 0..1, where the lamp is
uniform float uNight;  // 0 = 10:30 PM .. 1 = bedtime
uniform vec3 uTint;    // the chosen sound's colour
uniform float uTintAmt;
uniform float uDark;   // 0 = lit .. 1 = out

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * asp, uv.y);
  vec2 L = vec2(uLight.x * asp, uLight.y);
  float t = uTime;

  // Haze, slowly rising.
  vec2 q = p * 1.5 + vec2(0.0, -t * 0.018);
  float h = fbm(q + 1.3 * fbm(q * 1.6 + vec2(t * 0.025, 0.0)));

  vec3 amber = vec3(1.0, 0.55, 0.22);
  vec3 ember = vec3(0.92, 0.24, 0.09);
  vec3 lampCol = mix(amber, ember, smoothstep(0.0, 1.0, uNight));
  lampCol = mix(lampCol, uTint, uTintAmt);

  float d = length(p - L);
  float pool = exp(-d * d * 2.6);
  float core = exp(-d * d * 24.0);

  // Ember glow on the horizon, sinking as the hour goes.
  float hy = mix(0.02, -0.22, uNight);
  float band = exp(-pow((uv.y - hy) * 3.0, 2.0)) * (0.65 + 0.35 * sin(uv.x * 3.0 + t * 0.05));

  vec3 col = vec3(0.028, 0.013, 0.010);
  col += lampCol * pool * (0.20 + 0.30 * h) * (1.0 - 0.45 * uNight);
  col += lampCol * core * 0.07;
  col += mix(ember, vec3(0.38, 0.06, 0.04), uNight) * band * (0.22 + 0.28 * h) * (1.0 - 0.35 * uNight);

  // Dust in the light.
  vec2 g = p * 16.0 + vec2(sin(t * 0.07) * 0.6, -t * 0.22);
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float r = hash(id);
  vec2 off = vec2(hash(id + 3.1) - 0.5, hash(id + 7.7) - 0.5) * 0.6;
  float mote = smoothstep(0.07, 0.0, length(f - off)) * step(0.84, r) * (0.45 + 0.55 * sin(t * 1.3 + r * 40.0));
  col += lampCol * mote * (0.25 + pool * 0.9);

  // Vignette, the lamp going out, and grain so the dark never bands.
  col *= 1.0 - 0.55 * pow(length(uv - 0.5) * 1.25, 2.0);
  col *= 1.0 - uDark;
  col += (hash(gl_FragCoord.xy + fract(t * 7.0) * 91.0) - 0.5) * 0.022;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;

export function mountLampField(canvas, getState, reducedQuery) {
  const ctx = buildWebGL(canvas, FIELD_FRAG_SRC, { alpha: false });
  if (!ctx) return null;
  const { gl, prog } = ctx;
  const u = (name) => gl.getUniformLocation(prog, name);
  const uRes = u('uRes'), uTime = u('uTime'), uLight = u('uLight'), uNight = u('uNight');
  const uTint = u('uTint'), uTintAmt = u('uTintAmt'), uDark = u('uDark');

  let elapsed = 3;
  let last = performance.now();
  let lastDraw = 0;
  let raf = 0;
  let running = true;

  function resize() {
    const scale = Math.min(window.devicePixelRatio || 1, 2) * 0.5;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    draw();
  }

  function draw() {
    const s = getState();
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, elapsed);
    gl.uniform2f(uLight, s.light[0], s.light[1]);
    gl.uniform1f(uNight, s.night);
    gl.uniform3f(uTint, s.tint[0], s.tint[1], s.tint[2]);
    gl.uniform1f(uTintAmt, s.tintAmt);
    gl.uniform1f(uDark, s.dark);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - lastDraw < 32) return;
    const dt = Math.min(0.06, (now - last) / 1000);
    last = now;
    lastDraw = now;
    if (!reducedQuery.matches) elapsed += dt;
    draw();
  }

  function setRunning(on) {
    running = on;
    cancelAnimationFrame(raf);
    last = performance.now();
    if (running && !document.hidden) raf = requestAnimationFrame(loop);
  }

  new ResizeObserver(resize).observe(canvas);
  document.addEventListener('visibilitychange', () => setRunning(running));
  resize();
  setRunning(true);
  return { setRunning, draw };
}

/* ----------------------------------------------------------- 4. AUTHENTIC MINDTANGLE (src/ui/rn/MindTangle.tsx) */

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
