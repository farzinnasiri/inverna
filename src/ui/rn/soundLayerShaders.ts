/**
 * The pictures on onboarding's soft noise and soft chords pages, as SkSL
 * runtime shaders (SoundLayerCanvas). Both run the whole width of the screen
 * and follow the slider under the finger (`a`, 0..1).
 *
 * Coordinates are points: `res` is the picture's size, `fc` a point in it.
 * The canvas itself is smaller (about 2 pixels a point, scaled up by the
 * compositor: SoundLayerCanvas), and `px` turns its pixels back into points.
 * Output is premultiplied, over the page's own backdrop. `ink` is the layer's
 * colour (SoundBuilder EXTRA_INK) as 0..1 RGB.
 */

/** Helpers both pictures share: hashes and a soft value noise. */
const COMMON = `
uniform float2 res;
uniform float t;
uniform float a;
uniform float3 ink;
uniform float px;

float hash(float2 q) {
  return fract(sin(dot(q, float2(127.1, 311.7))) * 43758.5453);
}
float2 hash2(float2 q) {
  return fract(sin(float2(dot(q, float2(127.1, 311.7)), dot(q, float2(269.5, 183.3)))) * 43758.5453);
}
float vnoise(float2 q) {
  float2 i = floor(q);
  float2 f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  float x0 = mix(hash(i), hash(i + float2(1.0, 0.0)), f.x);
  float x1 = mix(hash(i + float2(0.0, 1.0)), hash(i + float2(1.0, 1.0)), f.x);
  return mix(x0, x1, f.y);
}
float fbm(float2 q) {
  float s = 0.0;
  float m = 0.5;
  for (int i = 0; i < 4; i++) {
    s += m * vnoise(q);
    q = q * 2.03 + float2(1.7, 9.2);
    m *= 0.5;
  }
  return s;
}
`

/**
 * Soft noise: a hush you can see. A band of drifting light dust in three
 * depths over a slow, rolling haze. A little is a thin seam of specks; a lot
 * fills the picture, its edges breathing. None is one faint level line, so
 * the page never looks broken.
 */
export const NOISE_SKSL = `${COMMON}
half4 main(float2 p) {
  float2 fc = p * px;
  float A = clamp(a, 0.0, 1.0);
  float v = (fc.y / res.y - 0.5) * 2.0;
  float u = fc.x / res.y;

  // The band: its height grows with the amount, and its edge rolls like breath.
  float wob = (fbm(float2(u * 0.9 - t * 0.05, t * 0.06)) - 0.5) * 0.7 * A;
  float halfH = 0.08 + 0.8 * A;
  float band = 1.0 - smoothstep(halfH * 0.15, halfH, abs(v + wob));
  // Never cut off at the top or bottom.
  band *= smoothstep(1.0, 0.72, abs(v));
  float line = exp(-pow(v * res.y * 0.5 / 1.1, 2.0)) * 0.42 * (1.0 - smoothstep(0.0, 0.14, A));
  // Outside the band nothing shows: skip the haze and the dust there (most of the picture at low amounts).
  if (band <= 0.0) {
    return half4(half3(ink * line), half(line));
  }

  // The haze: soft clouds rolling sideways (pink noise, drawn).
  float2 q = float2(u * 1.4 - t * 0.035, fc.y / res.y * 1.4);
  float haze = fbm(q + float2(fbm(q * 0.7 + t * 0.02) * 1.3, 0.0));
  haze = smoothstep(0.3, 0.85, haze);

  // The dust: three depths, the near ones larger, faster and fewer.
  float dust = 0.0;
  for (int L = 0; L < 3; L++) {
    float fl = float(L);
    float cell = 6.0 + fl * 5.0;
    float2 pp = fc + float2(t * (4.0 + fl * 7.0), sin(t * 0.23 + fl * 2.1) * 4.0);
    float2 id = floor(pp / cell);
    float2 f = pp / cell - id;
    float2 r = hash2(id + fl * 17.0);
    float density = pow(A, 1.15) * (0.5 - fl * 0.12);
    float present = step(r.x, density);
    float2 c = 0.2 + 0.6 * hash2(id + 3.1 + fl * 5.0);
    float d = length((f - c) * cell);
    float rad = (0.45 + 0.4 * fl) * (0.85 + 0.5 * A);
    float twinkle = 0.5 + 0.5 * sin(t * (1.6 + 2.6 * r.y) + r.x * 40.0);
    dust += present * smoothstep(rad + 0.9, rad * 0.25, d) * (0.45 + 0.55 * twinkle) * (1.0 - fl * 0.22);
  }

  // A fine shimmer over it all, like the hiss it is.
  float hiss = hash(floor(fc * 0.75) + floor(t * 18.0));

  float lum = band * (haze * (0.22 + 0.3 * A) * A + dust + hiss * 0.05 * A);
  float alpha = clamp(lum + line, 0.0, 1.0);
  float3 col = mix(ink, float3(1.0), clamp(dust * 0.28, 0.0, 0.35));
  return half4(half3(col * alpha), half(alpha));
}
`

/**
 * Soft chords: ribbons of light, one per note of a chord, each its own slow
 * wave. One faint line at None; with more, more voices join, they swell,
 * spread and glow, and small lights ride along them.
 */
export const CHORDS_SKSL = `${COMMON}
float waveY(float x, float i, float A) {
  float h = res.y;
  // Gathered a little at the ends, open in the middle.
  float env = 0.45 + 0.55 * sin(3.14159 * x);
  // The voices fan out from the middle: 0, above, below, further above, further below.
  float k = floor((i + 1.0) * 0.5);
  float side = mod(i, 2.0) > 0.5 ? -1.0 : 1.0;
  float spread = (0.025 + 0.07 * A) * h;
  float amp = (0.03 + 0.13 * A) * h * env;
  return h * 0.5 + side * k * spread * env
    + amp * sin(x * 6.2832 * (0.55 + 0.22 * i) + t * (0.32 + 0.07 * i) + i * 1.7)
    + amp * 0.32 * sin(x * 6.2832 * (1.6 + 0.35 * i) - t * (0.45 + 0.05 * i));
}

half4 main(float2 p) {
  float2 fc = p * px;
  float A = clamp(a, 0.0, 1.0);
  float x = fc.x / res.x;
  float core = 0.0;
  float glow = 0.0;
  float sigma = 4.0 + 9.0 * A;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    // The first voice is always there; the others join as it goes up.
    float on = i == 0 ? 1.0 : smoothstep(fi * 0.19 - 0.06, fi * 0.19 + 0.1, A);
    float y = waveY(x, fi, A);
    float slope = (waveY(x + 1.0 / res.x, fi, A) - y);
    float d = abs(fc.y - y) / sqrt(1.0 + slope * slope);
    float w = 0.7 + 0.7 * A - fi * 0.08;
    float bright = (0.35 + 0.6 * A) * (1.0 - fi * 0.1);
    core += on * smoothstep(w + 1.0, w * 0.2, d) * bright;
    glow += on * exp(-d * d / (2.0 * sigma * sigma)) * (0.04 + 0.1 * A);
  }
  // Lights riding the voices, more of them with more.
  for (int n = 0; n < 8; n++) {
    float fn = float(n);
    float on = smoothstep(fn / 9.0, fn / 9.0 + 0.12, A);
    float p = fract(t * (0.028 + 0.009 * mod(fn, 3.0)) + fn * 0.137);
    float li = mod(fn, 5.0);
    float2 np = float2(p * res.x, waveY(p, li, A));
    float d = length(fc - np);
    float fade = sin(3.14159 * p);
    float r = 1.6 + 2.2 * A;
    core += on * fade * smoothstep(r + 1.0, r * 0.2, d);
    glow += on * fade * exp(-d * d / (2.0 * (7.0 + 6.0 * A) * (7.0 + 6.0 * A))) * 0.28;
  }
  float edge = smoothstep(0.0, 0.14 * res.y, min(fc.y, res.y - fc.y));
  float alpha = clamp(core + glow, 0.0, 1.0) * edge;
  float3 col = mix(ink, float3(1.0), clamp(core * 0.3, 0.0, 0.4));
  return half4(half3(col * alpha), half(alpha));
}
`
