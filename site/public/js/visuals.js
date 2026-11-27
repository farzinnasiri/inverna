/* Inverna Authentic Visual Engine — Direct WebGL + Particle Port of the iOS App
 * Ported directly from:
 *   - src/ui/rn/backdrop/fieldShader.ts (sDelta, sStarfield, sNocturne, sHearth, breathLight)
 *   - src/ui/rn/backdrop/draw.ts & upper.ts (additive sprite atlas, plucked strings, delta rings)
 *   - src/core/backdrop/scenes.ts (exact calibrated SCENE_PALETTES over true #000000 OLED black)
 *   - src/ui/rn/sound/LensLightCanvas.tsx (harmonograph lens rings & SweepGradient rim light)
 *   - src/ui/rn/sound/RibbonCanvas.tsx (5-strand harmonic sound ribbon)
 */

// Exact SCENE_PALETTES from src/core/backdrop/scenes.ts (0..1 RGB)
const SCENE_PAL = {
  delta: {
    canopy: [0x30 / 255, 0x23 / 255, 0x6b / 255],
    mid: [0x58 / 255, 0x40 / 255, 0xa8 / 255],
    horizon: [0x22 / 255, 0x1a / 255, 0x4c / 255],
    caustic: [0xc7 / 255, 0xb6 / 255, 0xfa / 255],
    detail: [0xef / 255, 0xe8 / 255, 0xff / 255],
  },
  classical: {
    canopy: [0x35 / 255, 0x28 / 255, 0x6c / 255],
    mid: [0x6b / 255, 0x4a / 255, 0xa4 / 255],
    horizon: [0x5b / 255, 0x3a / 255, 0x72 / 255],
    caustic: [0xe9 / 255, 0xd0 / 255, 0xaa / 255],
    detail: [0xf8 / 255, 0xec / 255, 0xd8 / 255],
  },
  fire: {
    canopy: [0x5e / 255, 0x26 / 255, 0x12 / 255],
    mid: [0xb9 / 255, 0x58 / 255, 0x1f / 255],
    horizon: [0xa2 / 255, 0x43 / 255, 0x18 / 255],
    caustic: [0xf4 / 255, 0xc0 / 255, 0x7c / 255],
    detail: [0xff / 255, 0xe5 / 255, 0xb8 / 255],
  },
};

// Watchmaker Ink & Brass tokens from src/design/tokens.ts
const BRASS_HEX = '#C2A15F';
const BRASS_RGB = [194, 161, 95];
const DELTA_LIGHT = [239, 232, 255];
const DELTA_BOUNCE = [136, 114, 212];

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (t) => t * t * (3 - 2 * t);
const rgba255 = (rgb, a) => `rgba(${rgb[0] | 0}, ${rgb[1] | 0}, ${rgb[2] | 0}, ${clamp01(a)})`;
const h1 = (n) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/* ----------------------------------------------------------- 1. REAL WEBGL FIELD SHADER (fieldShader.ts) */

const VERT_SRC = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;

uniform vec2 uRes;
uniform float uTime;
uniform vec2 uOrb;       // Exact orb center in width-normalized coords (x: 0..1, y: 0..asp)
uniform float uPulse;    // Deep Delta breath pulse 0..1
uniform float uWDelta;   // Scroll weight: Deep Delta (Hero)
uniform float uWNoct;    // Scroll weight: Nocturne (How it works)
uniform float uWHearth;  // Scroll weight: Hearth (Games & close)
uniform float uReveal;   // 0 = pure #000000 blackout, 1 = full revealed sky
uniform float uIntensity;
uniform vec4 uStrings[4]; // 13 Nocturne string energies packed into 4 vec4s
uniform vec4 uBreath;    // xy = orb center, z = hold charge 0..1, w = flare 0..1
uniform vec4 uWave;      // x = wave radius, y = amp, z = progress 0..1

const float PI = 3.14159265;

// Exact SCENE_PALETTES from src/core/backdrop/scenes.ts
const vec3 D_CAUSTIC = vec3(0.780, 0.714, 0.980);
const vec3 D_DETAIL  = vec3(0.937, 0.910, 1.000);
const vec3 D_MID     = vec3(0.345, 0.251, 0.659);
const vec3 D_CANOPY  = vec3(0.188, 0.137, 0.420);

const vec3 N_CAUSTIC = vec3(0.914, 0.816, 0.667);
const vec3 N_DETAIL  = vec3(0.973, 0.925, 0.847);
const vec3 N_MID     = vec3(0.420, 0.290, 0.643);
const vec3 N_HORIZ   = vec3(0.357, 0.227, 0.447);

const vec3 H_CAUSTIC = vec3(0.957, 0.753, 0.486);
const vec3 H_DETAIL  = vec3(1.000, 0.898, 0.722);
const vec3 H_MID     = vec3(0.725, 0.345, 0.122);
const vec3 H_HORIZ   = vec3(0.635, 0.263, 0.094);

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}

vec4 lit(vec3 c, float a) {
  float k = clamp(a, 0.0, 1.0);
  return vec4(c * k, k);
}

vec4 over(vec4 top, vec4 bottom) {
  return top + bottom * (1.0 - top.a);
}

vec4 glow(vec4 base, vec3 c, float a) {
  float k = clamp(a, 0.0, 1.0);
  return vec4(base.rgb + c * k, min(1.0, base.a + k));
}

// Scene 0: Deep Delta + subtle Starfield band (centered on the actual Orb!)
vec4 sDelta(vec2 p, float asp) {
  vec2 o = uOrb;
  float d = length(p - o);
  float r = uPulse * 1.45;
  float k = (d - r) / (0.045 + 0.09 * uPulse);
  float ring = exp(-k * k) * pow(1.0 - uPulse, 1.55);

  // Velvet dark fBm atmosphere (from sDelta)
  float velvet = fbm(p * 1.7 + vec2(uTime * 0.006, -uTime * 0.004));
  float heart = exp(-d * 2.8) * 0.14 * (0.65 + 0.35 * cos(2.0 * PI * uPulse));

  // Subtle galactic dust band turning slowly around the orb (from sStarfield)
  float ang = uTime * 0.004;
  float cs = cos(ang);
  float sn = sin(ang);
  vec2 q = p - o;
  q = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y);
  vec2 dir = vec2(0.84, 0.54);
  float dist = dot(q, vec2(-dir.y, dir.x));
  float along = dot(q, dir);
  float band = exp(-dist * dist / 0.065);
  float dust = fbm(vec2(along * 3.0, dist * 6.0) + 11.0);
  float lanes = smoothstep(0.5, 0.76, fbm(vec2(along * 5.0, dist * 12.0) + 3.0));
  float nebula = band * (0.04 + 0.14 * dust) * (1.0 - 0.65 * lanes);

  vec4 acc = lit(D_CANOPY, 0.16 * velvet);
  acc = over(lit(mix(D_MID, D_CAUSTIC, dust * 0.5), nebula), acc);
  acc = over(lit(D_MID, heart), acc);
  return over(lit(mix(D_DETAIL, D_CAUSTIC, 0.55), ring * 0.16), acc);
}

float stringGlow(vec2 p, float y, float k, float e) {
  float xb = 0.08 + 0.84 * k / 12.0;
  float xt = 0.5 + (xb - 0.5) * 0.68;
  float x = mix(xt, xb, y);
  float d = (p.x - x) / 0.022;
  return e * exp(-d * d);
}

// Scene 1: Nocturne (exact sNocturne from fieldShader.ts — warm room glow + glowing plucked strings)
vec4 sNocturne(vec2 p, float asp) {
  float y = clamp(p.y / asp, 0.0, 1.0);
  float room = fbm(p * 1.9 + vec2(uTime * 0.005, -uTime * 0.004));
  vec4 acc = lit(mix(N_HORIZ, N_MID, 0.45), 0.14 * room * (0.4 + 0.6 * y));
  acc = over(lit(mix(N_HORIZ, N_CAUSTIC, 0.35), 0.24 * exp(-(asp - p.y) * 3.8)), acc);

  float g = 0.0;
  g += stringGlow(p, y, 0.0, uStrings[0].x);
  g += stringGlow(p, y, 1.0, uStrings[0].y);
  g += stringGlow(p, y, 2.0, uStrings[0].z);
  g += stringGlow(p, y, 3.0, uStrings[0].w);
  g += stringGlow(p, y, 4.0, uStrings[1].x);
  g += stringGlow(p, y, 5.0, uStrings[1].y);
  g += stringGlow(p, y, 6.0, uStrings[1].z);
  g += stringGlow(p, y, 7.0, uStrings[1].w);
  g += stringGlow(p, y, 8.0, uStrings[2].x);
  g += stringGlow(p, y, 9.0, uStrings[2].y);
  g += stringGlow(p, y, 10.0, uStrings[2].z);
  g += stringGlow(p, y, 11.0, uStrings[2].w);
  g += stringGlow(p, y, 12.0, uStrings[3].x);

  return over(lit(mix(N_CAUSTIC, N_DETAIL, 0.45), g * 0.28), acc);
}

// Scene 2: Hearth (exact sHearth domain-warped fBm flame bed from fieldShader.ts)
vec4 sHearth(vec2 p, float asp) {
  float y = asp - p.y;
  float warp = fbm(vec2(p.x * 3.0, y * 2.2 - uTime * 0.32));
  float tongue = fbm(vec2(p.x * 4.2 + warp * 1.5, y * 3.1 - uTime * 0.54));
  float centre = 0.58 + 0.42 * (1.0 - smoothstep(0.08, 0.62, abs(p.x - 0.5)));
  float h = (0.09 + 0.24 * tongue) * centre;
  float body = 1.0 - smoothstep(h - 0.07, h + 0.14, y);
  vec3 col = mix(H_CAUSTIC, H_HORIZ, smoothstep(0.0, h + 0.12, y));
  float shimmer = (1.0 - smoothstep(0.08, 0.58, y)) * smoothstep(0.52, 0.82, fbm(vec2(p.x * 6.5, y * 4.8 - uTime * 0.45))) * 0.085;
  float emberHaze = exp(-y * 2.4) * 0.16 * centre;
  vec4 acc = lit(H_MID, emberHaze);
  acc = over(lit(H_DETAIL, shimmer), acc);
  return over(lit(col, body * (0.28 + 0.24 * warp)), acc);
}

// Exact breathLight from fieldShader.ts (anamorphic lens charge + ragged organic fBm light wave)
vec4 breathLight(vec2 p, vec3 warm, vec3 pale, vec4 col) {
  vec2 q = p - uBreath.xy;
  float d = length(q);
  float ch = uBreath.z;
  float fl = uBreath.w;

  if (ch > 0.001 || fl > 0.001) {
    float e = max(ch, 0.45 * fl);
    float beat = 1.0 + 0.55 * fl;
    float core = exp(-d * d / (0.0016 + 0.0075 * e));
    float halo = exp(-d * d / (0.018 + 0.11 * e));
    vec3 c = mix(mix(warm, pale, e), vec3(1.0), 0.25 + 0.5 * e * e);
    float a = (0.9 * core + 0.38 * halo) * e * beat;
    float shine = smoothstep(0.2, 1.0, e);
    float ang = atan(q.y, q.x);
    float rays = pow(0.5 + 0.5 * cos(ang * 6.0 + uTime * 0.35), 14.0) * exp(-d / (0.055 + 0.2 * e));
    float streak = exp(-q.y * q.y / 0.000055) * exp(-abs(q.x) / (0.11 + 0.28 * e));
    a += shine * beat * (0.34 * rays + 0.46 * streak);
    col = glow(col, c, a);
  }

  float amp = uWave.y;
  if (amp > 0.001) {
    float R = uWave.x;
    float dw = d + (fbm(p * 3.2 + vec2(R * 1.5, uTime * 0.1)) - 0.5) * 0.075;
    float kb = (dw - R) / 0.14;
    float kr = (dw - R) / 0.026;
    float band = exp(-kb * kb);
    float rim = exp(-kr * kr);
    float R2 = R * 0.78 - 0.04;
    float ke = (dw - R2) / 0.036;
    float echo = R2 > 0.0 ? exp(-ke * ke) : 0.0;
    float inside = 1.0 - smoothstep(R - 0.03, R + 0.05, dw);
    float trail = inside * exp(-(R - dw) / 0.42);
    vec3 c = mix(mix(warm, vec3(1.0), 0.3), pale, smoothstep(0.0, 1.2, dw));
    col = glow(col, c, (0.4 * band + 0.52 * rim + 0.22 * echo + 0.15 * trail) * amp);
    float flash = exp(-uWave.z * 7.5) * exp(-d * d / 0.028);
    col = glow(col, mix(warm, vec3(1.0), 0.55), 0.85 * flash * amp);
  }
  return col;
}

void main() {
  // Flip Y so y = 0 is top (matching SkSL / DOM coordinates!)
  vec2 fc = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 p = fc / uRes.x;
  float asp = uRes.y / uRes.x;

  vec4 col = vec4(0.0);
  if (uReveal > 0.001) {
    if (uWDelta > 0.004)  col += sDelta(p, asp) * uWDelta;
    if (uWNoct > 0.004)   col += sNocturne(p, asp) * uWNoct;
    if (uWHearth > 0.004) col += sHearth(p, asp) * uWHearth;
    col *= uIntensity * uReveal;
  }

  // Breath hold charge & release light wave render over pure #000000 OLED black
  col = breathLight(p, vec3(0.761, 0.631, 0.373), D_DETAIL, col);

  // Subtle OLED-safe film dithering to eliminate dark-gradient banding completely
  float dither = (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  vec3 finalRgb = clamp(col.rgb + dither, 0.0, 1.0);
  gl_FragColor = vec4(finalRgb, 1.0);
}
`;

/* ----------------------------------------------------------- 2. Additive Sprite Atlas (from draw.ts) */

function buildSpriteAtlas() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(64, 32);
  const px = img.data;
  const sstep = (e0, e1, x) => {
    const t = clamp01((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 64; x++) {
      const cx = x + 0.5;
      const cy = y + 0.5;
      let a = 0;
      if (x < 32) {
        // Soft Gaussian glow sprite
        const r = Math.hypot(cx - 16, cy - 16) / 16;
        a = Math.exp(-r * r * 4.5) * (1 - sstep(0.85, 1, r));
      } else {
        // Crisp luminous core sprite
        const r = Math.hypot(cx - 48, cy - 16) / 13;
        a = 1 - sstep(0.65, 1, r);
      }
      const b = Math.round(clamp01(a) * 255);
      const o = (y * 64 + x) * 4;
      px[o] = 255;
      px[o + 1] = 255;
      px[o + 2] = 255;
      px[o + 3] = b;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* ----------------------------------------------------------- 3. Mount WebGL Field + Crisp Particle/String Layer */

export function mountLivingSky(glCanvas, fxCanvas, getState, reducedQuery) {
  const gl = glCanvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  const fx = fxCanvas ? fxCanvas.getContext('2d') : null;

  let prog = null;
  let u = null;

  if (gl) {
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
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (vs && fs) {
      prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.useProgram(prog);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'aPos');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        u = {
          res: gl.getUniformLocation(prog, 'uRes'),
          time: gl.getUniformLocation(prog, 'uTime'),
          orb: gl.getUniformLocation(prog, 'uOrb'),
          pulse: gl.getUniformLocation(prog, 'uPulse'),
          wDelta: gl.getUniformLocation(prog, 'uWDelta'),
          wNoct: gl.getUniformLocation(prog, 'uWNoct'),
          wHearth: gl.getUniformLocation(prog, 'uWHearth'),
          reveal: gl.getUniformLocation(prog, 'uReveal'),
          intensity: gl.getUniformLocation(prog, 'uIntensity'),
          strings: gl.getUniformLocation(prog, 'uStrings'),
          breath: gl.getUniformLocation(prog, 'uBreath'),
          wave: gl.getUniformLocation(prog, 'uWave'),
        };
      }
    }
  }

  // Tinted glow sprites cached per scene (zero per-frame gradient allocation!)
  const atlas = buildSpriteAtlas();
  function makeTintedSprite(rgb) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 32;
    const ctx = c.getContext('2d');
    ctx.drawImage(atlas, 0, 0);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = `rgb(${Math.round(rgb[0] * 255)}, ${Math.round(rgb[1] * 255)}, ${Math.round(rgb[2] * 255)})`;
    ctx.fillRect(0, 0, 64, 32);
    return c;
  }
  const sprDelta = makeTintedSprite(SCENE_PAL.delta.detail);
  const sprNoct = makeTintedSprite(SCENE_PAL.classical.caustic);
  const sprEmber = makeTintedSprite(SCENE_PAL.fire.caustic);
  const sprCore = makeTintedSprite(SCENE_PAL.fire.detail);

  // Nocturne 13 physical strings state (from sim.ts)
  const STRING_COUNT = 13;
  const strAmp = new Float32Array(STRING_COUNT);
  const strBorn = new Float32Array(STRING_COUNT).fill(-10);
  const strDecay = new Float32Array(STRING_COUNT).fill(2.4);
  const strUniform = new Float32Array(16);
  let nextPluck = 0.6;
  let pluckIdx = 3;

  // Shared particle pool: Delta starfield motes, Nocturne warm room dust, Hearth embers
  const EMBER_COUNT = 64;
  const embers = Array.from({ length: EMBER_COUNT }, (_, i) => ({
    x: h1(i + 1),
    y: h1(i + 37),
    speed: 0.025 + h1(i + 71) * 0.055,
    size: 1.4 + h1(i + 113) * 2.8,
    phase: h1(i + 149) * Math.PI * 2,
    sway: 0.015 + h1(i + 191) * 0.035,
  }));

  const STAR_COUNT = 78;
  const stars = Array.from({ length: STAR_COUNT }, (_, i) => ({
    x: h1(i + 211),
    y: h1(i + 251),
    size: 0.85 + h1(i + 293) * 1.65,
    phase: h1(i + 331) * Math.PI * 2,
    rate: 0.35 + h1(i + 373) * 0.65,
  }));

  let w = 0;
  let h = 0;
  let raf = 0;
  let startTime = performance.now();
  let revealSmooth = 0;
  let waveStart = -1;
  let wasEntered = false;
  let orbSmoothedX = 0.5;
  let orbSmoothedY = 0.5;

  function resize() {
    w = glCanvas.clientWidth || window.innerWidth;
    h = glCanvas.clientHeight || window.innerHeight;
    // Run field shader at ~1px per 1.5pt just like BackdropCanvas in the iOS app (buttery 60fps!)
    const glScale = Math.min(window.devicePixelRatio || 1, 1.0) * 0.85;
    glCanvas.width = Math.max(1, Math.round(w * glScale));
    glCanvas.height = Math.max(1, Math.round(h * glScale));
    if (gl) gl.viewport(0, 0, glCanvas.width, glCanvas.height);

    if (fxCanvas && fx) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      fxCanvas.width = Math.max(1, Math.round(w * dpr));
      fxCanvas.height = Math.max(1, Math.round(h * dpr));
      fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    render(performance.now());
  }

  function render(now) {
    const t = reducedQuery.matches ? 2.4 : (now - startTime) / 1000;
    const st = getState();
    const asp = h / Math.max(1, w);

    // Detect transition from gated -> entered to launch the real breathLight wave!
    if (st.entered && !wasEntered) {
      wasEntered = true;
      if (st.withWave && !reducedQuery.matches) {
        waveStart = t;
      } else {
        revealSmooth = 1;
      }
    }

    if (st.entered) {
      revealSmooth += (1 - revealSmooth) * (reducedQuery.matches ? 1 : 0.055);
    } else {
      revealSmooth = 0;
    }

    // Track LIVE pixel coordinates of the active Orb so Delta pulse rings & breath wave are 100% dead-center!
    const targetOrbX = (st.orbCenter ? st.orbCenter.x : w * 0.5) / Math.max(1, w);
    const targetOrbY = ((st.orbCenter ? st.orbCenter.y : h * 0.5) / Math.max(1, w));
    if (!st.entered || reducedQuery.matches) {
      orbSmoothedX = targetOrbX;
      orbSmoothedY = targetOrbY;
    } else {
      orbSmoothedX += (targetOrbX - orbSmoothedX) * 0.14;
      orbSmoothedY += (targetOrbY - orbSmoothedY) * 0.14;
    }

    // Clean, non-clashing scroll weights across 3 pure Inverna scenes:
    // 0.00..0.38: Deep Delta  |  0.34..0.72: Nocturne  |  0.68..1.00: Hearth
    const sf = st.scrollFrac;
    const wDelta = 1 - smooth(clamp01((sf - 0.14) / 0.28));
    const wNoct = smooth(clamp01((sf - 0.18) / 0.24)) * (1 - smooth(clamp01((sf - 0.58) / 0.24)));
    const wHearth = smooth(clamp01((sf - 0.56) / 0.26));

    // Step slow musical Nocturne string plucks (matching sim.ts pluck cadence)
    if (wNoct > 0.05 && t >= nextPluck) {
      const pattern = [2, 6, 9, 4, 10, 5, 7, 3, 11, 8, 1];
      const k = pattern[pluckIdx % pattern.length];
      pluckIdx++;
      strAmp[k] = 0.72 + 0.28 * h1(pluckIdx * 7);
      strBorn[k] = t;
      strDecay[k] = 2.6 + 1.4 * h1(pluckIdx * 13);
      nextPluck = t + 1.15 + 0.85 * h1(pluckIdx * 19);
    }

    for (let k = 0; k < STRING_COUNT; k++) {
      const age = t - strBorn[k];
      strUniform[k] = age >= 0 ? strAmp[k] * Math.exp(-age / strDecay[k]) : 0;
    }

    // Breath wave state (from sim.ts: WAVE_SECONDS = 2.6s)
    let waveR = 0;
    let waveAmp = 0;
    let waveProg = 0;
    if (waveStart >= 0) {
      const age = t - waveStart;
      const dur = 2.4;
      if (age < dur) {
        waveProg = age / dur;
        const eased = 1 - Math.pow(1 - waveProg, 2.2);
        waveR = eased * Math.hypot(1, asp) * 1.15;
        waveAmp = Math.sin(Math.PI * Math.pow(waveProg, 0.7)) * (1 - waveProg * 0.45);
      } else {
        waveStart = -1;
      }
    }

    const pulse = (t * 0.105) % 1;
    const intensity = st.playing ? 1.12 : 0.92;

    /* --- PASS 1: WebGL Fragment Shader (fieldShader.ts) --- */
    if (gl && prog && u) {
      gl.useProgram(prog);
      gl.uniform2f(u.res, glCanvas.width, glCanvas.height);
      gl.uniform1f(u.time, t);
      gl.uniform2f(u.orb, orbSmoothedX, orbSmoothedY);
      gl.uniform1f(u.pulse, pulse);
      gl.uniform1f(u.wDelta, wDelta);
      gl.uniform1f(u.wNoct, wNoct);
      gl.uniform1f(u.wHearth, wHearth);
      gl.uniform1f(u.reveal, revealSmooth);
      gl.uniform1f(u.intensity, intensity);
      gl.uniform4fv(u.strings, strUniform);
      gl.uniform4f(u.breath, orbSmoothedX, orbSmoothedY, st.holdProgress || 0, waveAmp > 0.2 ? waveAmp * 0.6 : 0);
      gl.uniform4f(u.wave, waveR, waveAmp, waveProg, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    /* --- PASS 2: Crisp Structures & Additive Particles (draw.ts + upper.ts) --- */
    if (!fx) return;
    fx.clearRect(0, 0, w, h);
    if (revealSmooth < 0.02) return;

    const vis = revealSmooth * intensity;

    // 2A. Deep Delta: Fine pulse rings centered EXACTLY on the Hero Orb + crisp starlight motes
    if (wDelta > 0.03) {
      const ox = orbSmoothedX * w;
      const oy = orbSmoothedY * w;
      for (let echo = 0; echo < 2; echo++) {
        const p = (pulse + 1 - echo * 0.18) % 1;
        const r = p * Math.max(w, h) * 0.92;
        if (r < 64) continue;
        const a = Math.pow(1 - p, 1.65) * (echo === 0 ? 0.24 : 0.1) * wDelta * vis;
        fx.strokeStyle = rgba255([218, 206, 255], a);
        fx.lineWidth = echo === 0 ? 1.05 : 0.75;
        fx.beginPath();
        fx.arc(ox, oy, r, 0, Math.PI * 2);
        fx.stroke();
      }

      fx.save();
      fx.globalCompositeOperation = 'lighter';
      for (const s of stars) {
        const tw = 0.45 + 0.55 * Math.sin(t * s.rate + s.phase);
        const a = (0.12 + 0.34 * tw) * wDelta * vis;
        const px = s.x * w;
        const py = s.y * h;
        const gs = s.size * 5.2;
        fx.globalAlpha = a * 0.48;
        fx.drawImage(sprDelta, 0, 0, 32, 32, px - gs, py - gs, gs * 2, gs * 2);
        fx.globalAlpha = a * 0.85;
        fx.drawImage(sprDelta, 32, 0, 32, 32, px - s.size, py - s.size, s.size * 2, s.size * 2);
      }
      fx.restore();
    }

    // 2B. Nocturne: 13 Physically Plucked Vibrating Strings (exact drawStrings from draw.ts!)
    if (wNoct > 0.03) {
      const SEG = 26;
      const y0 = -0.02 * h;
      const span = 1.04 * h;
      for (let k = 0; k < STRING_COUNT; k++) {
        const e = strUniform[k];
        const age = Math.max(0, t - strBorn[k]);
        const xb = w * (0.08 + 0.84 * (k / 12));
        const xt = w * 0.5 + (xb - w * 0.5) * 0.68;
        // Whisper-quiet when silent (0.045), bright warm cream when plucked!
        const a = (0.04 + 0.48 * e) * wNoct * vis;
        fx.strokeStyle = rgba255([248, 236, 216], a);
        fx.lineWidth = 0.65 + 0.65 * e;
        fx.beginPath();
        const freq = 26 + k * 2.4;
        for (let j = 0; j <= SEG; j++) {
          const f = j / SEG;
          const env = Math.sin(f * Math.PI);
          const disp = e > 0.005 ? env * Math.sin(age * freq) * 5.5 * e : 0;
          const x = xt + (xb - xt) * f + disp;
          const y = y0 + f * span;
          if (j === 0) fx.moveTo(x, y);
          else fx.lineTo(x, y);
        }
        fx.stroke();
      }

      // Warm floating room dust catching the Nocturne light
      fx.save();
      fx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 26; i++) {
        const m = embers[i];
        const py = (((m.y - t * 0.006 * (0.5 + h1(i + 9))) % 1) + 1) % 1 * h;
        const px = m.x * w + Math.sin(t * 0.35 + m.phase) * 18;
        const a = (0.1 + 0.16 * (0.5 + 0.5 * Math.sin(t * 0.8 + m.phase))) * wNoct * vis;
        const sz = m.size * 0.8;
        fx.globalAlpha = a * 0.45;
        fx.drawImage(sprNoct, 0, 0, 32, 32, px - sz * 4, py - sz * 4, sz * 8, sz * 8);
        fx.globalAlpha = a * 0.8;
        fx.drawImage(sprNoct, 32, 0, 32, 32, px - sz, py - sz, sz * 2, sz * 2);
      }
      fx.restore();
    }

    // 2C. Hearth: Rising Additive Embers with Soft Warm Bloom + Hot Core (from draw.ts)
    if (wHearth > 0.03) {
      fx.save();
      fx.globalCompositeOperation = 'lighter';
      for (const m of embers) {
        const life = (((1 - m.y + t * m.speed) % 1) + 1) % 1; // 0 at bottom -> 1 at top
        const py = h * (1.04 - life * 1.06);
        const swayAmp = (14 + 54 * life) * m.sway * 20;
        const px = m.x * w + Math.sin(life * 7.5 + m.phase + t * 0.6) * swayAmp;
        const fade = Math.sin(Math.min(1, life * 1.1) * Math.PI) * (1 - life * 0.35);
        const flicker = 0.7 + 0.3 * Math.sin(t * 4.2 + m.phase * 3);
        const a = fade * flicker * wHearth * vis * 0.78;
        if (a < 0.01) continue;
        const sz = m.size * (1.0 - life * 0.35);
        const gs = sz * 5.0;
        fx.globalAlpha = a * 0.58;
        fx.drawImage(sprEmber, 0, 0, 32, 32, px - gs, py - gs, gs * 2, gs * 2);
        fx.globalAlpha = a * 0.92;
        fx.drawImage(sprCore, 32, 0, 32, 32, px - sz, py - sz, sz * 2, sz * 2);
      }
      fx.restore();
    }
  }

  function loop(now) {
    if (document.hidden || reducedQuery.matches) return;
    render(now);
    raf = requestAnimationFrame(loop);
  }

  function refresh() {
    cancelAnimationFrame(raf);
    render(performance.now());
    if (!document.hidden && !reducedQuery.matches) {
      raf = requestAnimationFrame(loop);
    }
  }

  new ResizeObserver(resize).observe(glCanvas);
  document.addEventListener('visibilitychange', refresh);
  reducedQuery.addEventListener('change', refresh);
  resize();

  return refresh;
}

/* ----------------------------------------------------------- 4. Sound Orb (Faithful LensLightCanvas.tsx port) */

export function mountOrbLens(canvas, getState, reducedQuery) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  // Exact constants from src/ui/rn/sound/LensLightCanvas.tsx
  const RADII = [0.18, 0.28, 0.38];
  const SPIN = [0.5, -0.36, 0.24];
  const SHAPE = [[3, 5], [4, 6], [5, 7]];
  const STEPS = 120;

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
    // Exact restrained swing formula from LensLightCanvas.tsx
    const swing = 0.018 + (0.03 + 0.025) * level;
    const ph = phase * SPIN[k];
    const breathe = 1 + 0.018 * Math.sin(phase * 0.5 - k * 0.7) * level;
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
    level += (targetLevel - level) * Math.min(1, dt * 2.6);
    if (!reducedQuery.matches) {
      phase += dt * (playing ? 0.92 : 0.16);
    }

    const c = size / 2;
    ctx.clearRect(0, 0, size, size);

    // 1. Thick glass darkens toward its edge
    const depth = ctx.createRadialGradient(c, c, 0, c, c, c);
    depth.addColorStop(0, 'rgba(0,0,0,0)');
    depth.addColorStop(0.7, 'rgba(0,0,0,0)');
    depth.addColorStop(0.9, 'rgba(0,0,0,0.28)');
    depth.addColorStop(1, 'rgba(0,0,0,0.52)');
    ctx.fillStyle = depth;
    ctx.beginPath();
    ctx.arc(c, c, c, 0, Math.PI * 2);
    ctx.fill();

    // 2. Light gathered on lower-left inner wall (scene bounce) + subtle antique brass heart
    const poolAlpha = 0.35 + 0.65 * level;
    const pool = ctx.createRadialGradient(size * 0.3, size * 0.76, 1, size * 0.3, size * 0.76, size * 0.32);
    pool.addColorStop(0, rgba255(DELTA_BOUNCE, 0.24 * poolAlpha));
    pool.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(c, c, c - 1, 0, Math.PI * 2);
    ctx.fill();

    const heart = ctx.createRadialGradient(c, c, 0, c, c, size * 0.15);
    heart.addColorStop(0, rgba255(BRASS_RGB, 0.22 * poolAlpha));
    heart.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = heart;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.15, 0, Math.PI * 2);
    ctx.fill();

    // 3. Three rings as light: additive blurred glow pass + crisp fine line pass
    const rings = [
      { k: 2, rgb: DELTA_LIGHT, lineAlpha: 0.5, glowAlpha: 0.4, width: 1.0, blur: 8 },
      { k: 1, rgb: BRASS_RGB, lineAlpha: 0.95, glowAlpha: 0.65, width: 1.5, blur: 6 },
      { k: 0, rgb: DELTA_LIGHT, lineAlpha: 0.62, glowAlpha: 0.45, width: 1.0, blur: 5 },
    ];
    const glowFactor = 0.2 + 0.38 * level;
    const lineFactor = 0.36 + 0.62 * level;

    for (const r of rings) {
      ctx.save();
      traceRing(r.k, c);
      ctx.globalCompositeOperation = 'lighter';
      ctx.shadowColor = rgba255(r.rgb, r.glowAlpha * glowFactor);
      ctx.shadowBlur = r.blur;
      ctx.strokeStyle = rgba255(r.rgb, r.glowAlpha * glowFactor);
      ctx.lineWidth = r.width * 3.4;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      traceRing(r.k, c);
      ctx.strokeStyle = rgba255(r.rgb, r.lineAlpha * lineFactor);
      ctx.lineWidth = r.width;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Directional rim light at 1:30 o'clock (exact LensLightCanvas SweepGradient geometry)
    const keyOpacity = 0.88 + 0.12 * Math.sin(phase * 0.5);
    const keyGrad = ctx.createLinearGradient(size * 0.44, 0, size, size * 0.56);
    keyGrad.addColorStop(0, rgba255(DELTA_LIGHT, 0));
    keyGrad.addColorStop(0.5, rgba255(DELTA_LIGHT, 0.92 * keyOpacity));
    keyGrad.addColorStop(1, rgba255(DELTA_LIGHT, 0));

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = keyGrad;
    ctx.lineWidth = 3.2;
    ctx.shadowColor = rgba255(DELTA_LIGHT, 0.45 * keyOpacity);
    ctx.shadowBlur = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(c, c, c - 1.2, -Math.PI * 0.56, Math.PI * 0.04);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(c, c, c - 0.9, -Math.PI * 0.58, Math.PI * 0.06);
    ctx.stroke();

    // Soft inner reflection band right beneath the rim
    ctx.strokeStyle = rgba255(DELTA_LIGHT, 0.16 * keyOpacity);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(c, c, c - size * 0.034, -Math.PI * 0.52, -Math.PI * 0.04);
    ctx.stroke();

    // Opposing scene bounce at lower-left
    const bounceGrad = ctx.createLinearGradient(0, size * 0.56, size * 0.52, size);
    bounceGrad.addColorStop(0, rgba255(DELTA_BOUNCE, 0));
    bounceGrad.addColorStop(0.5, rgba255(DELTA_BOUNCE, 0.52 * poolAlpha));
    bounceGrad.addColorStop(1, rgba255(DELTA_BOUNCE, 0));
    ctx.strokeStyle = bounceGrad;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(c, c, c - 1.5, Math.PI * 0.54, Math.PI * 0.96);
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

/* ----------------------------------------------------------- 5. Sound Ribbon (RibbonCanvas.tsx) */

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
    level += (target - level) * Math.min(1, dt * 2.4);
    if (!reducedQuery.matches) {
      phase += dt * (playing ? 1.05 : 0.28);
    }

    ctx.clearRect(0, 0, w, h);
    const mid = h / 2;
    const band = Math.max(14, h - 24);
    const strands = [
      { k: 0, rgb: [188, 196, 212], width: 0.8, alpha: 0.28 },
      { k: 1, rgb: [216, 222, 232], width: 1.0, alpha: 0.44 },
      { k: 2, rgb: BRASS_RGB, width: 1.5, alpha: 0.92 },
      { k: 3, rgb: [216, 222, 232], width: 1.0, alpha: 0.44 },
      { k: 4, rgb: [188, 196, 212], width: 0.8, alpha: 0.28 },
    ];

    const step = 8;
    const lineMult = 0.48 + 0.52 * level;
    for (const s of strands) {
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      const a = s.alpha * lineMult;
      grad.addColorStop(0, rgba255(s.rgb, 0));
      grad.addColorStop(0.2, rgba255(s.rgb, a * 0.65));
      grad.addColorStop(0.5, rgba255(s.rgb, a));
      grad.addColorStop(0.8, rgba255(s.rgb, a * 0.65));
      grad.addColorStop(1, rgba255(s.rgb, 0));

      const spread = (s.k - 2) * (1.8 + 2.0 * level);
      const amp = band * (0.09 + 0.16 * level);
      ctx.beginPath();
      for (let x = 0; x <= w + step; x += step) {
        const u = Math.min(1, x / Math.max(1, w));
        const env = Math.sin(Math.PI * u);
        const wave =
          Math.sin(u * Math.PI * 2 * 1.15 + phase + s.k * 0.35) +
          0.42 * Math.sin(u * Math.PI * 2 * 2.4 - phase * 0.7 + s.k * 0.6) +
          0.16 * Math.sin(u * Math.PI * 2 * 4.0 + phase * 1.2);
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

/* ----------------------------------------------------------- 6. Oscilloscope */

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

    ctx.strokeStyle = 'rgba(220, 226, 235, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    drawWave(spec.ghost, spec.amplitude * 0.45, Math.PI / 3, 'rgba(220, 226, 235, 0.24)', 1.2);
    drawWave(spec.cycles, spec.amplitude, 0, BRASS_HEX, 2.1);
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
