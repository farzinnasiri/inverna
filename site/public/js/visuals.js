/* Inverna Visual Engine — Lightweight GPU WebGL Shaders + Authentic MindTangle Port
 * - Single shared WebGL descent field: breathLight hold charge/wave -> velvet obsidian -> warm hearth floor
 * - Glossy crystal-clear Volumetric Silk-Shell Orb (fixed: zero matte interior haze, sharp specular glass dome)
 * - Crossing Silk-Light Horizon Waveform (paused automatically when off-screen)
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

/* ----------------------------------------------------------- 1. SINGLE WEBGL DESCENT FIELD */

const SKY_FRAG_SRC = `
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uScroll;    // 0..1 descent progress
uniform float uReveal;    // 0 = pure #000000 blackout, 1 = revealed
uniform vec4 uBreath;     // xy = orb center (width-norm), z = hold charge 0..1, w = count beat 0..1
uniform vec4 uWave;       // x = wave radius, y = amp, z = progress 0..1

const float PI = 3.14159265;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.02 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}

// Exact breathLight from src/ui/rn/backdrop/fieldShader.ts — grows brighter, whiter, shining on hold, then sweeps out
vec3 breathLight(vec2 p, vec3 base) {
  vec2 q = p - uBreath.xy;
  float d = length(q);
  float ch = uBreath.z;
  float fl = uBreath.w;

  vec3 warm = vec3(0.86, 0.70, 0.44);
  vec3 pale = vec3(0.92, 0.90, 1.00);

  if (ch > 0.001 || fl > 0.001) {
    float e = max(ch, 0.45 * fl);
    float beat = 1.0 + 0.52 * fl;
    float core = exp(-d * d / (0.002 + 0.011 * e));
    float halo = exp(-d * d / (0.025 + 0.16 * e));
    vec3 c = mix(mix(warm, pale, e * 0.7), vec3(1.0), 0.25 + 0.55 * e * e);
    float a = (0.95 * core + 0.42 * halo) * e * beat;
    float shine = smoothstep(0.18, 1.0, e);
    float ang = atan(q.y, q.x);
    float rays = pow(0.5 + 0.5 * cos(ang * 6.0 + uTime * 0.3), 12.0) * exp(-d / (0.07 + 0.26 * e));
    float streak = exp(-q.y * q.y / 0.00009) * exp(-abs(q.x) / (0.14 + 0.36 * e));
    a += shine * beat * (0.36 * rays + 0.52 * streak);
    base += c * clamp(a, 0.0, 1.0);
  }

  float amp = uWave.y;
  if (amp > 0.001) {
    // ONE single clean organic wave (zero secondary echo wave!)
    float R = uWave.x;
    float dw = d + (fbm(p * 3.0 + vec2(R * 1.4, uTime * 0.08)) - 0.5) * 0.06;
    float kb = (dw - R) / 0.15;
    float kr = (dw - R) / 0.028;
    float band = exp(-kb * kb);
    float rim = exp(-kr * kr);
    vec3 c = mix(mix(warm, vec3(1.0), 0.35), pale, smoothstep(0.0, 1.1, dw));
    base += c * clamp((0.36 * band + 0.50 * rim) * amp, 0.0, 1.0);
    float flash = exp(-uWave.z * 7.5) * exp(-d * d / 0.032);
    base += mix(warm, vec3(1.0), 0.55) * clamp(0.75 * flash * amp, 0.0, 1.0);
  }
  return base;
}

void main() {
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = fc / uRes.x;
  float asp = uRes.y / uRes.x;

  vec3 col = vec3(0.0);

  if (uReveal > 0.001) {
    // Slow down ambient drift as you descend deeper into the evening
    float drift = uTime * mix(0.012, 0.004, uScroll);
    float vel = fbm(p * 1.6 + vec2(drift, -drift * 0.6));

    // Colour temperature warms naturally from velvet obsidian-indigo -> warm dusk -> deep amber floor
    vec3 cTop  = vec3(0.14, 0.12, 0.30);
    vec3 cMid  = vec3(0.20, 0.14, 0.28);
    vec3 cWarm = vec3(0.42, 0.20, 0.09);

    vec3 atm = mix(cTop, cMid, smoothstep(0.15, 0.58, uScroll));
    atm = mix(atm, cWarm, smoothstep(0.58, 0.96, uScroll));

    // Gentle dimming toward the quiet floor (last layer is the calmest, darkest screen)
    float dimFactor = mix(1.0, 0.68, smoothstep(0.75, 1.0, uScroll));

    col += atm * (0.14 * vel) * dimFactor;

    // Subtle Hearth warmth breathing low at the bottom in the deeper half of the page
    float hearthW = smoothstep(0.55, 0.92, uScroll);
    if (hearthW > 0.01) {
      float y = asp - p.y;
      float warp = fbm(vec2(p.x * 2.8, y * 2.0 - uTime * 0.18));
      float center = 0.55 + 0.45 * (1.0 - smoothstep(0.1, 0.6, abs(p.x - 0.5)));
      float bed = exp(-y * 3.4) * (0.14 + 0.12 * warp) * center * hearthW * dimFactor;
      col += vec3(0.72, 0.36, 0.14) * bed;
    }

    col *= uReveal;
  }

  col = breathLight(p, col);

  // Subtle dither to keep #000000 OLED gradients completely band-free
  float dither = (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(col + dither, 0.0, 1.0), 1.0);
}
`;

export function mountDescentSky(canvas, getState, reducedQuery) {
  const ctx = buildWebGL(canvas, SKY_FRAG_SRC, { alpha: false });
  if (!ctx) return () => {};
  const { gl, prog } = ctx;
  const u = {
    res: gl.getUniformLocation(prog, 'uRes'),
    time: gl.getUniformLocation(prog, 'uTime'),
    scroll: gl.getUniformLocation(prog, 'uScroll'),
    reveal: gl.getUniformLocation(prog, 'uReveal'),
    breath: gl.getUniformLocation(prog, 'uBreath'),
    wave: gl.getUniformLocation(prog, 'uWave'),
  };

  let start = performance.now();
  let lastDraw = 0;
  let raf = 0;
  let revealSmooth = 0;
  let chargeSmooth = 0;
  let wasEntered = false;
  let waveStart = -1;

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    // Soft atmospheric field runs at 0.65 scale for rock-solid zero-jank scrolling on mobile & tablet
    const sc = 0.65;
    canvas.width = Math.max(1, Math.round(w * sc));
    canvas.height = Math.max(1, Math.round(h * sc));
    gl.viewport(0, 0, canvas.width, canvas.height);
    render(performance.now());
  }

  function render(now) {
    const t = reducedQuery.matches ? 1.5 : (now - start) / 1000;
    const st = getState();
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const asp = h / Math.max(1, w);

    if (st.entered && !wasEntered) {
      wasEntered = true;
      if (st.withWave && !reducedQuery.matches) waveStart = t;
      else revealSmooth = 1;
    }
    if (st.entered) {
      revealSmooth += (1 - revealSmooth) * (reducedQuery.matches ? 1 : 0.085);
    } else {
      revealSmooth = 0;
    }

    // Smoothly decay hold charge into the wave instead of snapping 1 -> 0 in a single frame
    const targetCharge = st.holdProgress || 0;
    chargeSmooth += (targetCharge - chargeSmooth) * (targetCharge > chargeSmooth ? 0.35 : 0.14);

    let waveR = 0;
    let waveAmp = 0;
    let waveProg = 0;
    if (waveStart >= 0) {
      const age = t - waveStart;
      const dur = 1.15;
      if (age < dur) {
        waveProg = age / dur;
        const eased = 1 - Math.pow(1 - waveProg, 2.4);
        waveR = eased * Math.hypot(1, asp) * 1.15;
        waveAmp = Math.sin(Math.PI * Math.pow(waveProg, 0.72)) * (1 - waveProg * 0.4);
      } else {
        waveStart = -1;
      }
    }

    const ox = (st.orbCenter ? st.orbCenter.x : w * 0.5) / Math.max(1, w);
    const oy = (st.orbCenter ? st.orbCenter.y : h * 0.5) / Math.max(1, w);

    gl.useProgram(prog);
    gl.uniform2f(u.res, canvas.width, canvas.height);
    gl.uniform1f(u.time, t);
    gl.uniform1f(u.scroll, st.scrollFrac || 0);
    gl.uniform1f(u.reveal, revealSmooth);
    gl.uniform4f(u.breath, ox, oy, chargeSmooth, st.holdBeat || 0);
    gl.uniform4f(u.wave, waveR, waveAmp, waveProg, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  function loop(now) {
    if (document.hidden || reducedQuery.matches) return;
    // Cap ambient sky to ~32fps during normal scroll; full 60fps during active hold/wave!
    const st = getState();
    const minInterval = (st.holdProgress > 0 || waveStart >= 0) ? 14 : 30;
    if (now - lastDraw >= minInterval) {
      render(now);
      lastDraw = now;
    }
    raf = requestAnimationFrame(loop);
  }

  function refresh() {
    cancelAnimationFrame(raf);
    render(performance.now());
    if (!document.hidden && !reducedQuery.matches) raf = requestAnimationFrame(loop);
  }

  new ResizeObserver(resize).observe(canvas);
  document.addEventListener('visibilitychange', refresh);
  reducedQuery.addEventListener('change', refresh);
  resize();
  refresh();
  return refresh;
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

/* ----------------------------------------------------------- 3. CROSSING SILK-LIGHT HORIZON WAVEFORM */

const WAVE_FRAG_SRC = `
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform float uCalm; // 0..1 as MindTangle untangles

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float x = uv.x;
  float y = uv.y;
  float t = uTime;

  // Living, visibly flowing counter-drifting silk swells so the crossing golden flare glides organically!
  float w1 = 0.46
    + 0.21 * sin(x * 4.35 - t * 0.72 + 0.9)
    + 0.05 * cos(x * 7.4 + t * 0.48);
  float w2 = 0.45
    + 0.18 * sin(x * 3.95 + t * 0.56 - 1.25)
    + 0.20 * smoothstep(0.54, 1.02, x)
    + 0.04 * sin(x * 6.4 - t * 0.42);
  float w3 = 0.40
    + 0.12 * sin(x * 3.6 - t * 0.34 + 0.4);

  float gap = abs(w1 - w2);
  float crossCore = exp(-gap * gap / 0.0014);
  float crossWide = exp(-gap * gap / 0.014);

  float edgeFade = smoothstep(0.0, 0.06, x) * smoothstep(1.0, 0.94, x);
  float topFade  = smoothstep(1.0, 0.88, y);
  float botFade  = smoothstep(0.0, 0.16, y);

  vec3 cSilk  = vec3(0.22, 0.22, 0.36);
  vec3 cCrest = vec3(0.66, 0.64, 0.82);
  vec3 cGold  = vec3(0.92, 0.65, 0.40);
  vec3 cFlare = vec3(1.00, 0.88, 0.68);

  vec3 col = vec3(0.0);

  float d1 = w1 - y;
  float sheet1 = d1 > 0.0 ? exp(-d1 * 5.2) * 0.40 : exp(d1 * 32.0) * 0.05;
  float crest1 = exp(-abs(d1) * 104.0);

  float d2 = w2 - y;
  float sheet2 = d2 > 0.0 ? exp(-d2 * 4.9) * 0.42 : exp(d2 * 30.0) * 0.05;
  float crest2 = exp(-abs(d2) * 100.0);

  float d3 = w3 - y;
  float sheet3 = d3 > 0.0 ? exp(-d3 * 6.2) * 0.18 : 0.0;
  float crest3 = exp(-abs(d3) * 116.0) * 0.28;

  col += mix(cSilk, cGold * 0.45, crossWide * 0.42) * sheet1;
  col += mix(cSilk * 1.06, cGold * 0.50, crossWide * 0.46) * sheet2;
  col += cSilk * sheet3;

  col += mix(cCrest, cFlare, crossWide * 0.86) * crest1 * (0.28 + 0.56 * crossWide);
  col += mix(cCrest, cFlare, crossWide * 0.90) * crest2 * (0.32 + 0.62 * crossWide);
  col += cCrest * crest3 * 0.22;

  float dMid = abs(y - 0.5 * (w1 + w2));
  col += cFlare * exp(-dMid * dMid / 0.00055) * crossCore * (0.58 + 0.2 * uCalm);
  col += cGold * exp(-dMid * dMid / 0.0095) * crossWide * (0.26 + 0.1 * uCalm);

  float mask = edgeFade * topFade * botFade;
  float dither = (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  col = clamp(col * mask + dither, 0.0, 1.0);
  float alpha = clamp(max(max(col.r, col.g), col.b) * 1.35, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
}
`;

export function mountHorizonRibbon(canvas, getCalm, reducedQuery) {
  const ctx = buildWebGL(canvas, WAVE_FRAG_SRC, { alpha: true, premultipliedAlpha: true });
  if (!ctx) return () => {};
  const { gl, prog } = ctx;
  const uRes = gl.getUniformLocation(prog, 'uRes');
  const uTime = gl.getUniformLocation(prog, 'uTime');
  const uCalm = gl.getUniformLocation(prog, 'uCalm');

  let elapsed = 0;
  let last = performance.now();
  let raf = 0;
  let visible = true;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || 170;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
    draw(0);
  }

  function draw(dt) {
    if (!reducedQuery.matches) elapsed += dt;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, elapsed);
    gl.uniform1f(uCalm, getCalm());
    gl.drawArrays(gl.TRIANGLES, 0, 6);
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
