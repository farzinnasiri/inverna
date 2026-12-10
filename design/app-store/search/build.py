"""Inverna's search-result video: a 10-second loop, drawn at 3840x2560 and encoded at 2880x1920 (3:2), 30 fps, muted.

  uv run --with skia-python --with numpy --with pillow --with psutil --with scipy python build.py            # search.mp4 + poster
  uv run ... python build.py --stills 0,1.2,2.6,3.4,4.6,6,7.6,9.0 [out.png]                                     # contact sheet
  uv run ... python build.py --frame 6.5 out.png

Search shows the card beside other apps, and people scroll past in a second or two, so the first frame is the
hook and the answer comes by second 5. The problem is said in the user's own voice; the answer is one picture:

  0.0   3:07 AM, out of focus behind rain on the window; its warm light catches the drops. "Can't sleep?"  (poster)
  2.0   The clock gives way to a feed: a wall of posts tilted into the dark, flicked up again and again, cold.
        "Can't stop scrolling?"
  3.6   The last flick dies; the light gathers and breathes out (the app's wave), and the wave clears the glass.
  4.2   Behind it, Pond at night: rain rings on the water, the moon's broken reflection, and the koi swimming a line
        of light that opens the buds as it passes. "INVERNA / For busy minds / that can't fall asleep."
  8.4   The words leave, the pond dims, the rain and the clock come back, and "Can't sleep?" is written again:
        the frame it opened with.

Pond is drawn here with the game's own code, ported from src/ui/rn/games/pond (the water shader, koi, lily pads,
stones, leaves, reeds, buds and blossoms, the app's colours), at 6.2 px per app point. The water is lifted a
little from the app's near-black so it reads in a small card. Everything that matters sits inside Apple's art
safe area (2168x1030 at x 836, y 765). Rain, glass, ink and the wave come from ../header/art.py.
"""
import os, sys, math, subprocess
import multiprocessing as mp
import numpy as np
import skia

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'header'))
import art as a  # noqa: E402

# art.py draws the header; point its canvas at the search card before anything is drawn
W, H = 3840, 2560
a.W, a.H = W, H
a.CX, a.CY = W // 2, 1085
a.ISLAND_Y = a.CY                 # the breath's origin: the middle of the card (there's no island here)
a.PT = W / 361                    # canvas px per point: the card spans a 361 pt wide search result
a._DITHER = None
CX, CY = a.CX, a.CY
FPS = a.FPS
from art import ease, lerp, paint, radial, linear, glow, font, inked, fit_size  # noqa: E402

T = 10.0
N = int(round(T * FPS))
SAFE = (836, 765, 3004, 1795)
# Drawn at 3840x2560, encoded at 2880x1920 (inside Apple's 1920x1280..3840x2560): H.264 at 3840x2560 needs
# level 6.0, beyond Apple's hardware decoders, and played back corrupted. 2880x1920 fits level 5.1.
OUT_W, OUT_H = 2880, 1920

LINES = ('Can’t sleep?', 'Can’t stop scrolling?')
LABEL = 'INVERNA'
ANSWER = ('For busy minds', 'that can’t fall asleep.')
TEXT_Y = 1660                     # the problem lines' baseline
LABEL_Y, ANS_Y = 1325, (1530, 1750)   # answer leading 1.22 at 180 px; 'asleep' clears the safe area's bottom
EXIT_S = .48
A_OUT, A_IN = 1.85, 9.12          # "Can't sleep?" leaves, and is written again for the loop
B_IN, B_OUT = 2.3, 3.8            # "Can't stop scrolling?"
C_IN, C_OUT = 4.7, 8.35           # the answer (gone before the loop's line is written)
FEED_IN, BRAKE = 1.75, 3.6        # the feed takes over from the clock; the last flick dies away
TE, WS = 4.2, 2.6                 # the breath out and its wave
DIM0, DIM1 = 8.55, 9.3            # the pond dims back to the window, before the clock returns

WARM = (1.0, .86, .68)
COLD = (.74, .84, 1.0)
GOLD = (.90, .76, .51)            # the screenshots' gold (#E6C181)
TEXT = (.97, .96, .94)


def hexc(h): return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
def mix(p, q, k): return tuple(x + (y - x) * k for x, y in zip(p, q))


_G = {}
def g(key, make):
    if key not in _G: _G[key] = make()
    return _G[key]


def clamp(x): return min(1.0, max(0.0, x))
def inout(x): x = clamp(x); return .5 - .5 * math.cos(math.pi * x)
def out3(x): x = clamp(x); return 1 - (1 - x) ** 3
def sm(e0, e1, x): x = clamp((x - e0) / (e1 - e0)); return x * x * (3 - 2 * x)


# ---------------------------------------------------------------- 3:07 AM, behind the glass

def clock_level(t):
    """1 at the start, gone as the feed takes over, back as the pond dims for the loop."""
    return max(1 - inout((t - FEED_IN + .25) / .5), inout((t - 8.9) / .6))


def clock(c, t, k):
    if k <= .002: return
    tc = (t + T - 8.9) % T                       # time since it came back: one slow push-in across the seam
    z = 1 + .035 * tc / 3.1
    f = font(760, 200); fa = font(118, 500)
    digits = '3:07'
    wd = f.measureText(digits); am = 'A M'; wa_ = fa.measureText(am); gap = 46
    x0 = CX - (wd + gap + wa_) / 2; base = 1318
    c.save(); c.translate(CX, 1060); c.scale(z, z); c.translate(-CX, -1060)
    # the room it lights, then the figures out of focus behind the wet glass, then their bloom
    glow(c, CX, base - 260, 1500, WARM, .06 * k, ((0, 1), (.4, .35), (1, 0)))
    for blur, al in ((60, .30), (20, .30)):
        p = paint(WARM, al * k, blur=blur, plus=True)
        c.drawString(digits, x0, base, f, p)
    p = paint(WARM, .9 * k, blur=3.5)
    c.drawString(digits, x0, base, f, p)
    am_base = base - f.getMetrics().fCapHeight + fa.getMetrics().fCapHeight     # top-aligned with the figures
    c.drawString(am, x0 + wd + gap, am_base, fa, paint(WARM, .62 * k, blur=2))
    c.restore()


# ---------------------------------------------------------------- the feed: posts on a plane tilted into the dark

PS = 1.5                          # the plane's px per post unit (posts are laid out 700 units wide)
PW, PH = int(820 * PS), int(3000 * PS)
CW, CARD_H, PITCH = 700, 860, 900
# the plane's corners on screen: narrow and far at the top, wide and near at the bottom
FEED_QUAD = ((CX - 820, -160), (CX + 820, -160), (CX + 1760, 1640), (CX - 1760, 1640))


def feed_speed(t):
    """Thumb flicks, each fast and dying away; the last one dies at BRAKE and nothing follows."""
    v = 0.0
    for tf in (1.6, 2.05, 2.45, 2.85, 3.2, 3.5):
        if t >= tf: v += 6200 * math.exp(-(t - tf) / .24)
    return v + 260 * (1 - sm(1.6, 2.0, t)) * (t < 2.2)   # a slow drift before the first flick


def feed_offset(t):
    ts = np.linspace(0, t, max(2, int(t * 120)))
    return float(np.trapezoid([feed_speed(x) for x in ts], ts))


def feed_level(t):
    return inout((t - FEED_IN - .15) / .45) * (1 - inout((t - BRAKE - .05) / .5))


def rr(c, x, y, w, h, r, p): c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(x, y, w, h), r, r), p)


def photo(c, x, y, w, h, kind, r):
    """Something a feed would show, drawn as shapes: enough to read as a photo or a post at a glance."""
    rect = skia.Rect.MakeXYWH(x, y, w, h)
    c.save(); c.clipRect(rect)
    if kind == 0:                                   # sunset over hills
        c.drawRect(rect, paint(shader=linear((x, y), (x, y + h), [(0, (.22, .1, .34), 1), (.55, (.95, .45, .28), 1), (1, (1, .78, .45), 1)])))
        sx, sy = x + w * (.35 + .3 * r.random()), y + h * .62
        glow(c, sx, sy, 260, (1, .8, .5), .5); c.drawCircle(sx, sy, 64, paint((1, .93, .78)))
        for k, (col, base) in enumerate((((.2, .08, .16), .66), ((.08, .03, .07), .78))):
            xs = np.linspace(x, x + w, 40); ys = y + h * base - 40 * np.sin(xs * .006 + k * 2 + r.random() * 3) - 25 * np.sin(xs * .017)
            pth = a.poly(list(xs) + [x + w, x], list(ys) + [y + h, y + h], close=True); c.drawPath(pth, paint(col))
    elif kind == 1:                                 # a beach at noon
        c.drawRect(rect, paint(shader=linear((x, y), (x, y + h * .5), [(0, (.3, .58, .95), 1), (1, (.72, .87, 1), 1)])))
        c.drawRect(skia.Rect.MakeXYWH(x, y + h * .5, w, h * .5), paint(shader=linear((x, y + h * .5), (x, y + h), [(0, (.08, .4, .62), 1), (1, (.15, .62, .7), 1)])))
        c.drawRect(skia.Rect.MakeXYWH(x, y + h * .8, w, h * .2), paint((.93, .85, .66)))
        for k in range(14): rr(c, x + r.random() * w, y + h * (.52 + .26 * r.random()), 30 + 60 * r.random(), 6, 3, paint((1, 1, 1), .7))
    elif kind == 2:                                 # a meme: bright white, caption, picture
        c.drawRect(rect, paint((.97, .97, .97)))
        for k in range(2): rr(c, x + 34, y + 30 + k * 44, (w - 68) * (.95 - .4 * k * r.random()), 26, 8, paint((.05, .05, .05)))
        c.drawRect(skia.Rect.MakeXYWH(x + 34, y + 130, w - 68, h - 160), paint(shader=linear((x, y + 130), (x + w, y + h), [(0, (.85, .55, .32), 1), (1, (.42, .2, .3), 1)])))
        c.drawCircle(x + w * .5, y + h * .58, 110, paint((.95, .78, .62)))
    elif kind == 3:                                 # city lights at night
        c.drawRect(rect, paint(shader=linear((x, y), (x, y + h), [(0, (.04, .05, .14), 1), (1, (.12, .06, .2), 1)])))
        for k in range(46):
            col = ((1, .7, .35), (1, .4, .6), (.4, .85, 1), (1, .9, .7))[k % 4]
            c.drawCircle(x + r.random() * w, y + h * (.25 + .7 * r.random()), 12 + 34 * r.random(), paint(col, .55, blur=6))
        for k in range(9):
            bw = 50 + 70 * r.random(); bh = h * (.25 + .45 * r.random())
            c.drawRect(skia.Rect.MakeXYWH(x + k * w / 9, y + h - bh, bw, bh), paint((.02, .02, .05), .9))
    elif kind == 4:                                 # food from above
        c.drawRect(rect, paint((.86, .7, .52)))
        c.drawCircle(x + w * .5, y + h * .52, 210, paint((.97, .96, .93)))
        for k in range(7):
            col = ((.82, .3, .14), (.42, .62, .22), (.95, .75, .25))[k % 3]
            c.drawCircle(x + w * .5 + 110 * math.cos(k * .9), y + h * .52 + 100 * math.sin(k * .9), 44 + 20 * r.random(), paint(col))
    else:                                           # a video, playing
        c.drawRect(rect, paint(shader=linear((x, y), (x + w, y + h), [(0, (.25, .1, .45), 1), (1, (.05, .38, .55), 1)])))
        glow(c, x + w * .7, y + h * .3, 300, (1, .5, .7), .5)
        tri = skia.Path(); cx_, cy_ = x + w / 2, y + h / 2
        tri.moveTo(cx_ - 40, cy_ - 52); tri.lineTo(cx_ + 56, cy_); tri.lineTo(cx_ - 40, cy_ + 52); tri.close()
        c.drawPath(tri, paint((1, 1, 1), .9))
        rr(c, x + 30, y + h - 34, w - 60, 8, 4, paint((1, 1, 1), .35)); rr(c, x + 30, y + h - 34, (w - 60) * (.2 + .6 * r.random()), 8, 4, paint((1, .2, .3)))
    c.restore()


def post(c, x, y, i):
    r = np.random.default_rng(1000 + i % 997)
    rr(c, x, y, CW, CARD_H, 30, paint((.07, .075, .09)))
    c.drawCircle(x + 52, y + 46, 27, paint(stroke=4, shader=a.sweep(x + 52, y + 46, [(0, (1, .55, .2), 1), (.5, (.9, .2, .55), 1), (1, (1, .55, .2), 1)])))
    c.drawCircle(x + 52, y + 46, 20, paint(mix((.3, .32, .38), (r.random(), r.random(), r.random()), .4)))
    rr(c, x + 94, y + 30, 150 + 110 * r.random(), 16, 8, paint((.62, .64, .7)))
    rr(c, x + 94, y + 56, 80 + 70 * r.random(), 11, 5, paint((.34, .36, .42)))
    for k in range(3): c.drawCircle(x + CW - 70 + k * 18, y + 46, 5, paint((.6, .62, .68)))
    photo(c, x, y + 92, CW, 560, (i * 5 + 2) % 6, r)
    for k in range(3): c.drawCircle(x + 46 + k * 66, y + 700, 19, paint((.75, .77, .82), stroke=4))
    rr(c, x + CW - 66, y + 682, 30, 38, 4, paint((.75, .77, .82), stroke=4))
    rr(c, x + 28, y + 748, 170 + 80 * r.random(), 15, 7, paint((.8, .82, .86)))
    for k in range(2): rr(c, x + 28, y + 784 + k * 32, (CW - 70) * (.95 - .45 * k * r.random()), 13, 6, paint((.4, .42, .48)))


def plane(t):
    """The feed's posts in the plane's own space, blurred along the scroll."""
    s = skia.Surface(PW, PH); c = s.getCanvas(); c.clear(skia.ColorTRANSPARENT)
    off = feed_offset(t); v = feed_speed(t)
    sig = min(16.0, v / FPS * .1) * PS
    lp = skia.Paint()
    if sig > .6: lp.setImageFilter(skia.ImageFilters.Blur(.01, sig, skia.TileMode.kDecal, None))
    c.saveLayer(None, lp)
    c.scale(PS, PS)
    first = int(math.floor(off / PITCH)) - 1
    ph = PH / PS
    for i in range(first, first + int(ph // PITCH) + 3):
        post(c, (PW / PS - CW) / 2, i * PITCH - off + ph - 2 * PITCH, -i)
    c.restore()
    return s.makeImageSnapshot()


def feed(c, t):
    k = feed_level(t)
    if k <= .002: return
    m = skia.Matrix()
    m.setPolyToPoly([skia.Point(0, 0), skia.Point(PW, 0), skia.Point(PW, PH), skia.Point(0, PH)], [skia.Point(*q) for q in FEED_QUAD])
    # cold, a little washed out: the light of a phone in a dark room
    sat, lum = .6, (.2126, .7152, .0722); gain = (.86, .94, 1.08)
    cm = []
    for i in range(3): cm += [((1 - sat) * lum[j] + (sat if i == j else 0)) * gain[i] for j in range(3)] + [0, 0]
    cm += [0, 0, 0, 1, 0]
    p = skia.Paint(); p.setColorFilter(skia.ColorFilters.Matrix(cm)); p.setAlphaf(k)
    glow(c, CX, 820, 1900, COLD, .09 * k, ((0, 1), (.45, .3), (1, 0)))
    c.saveLayer(skia.Rect.MakeLTRB(0, 0, W, 1700), None)
    c.save(); c.concat(m); c.drawImage(plane(t), 0, 0, a._SAMP, p); c.restore()
    # it fades into the dark far away, and out before the words
    mk = skia.Paint(); mk.setBlendMode(skia.BlendMode.kDstIn)
    mk.setShader(linear((0, 0), (0, 1700), [(0, (1, 1, 1), 0), (.17, (1, 1, 1), .35), (.42, (1, 1, 1), 1), (.7, (1, 1, 1), 1), (.86, (1, 1, 1), 0), (1, (1, 1, 1), 0)]))
    c.drawRect(skia.Rect.MakeLTRB(0, 0, W, 1700), mk)
    c.restore()


# ---------------------------------------------------------------- Pond, from the game's code

S = 6.2                           # canvas px per app point
UP = 390 * S                      # px per pond unit (the pond is one phone width wide)
BRASS, IVORY = hexc('#C2A15F'), hexc('#E2E6EC')
TINTS = [mix(BRASS, IVORY, .2), mix(hexc('#9A4C53'), IVORY, .38), mix(hexc('#4E7C69'), IVORY, .42),
         mix(hexc('#A6AEBA'), IVORY, .25), mix(hexc('#BE9A56'), IVORY, .2)]
KOI_ORANGE, KOI_RED, KOI_CREAM, WATER = (.93, .5, .22), (.82, .22, .12), (.96, .9, .8), (.02, .05, .06)
MOON = (3380, 250)                # px, top right, outside the safe area: its reflection runs down the right edge
WATER_SCALE = 2                   # the water is soft: drawn at half resolution and scaled up, as the app does

# waterShader.ts, unchanged but for `deep`, lifted (and a little bluer) so the water reads in a small card,
# and a broad moonlit sheen around the reflection
WATER_SKSL = '''
uniform float2 res;
uniform float t;
uniform float dim;
uniform float veil;
uniform float rest;
uniform float2 moon;
uniform float3 light;
uniform float4 koi;
uniform float4 rip[8];

float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float swell(float2 u) {
  return 0.5 * sin(u.x * 9.0 + t * 0.5 + sin(u.y * 3.0 + t * 0.2)) + 0.35 * sin(u.y * 13.0 - t * 0.4 + u.x * 4.0) + 0.15 * sin((u.x - u.y) * 23.0 + t * 0.8);
}
float disturb(float2 u) {
  float h = 0.0;
  for (int i = 0; i < 8; i++) {
    float4 r = rip[i];
    if (r.w > 0.0) {
      float d = length(u - r.xy);
      float x = d - (r.z * 0.17 + 0.004);
      float env = exp(-x * x * 1300.0) * r.w * exp(-r.z * 1.0) / (1.0 + d * 7.0);
      h += env * cos(x * 150.0);
    }
  }
  float2 dir = float2(cos(koi.z), sin(koi.z));
  float2 q = u - koi.xy;
  float along = dot(q, dir);
  float side = dot(q, float2(-dir.y, dir.x));
  float sp = clamp(koi.w / 0.6, 0.0, 1.0);
  float a = along + 0.07;
  h -= 0.6 * exp(-a * a * 260.0 - side * side * 2400.0) * (0.3 + sp);
  float behind = -along - 0.03;
  if (behind > 0.0) {
    float arm = abs(side) - behind * 0.36;
    h += 0.7 * exp(-arm * arm * 1800.0 - behind * 4.5) * sp * cos(behind * 110.0 - t * 7.0);
  }
  return h;
}
half4 main(float2 p) {
  float2 u = p / res.x;
  float e = 1.6 / res.x;
  float h = disturb(u);
  float hx = (disturb(u + float2(e, 0.0)) - h) / e;
  float hy = (disturb(u + float2(0.0, e)) - h) / e;
  float sw = swell(u);
  float2 toMoon = normalize(moon - u + float2(0.0001, 0.0));
  float slope = (hx * toMoon.x + hy * toMoon.y) * 0.0045;
  float shine = clamp(slope, -0.6, 1.0);
  float md = length((u - moon) * float2(1.0, 0.5));
  float3 deep = (float3(0.010, 0.022, 0.030) + float3(0.012, 0.022, 0.030) * exp(-md * 1.6)) * (0.85 + 0.15 * sw);
  float wob = hx * 0.00025 + sw * 0.004;
  float below = u.y - moon.y;
  float band = u.y * 150.0 + sw * 1.3 + h * 0.5;
  float row = floor(band);
  float fr = fract(band);
  float r1 = hash1(row);
  float r2 = hash1(row + 17.0);
  float r3 = hash1(row + 41.0);
  float spread = 0.01 + max(below, 0.0) * 0.11;
  float cx = moon.x + wob + (r1 - 0.5) * spread * 2.0;
  float halfw = 0.003 + r2 * (0.006 + max(below, 0.0) * 0.05);
  float gx = 1.0 - smoothstep(halfw * 0.35, halfw, abs(u.x - cx));
  float gy = smoothstep(0.0, 0.4, fr) * (1.0 - smoothstep(0.55, 1.0, fr));
  float flick = max(0.0, 0.35 + 0.65 * sin(t * (0.7 + r3 * 1.5) + r1 * 6.283));
  float fade = smoothstep(-0.015, 0.02, below) * exp(-max(below, 0.0) * 2.6);
  float glints = gx * gy * flick * fade * step(0.3, r3);
  float dx = u.x - moon.x - wob;
  float column = exp(-dx * dx / (0.0006 + max(below, 0.0) * 0.004)) * fade;
  float disc = exp(-pow(length((u - moon) * float2(1.0, 1.7)) / 0.03, 2.0));
  float moonlight = disc * 0.26 + glints * 0.2 + column * 0.02;
  float c = sin(u.x * 37.0 + t * 0.5 + sin(u.y * 27.0 - t * 0.35)) * sin(u.y * 33.0 - t * 0.45 + sin(u.x * 21.0 + t * 0.25));
  float caustic = pow(abs(c), 9.0) * 0.022 * exp(-md * 2.2);
  float lit = moonlight + caustic + max(shine, 0.0) * 0.16;
  float3 col = deep * (1.0 + min(shine, 0.0) * 0.8) + light * lit;
  col *= dim * (1.0 - 0.72 * veil) * (1.0 - rest);
  return half4(col, 1.0);
}
'''


# The koi's line: a soft wave across the upper half of the card, above the words
PATH_PTS = [(-300, 1220), (420, 1010), (1060, 880), (1620, 1010), (2140, 1110), (2700, 980), (3220, 850), (3760, 930), (4400, 1150)]
BUDS_AT = (.24, .34, .44, .535, .63, .72)   # where the buds sit, as fractions of the line's length
KOI_V = 590.0                     # px a second: about a body length
KOI_L0 = .175                     # where the head is at the breath out, as a fraction of the line


def soften(pts, passes):
    cur = pts
    for _ in range(passes):
        out = [cur[0]]
        for (ax, ay), (bx, by) in zip(cur[:-1], cur[1:]):
            out += [(ax * .75 + bx * .25, ay * .75 + by * .25), (ax * .25 + bx * .75, ay * .25 + by * .75)]
        out.append(cur[-1]); cur = out
    return cur


def catmull(pts, sub):
    n = len(pts); out = []
    for i in range(n - 1):
        p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, n - 1)]
        for k in range(sub):
            t = k / sub; t2 = t * t; t3 = t2 * t
            out.append(tuple(.5 * (2 * p1[o] + (-p0[o] + p2[o]) * t + (2 * p0[o] - 5 * p1[o] + 4 * p2[o] - p3[o]) * t2 + (-p0[o] + 3 * p1[o] - 3 * p2[o] + p3[o]) * t3) for o in (0, 1)))
    out.append(pts[-1]); return out


class Line:
    """A polyline addressed by arc length."""
    def __init__(self, pts):
        self.p = np.array(catmull(pts, 40), np.float64)
        d = np.hypot(*np.diff(self.p, axis=0).T)
        self.s = np.concatenate([[0], np.cumsum(d)]); self.L = float(self.s[-1])

    def at(self, l):
        l = min(max(l, 0), self.L)
        x = float(np.interp(l, self.s, self.p[:, 0])); y = float(np.interp(l, self.s, self.p[:, 1]))
        x2 = float(np.interp(min(l + 2, self.L), self.s, self.p[:, 0])); y2 = float(np.interp(min(l + 2, self.L), self.s, self.p[:, 1]))
        x1 = float(np.interp(max(l - 2, 0), self.s, self.p[:, 0])); y1 = float(np.interp(max(l - 2, 0), self.s, self.p[:, 1]))
        return x, y, math.atan2(y2 - y1, x2 - x1)

    def span(self, l0, l1, step=8.0):
        if l1 - l0 < 2: return []
        return [self.at(l)[:2] for l in np.arange(l0, l1, step)] + [self.at(l1)[:2]]


def head_l(t):
    """The koi's head along the line: already swimming when the wave reveals it, easing a little at the end."""
    line = g('line', lambda: Line(PATH_PTS))
    dt = t - TE
    return line.L * KOI_L0 + KOI_V * (dt - .18 * max(0.0, dt - 3.6) ** 2 / 2)


def ribbon(c, pts, width, shape, p, f0=0.0, f1=1.0):
    """draw.ts ribbon(): a tapered band along the points. shape 0 a wake (nothing to full), 1 a brush stroke;
    f0..f1 is the part of the whole stroke these points are, so a growing stroke keeps its shape."""
    n = len(pts)
    if n < 2: return
    L, R = [], []
    for i in range(n):
        i0, i1 = max(i - 1, 0), min(i + 1, n - 1)
        tx, ty = pts[i1][0] - pts[i0][0], pts[i1][1] - pts[i0][1]; tl = math.hypot(tx, ty) or 1; tx /= tl; ty /= tl
        f = f0 + (f1 - f0) * (i / (n - 1))
        w = (width * f ** .8 if shape == 0 else width * (.3 + .7 * math.sin(math.pi * min(1, f * .92 + .06)))) / 2
        L.append((pts[i][0] - ty * w, pts[i][1] + tx * w)); R.append((pts[i][0] + ty * w, pts[i][1] - tx * w))
    path = skia.Path(); path.moveTo(*L[0])
    for q in L[1:]: path.lineTo(*q)
    for q in reversed(R): path.lineTo(*q)
    path.close(); c.drawPath(path, p)


def fill(rgb, al): return paint(rgb, al)


def pglow(c, x, y, r, rgb, al):
    """draw.ts glow(): soft round light, normal blending."""
    if al <= .004 or r <= .5: return
    c.drawCircle(x, y, r, paint(shader=radial(x, y, r, [(0, rgb, min(1, al)), (.35, rgb, .35 * min(1, al)), (1, rgb, 0)])))


def bloom_picture(fam):
    def make():
        tint = TINTS[fam]
        rec = skia.PictureRecorder(); c = rec.beginRecording(skia.Rect.MakeXYWH(-20, -20, 40, 40))
        outer = 7 + fam % 2
        petal, heart = mix(IVORY, tint, .35), mix(BRASS, tint, .5)
        for k in range(outer):
            c.save(); c.rotate(k * 360 / outer); c.drawOval(skia.Rect.MakeXYWH(-4.2, -15, 8.4, 11.5), fill(petal, .62)); c.restore()
        for k in range(5):
            c.save(); c.rotate(k * 72 + 18); c.drawOval(skia.Rect.MakeXYWH(-2.8, -9, 5.6, 7.5), fill(heart, .82)); c.restore()
        c.drawCircle(0, 0, 1.9, fill(IVORY, .95))
        return rec.finishRecordingAsPicture()
    return g(('bloom', fam), make)


# the still life, as the game lays it out: pads and leaves at the edges, reeds in the bottom corners
PADS = [(250, 430, 30, .4, 40), (1330, 280, 19, .9, 42), (2660, 420, 17, 3.3, 36), (3740, 1500, 26, 2.6, 44),
        (130, 1640, 24, 5.2, 40), (700, 2290, 27, 2.1, 35), (3500, 2010, 33, 1.2, 45), (3120, 2420, 20, 4.0, 38), (2050, 2430, 15, .2, 40)]
STONES = [(980, 560, 22, .3), (3520, 1290, 18, 1.0)]
LEAVES = [(560, 760, 9, .5), (2930, 2190, 8, 1.4), (3040, 330, 8, 2.2), (1560, 2280, 7, 3.6)]
REEDS = [(x, 2600, h, l) for x, h, l in ((60, 92, 14), (150, 70, -6), (250, 104, 22), (330, 60, 8), (3520, 66, -10), (3620, 98, -20), (3700, 74, 6), (3800, 88, -4))]


def flora(c, t):
    s = S; d = 1.0
    for x, y, r, rot in STONES:
        r *= s
        c.save(); c.translate(x, y); c.rotate(math.degrees(rot))
        oval = skia.Rect.MakeXYWH(-r, -r * .72, r * 2, r * 1.44)
        c.drawOval(skia.Rect.MakeXYWH(-r * 1.15, -r * .6, r * 2.4, r * 1.6), paint(shader=radial(r * .15, r * .25, r * 1.3, [(.55, (0, 0, 0), .55), (1, (0, 0, 0), 0)])))
        c.drawOval(oval, paint(shader=radial(-r * .25, -r * .3, r * 1.3, [(0, (.13, .125, .115), 1), (1, (.045, .043, .04), 1)])))
        arc = skia.Path(); arc.addArc(oval, 205, 100); c.drawPath(arc, paint(IVORY, .3 * d, stroke=1.3 * s))
        c.restore()
    for n, (x, y, r, rot, notch) in enumerate(PADS):
        r *= s; rot += .025 * math.sin(t * .5 + n * 1.7)
        shade = .85 + .3 * ((n * .37) % 1)
        def pad(rr_):
            pth = skia.Path(); pth.moveTo(0, 0); pth.arcTo(skia.Rect.MakeXYWH(-rr_, -rr_, rr_ * 2, rr_ * 2), notch / 2, 360 - notch, False); pth.close(); return pth
        c.save(); c.translate(x + 2.5 * s, y + 3.5 * s); c.rotate(math.degrees(rot)); c.drawPath(pad(r * 1.04), fill((0, 0, 0), .45)); c.restore()
        c.save(); c.translate(x, y); c.rotate(math.degrees(rot))
        lit = lambda col: tuple(v * shade for v in col)
        pp = pad(r)
        c.drawPath(pp, paint(shader=radial(0, 0, r, [(0, lit((.03, .06, .04)), 1), (.7, lit((.06, .11, .07)), 1), (1, lit((.09, .15, .1)), 1)])))
        for k in range(1, 10):
            an = math.radians(notch / 2 + (360 - notch) * k / 10)
            v = skia.Path(); v.moveTo(0, 0); v.quadTo(math.cos(an + .12) * r * .45, math.sin(an + .12) * r * .45, math.cos(an) * r * .9, math.sin(an) * r * .9)
            c.drawPath(v, paint((.36, .48, .34), .16 * d, stroke=.7 * s))
        c.drawPath(pp, paint((.01, .02, .015), .7 * d, stroke=1 * s))
        c.restore()
        rim = skia.Path(); rim.addArc(skia.Rect.MakeXYWH(x - r + .6 * s, y - r + .6 * s, (r - .6 * s) * 2, (r - .6 * s) * 2), 220, 100)
        c.drawPath(rim, paint(IVORY, .3 * d, stroke=1.2 * s))
        if n % 3 == 1:
            gx, gy = x - r * .25, y - r * .2
            c.drawCircle(gx, gy, 5 * s, paint(shader=radial(gx, gy, 5 * s, [(0, IVORY, .35), (1, IVORY, 0)])))
            c.drawCircle(gx, gy, 1.1 * s, fill(IVORY, .7))
    for n, (x, y, z, rot) in enumerate(LEAVES):
        z *= 1.6 * s; maple = n % 2 == 0
        def leaf():
            pth = skia.Path()
            if maple:
                for k in range(61):
                    an = k / 60 * 2 * math.pi - math.pi / 2
                    lobe = abs(math.cos(2.5 * (an + math.pi / 2))) ** .7
                    rr_ = z * (.42 + .58 * lobe) * (.75 if .6 < an < 2.5 else 1)
                    (pth.moveTo if k == 0 else pth.lineTo)(math.cos(an) * rr_, math.sin(an) * rr_)
            else:
                pth.moveTo(0, z * .55); pth.quadTo(-z * 1.05, -z * .1, -z * .7, -z * .7); pth.quadTo(-z * .1, -z * .55, 0, -z * .78)
                pth.quadTo(z * .1, -z * .55, z * .7, -z * .7); pth.quadTo(z * 1.05, -z * .1, 0, z * .55)
            pth.close(); return pth
        col = (.58, .17, .11) if maple else (.72, .53, .18)
        c.save(); c.translate(x + 2 * s, y + 3 * s); c.rotate(math.degrees(rot)); c.drawPath(leaf(), fill((0, 0, 0), .4)); c.restore()
        c.save(); c.translate(x, y); c.rotate(math.degrees(rot))
        c.drawPath(leaf(), paint(shader=radial(-z * .2, -z * .3, z * 1.2, [(0, mix(col, IVORY, .2), .7), (1, tuple(v * .6 for v in col), .62)])))
        c.restore()
    for n, (x, base, tall, lean) in enumerate(REEDS):
        tall *= s; lean *= s
        for b in range(2):
            bx = x + (0 if b == 0 else 3.5 * s); bt = tall * (1 if b == 0 else .68); bl = lean * (1 if b == 0 else 1.5); w = (2.4 if b == 0 else 1.6) * s
            tipX, tipY = bx + bl, base - bt; cx_, cy_ = bx + bl * .2, base - bt * .55
            pth = skia.Path(); pth.moveTo(bx - w, base); pth.quadTo(cx_ - w * .6, cy_, tipX, tipY); pth.quadTo(cx_ + w * .6, cy_, bx + w, base); pth.close()
            c.drawPath(pth, fill((.13, .15, .09), .9 * d))
            e = skia.Path(); e.moveTo(bx + w * .6, base); e.quadTo(cx_ + w * .4, cy_, tipX, tipY); c.drawPath(e, paint(IVORY, .18 * d, stroke=.7 * s))
        if n % 2 == 0:
            c.save(); c.translate(x + lean * .86, base - tall * .86); c.rotate(math.degrees(math.atan2(-tall * .45, lean * .8)) + 90)
            c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(-2.4 * s, -13 * s, 4.8 * s, 15 * s), 2.4 * s, 2.4 * s), fill((.3, .19, .11), .95))
            c.restore()


BODY = [5.4, 8.0, 8.6, 8.0, 6.8, 5.4, 4.2, 3.1, 2.3, 1.6, 1.0]
SPINE = .0195 * UP


def koi(c, t, al):
    """draw.ts drawKoi(), its spine laid along the line behind the head."""
    if al <= .01: return
    line = g('line', lambda: Line(PATH_PTS))
    s = S * 1.08; hl = head_l(t)
    phase = t * (1.6 + KOI_V / UP * 16)
    sp = [line.at(hl - i * SPINE)[:2] for i in range(11)]
    n = len(sp); px, py = [], []
    for i in range(n):
        x, y = sp[i]
        if i > 0:
            ang = math.atan2(y - sp[i - 1][1], x - sp[i - 1][0]) + math.pi / 2
            fr = i / (n - 1); wv = math.sin(phase - i * .6) * (.6 + 3.4 * fr * fr) * s
            x += math.cos(ang) * wv; y += math.sin(ang) * wv
        px.append(x); py.append(y)
    lx, ly, rx, ry = [], [], [], []
    for i in range(n):
        i0, i1 = max(i - 1, 0), min(i + 1, n - 1)
        ang = math.atan2(py[i1] - py[i0], px[i1] - px[i0]) + math.pi / 2; bw = BODY[i] * s
        lx.append(px[i] + math.cos(ang) * bw); ly.append(py[i] + math.sin(ang) * bw); rx.append(px[i] - math.cos(ang) * bw); ry.append(py[i] - math.sin(ang) * bw)
    hx, hy = px[0], py[0]; ha = math.atan2(hy - py[1], hx - px[1])
    tx, ty = px[-1], py[-1]; ta = math.atan2(ty - py[-2], tx - px[-2]); sw = math.sin(phase - 6.5) * .55
    P = lambda an, r: (tx + math.cos(ta + an + sw) * r * s, ty + math.sin(ta + an + sw) * r * s)
    tail = skia.Path(); tail.moveTo(tx, ty)
    tail.quadTo(*P(.75, 11), *P(.45, 18)); tail.quadTo(*P(0, 9), *P(-.45, 18)); tail.quadTo(*P(-.75, 11), tx, ty); tail.close()
    c.drawPath(tail, fill(KOI_ORANGE, .42 * al))
    fa = math.atan2(py[2] - py[1], px[2] - px[1]); flutter = math.sin(phase * .7) * .22
    for side in (-1, 1):
        c.save(); c.translate(px[2], py[2]); c.rotate(math.degrees(fa + side * (1.05 + flutter)))
        c.drawOval(skia.Rect.MakeXYWH(0, -3.6 * s, 17 * s, 7.2 * s), fill(KOI_CREAM, .32 * al)); c.restore()
    body = skia.Path(); body.moveTo(lx[0], ly[0])
    for i in range(1, n - 1): body.quadTo(lx[i], ly[i], (lx[i] + lx[i + 1]) / 2, (ly[i] + ly[i + 1]) / 2)
    body.lineTo(lx[-1], ly[-1]); body.quadTo(px[-1], py[-1], rx[-1], ry[-1])
    for i in range(n - 2, 0, -1): body.quadTo(rx[i], ry[i], (rx[i] + rx[i - 1]) / 2, (ry[i] + ry[i - 1]) / 2)
    body.lineTo(rx[0], ry[0]); sn = 7.6 * s
    body.quadTo(rx[0] + math.cos(ha) * sn * .75, ry[0] + math.sin(ha) * sn * .75, hx + math.cos(ha) * sn, hy + math.sin(ha) * sn)
    body.quadTo(lx[0] + math.cos(ha) * sn * .75, ly[0] + math.sin(ha) * sn * .75, lx[0], ly[0]); body.close()
    c.drawPath(body, fill(KOI_ORANGE, .96 * al))
    c.save(); c.clipPath(body, doAntiAlias=True)
    for i, off, rw, rh, col, pa in ((0, 0, 7.5, 6, KOI_CREAM, .95), (2, 1.5, 9, 7.5, KOI_RED, .92), (4, -1.5, 9, 6.5, KOI_RED, .9), (6, 1, 6, 3.6, KOI_RED, .85), (8, 0, 4, 2.4, KOI_CREAM, .7)):
        an = math.atan2(py[i + 1] - py[i], px[i + 1] - px[i])
        c.save(); c.translate(px[i] - math.sin(an) * off * s, py[i] + math.cos(an) * off * s); c.rotate(math.degrees(an))
        c.drawOval(skia.Rect.MakeXYWH(-rw * s, -rh * s, rw * 2 * s, rh * 2 * s), fill(col, pa * al)); c.restore()
    c.drawRect(skia.Rect.MakeXYWH(hx - 120 * s, hy - 120 * s, 240 * s, 240 * s), fill(WATER, .26 * al))   # seen through the water
    c.restore()
    back = skia.Path(); back.moveTo(px[1], py[1])
    for i in range(2, 7): back.lineTo(px[i], py[i])
    c.drawPath(back, paint(KOI_CREAM, .22 * al, stroke=1.2 * s))
    for side in (-1, 1):
        ex = hx + math.cos(ha) * 2.6 * s + math.cos(ha + math.pi / 2) * side * 3.8 * s
        ey = hy + math.sin(ha) * 2.6 * s + math.sin(ha + math.pi / 2) * side * 3.8 * s
        c.drawCircle(ex, ey, 1.2 * s, fill((.06, .04, .04), .9 * al))


FAM = 0                           # one family, so the buds join in one picture (as in the game's gold arc)


def bud_state(t, i):
    """-1 closed; then 0..1 opening, once the koi's head has passed it."""
    line = g('line', lambda: Line(PATH_PTS))
    lb = BUDS_AT[i] * line.L
    hl = head_l(t)
    if hl < lb - 30: return -1.0
    dt = t - TE
    # when the head reached it (solve head_l = lb - 30; the head moves at ~KOI_V here)
    tp = (lb - 30 - line.L * KOI_L0) / KOI_V
    return clamp((dt - tp) / .75)


def stroke_and_buds(c, t, al):
    line = g('line', lambda: Line(PATH_PTS)); s = S
    l0, l1 = BUDS_AT[0] * line.L, BUDS_AT[-1] * line.L
    hl = head_l(t)
    br = .5 + .5 * math.sin(2 * math.pi * .1 * t)
    tint = TINTS[FAM]; col = mix(tint, BRASS, .5)
    # the picture's line, drawn behind the koi from the first bud to the last
    end = min(hl - 2.6 * SPINE, l1)
    if end > l0:
        pts = line.span(l0, end); f1 = (end - l0) / (l1 - l0)
        ribbon(c, pts, 12 * s, 1, fill(col, .08 * al), 0, f1)
        ribbon(c, pts, 3.6 * s, 1, fill(col, .82 * al), 0, f1)
        if f1 < 1: pglow(c, *pts[-1], 10 * s, IVORY, .6 * al)
    # the wake: a band of light in the water just behind the tail
    w0 = max(0.0, hl - 1100); pts = line.span(w0, hl - SPINE)
    if len(pts) > 2:
        ribbon(c, pts, 18 * s, 0, fill(IVORY, .035 * al)); ribbon(c, pts, 7 * s, 0, fill(BRASS, .1 * al))
        ribbon(c, pts, 2.2 * s, 0, fill(mix(BRASS, IVORY, .45), .55 * al))
    return br, tint


def buds(c, t, al, br, tint):
    line = g('line', lambda: Line(PATH_PTS)); s = S
    for i, f in enumerate(BUDS_AT):
        x, y, _ = line.at(f * line.L); o = bud_state(t, i); ph = 1.3 * i + .4
        b = .5 + .5 * math.sin(2 * math.pi * .1 * t + ph * .3)
        closed = 1.0 if o < 0 else 1 - sm(0, .3, o)
        if closed > .01:
            pglow(c, x, y, 15 * s, tint, (.28 + .12 * b) * closed * al)
            c.drawCircle(x, y, 9 * s, paint(tint, (.42 + .2 * b) * closed * al, stroke=1.1 * s))
            pth = skia.Path(); pth.moveTo(x, y - 5.6 * s); pth.quadTo(x + 4 * s, y + .6 * s, x, y + 3.6 * s); pth.quadTo(x - 4 * s, y + .6 * s, x, y - 5.6 * s); pth.close()
            c.drawPath(pth, fill(tint, .95 * closed * al))
        if o >= 0:
            oe = out3(o)
            pglow(c, x, y, (16 + 16 * (1 - oe)) * s, tint, (.5 * (1 - oe) + .2 + .08 * b) * al)
            c.save(); c.translate(x, y); c.rotate(math.degrees(ph)); k = s * (.45 + .55 * oe); c.scale(k, k)
            lp = skia.Paint(); lp.setAlphaf(al * sm(0, .3, o))
            c.drawPicture(bloom_picture(FAM), None, lp); c.restore()


def drops():
    """Rain on the pond: rings in the water. The breath out lands as the first and strongest."""
    def make():
        r = np.random.default_rng(11); out = [(TE, CX, CY, 1.5)]
        tt = TE - 1.0
        while tt < DIM1 + .5:
            tt += .2 + .25 * r.random()
            x, y = r.random() * W, r.random() * H
            if 700 < x < 3140 and 1260 < y < 1820 and r.random() < .7: continue     # fewer under the words
            out.append((tt, x, y, .45 + .5 * r.random()))
        return out
    return g('drops', make)


WATER_EFFECT = None


def water(t):
    global WATER_EFFECT
    if WATER_EFFECT is None: WATER_EFFECT = skia.RuntimeEffect.MakeForShader(WATER_SKSL)
    line = g('line', lambda: Line(PATH_PTS))
    ws, hs = W // WATER_SCALE, H // WATER_SCALE; ru = UP / WATER_SCALE
    live = sorted([d for d in drops() if 0 <= t - d[0] < 3.2], key=lambda d: -d[0])[:8]
    rip = []
    for d in live: rip += [d[1] / UP, d[2] / UP, t - d[0], d[3]]
    rip += [0, 0, 0, 0] * (8 - len(live))
    hx, hy, hd = line.at(head_l(t))
    u = np.array([ru, hs, t, 1, 0, 0, MOON[0] / UP, MOON[1] / UP, *IVORY, hx / UP, hy / UP, hd, KOI_V / UP, *rip], np.float32)
    s = skia.Surface(ws, hs); c = s.getCanvas()
    p = skia.Paint(); p.setShader(WATER_EFFECT.makeShader(skia.Data.MakeWithCopy(u.tobytes())))
    c.drawRect(skia.Rect.MakeWH(ws, hs), p)
    return s.makeImageSnapshot(), live


def push(t):
    return 1 + .045 * inout((t - TE) / (DIM1 - TE))


def world(t):
    """Pond at night, as the game draws it, in a slow push-in."""
    s = a.surface(); c = s.getCanvas()
    img, live = water(t)
    z = push(t)
    c.save(); c.translate(CX, 1100); c.scale(z, z); c.translate(-CX, -1100)
    c.save(); c.scale(WATER_SCALE, WATER_SCALE); c.drawImage(img, 0, 0, a._SAMP, None); c.restore()
    flora(c, t)
    al = 1.0
    br, tint = stroke_and_buds(c, t, al)
    koi(c, t, al)
    buds(c, t, al, br, tint)
    for d in live:                                  # the crest of each ring catching light (drawRings)
        age = t - d[0]; r = (age * .17 + .004) * UP; k = (1 - age / 3.2) ** 2 * d[3]
        c.drawCircle(d[1], d[2], r, paint(IVORY, .03 * k, stroke=6 * S)); c.drawCircle(d[1], d[2], r, paint(IVORY, .1 * k, stroke=.7 * S))
    c.restore()
    # a lens's falloff, so the eye goes to the middle
    c.drawRect(skia.Rect.MakeWH(W, H), paint(shader=radial(CX, 1150, 2500, [(0, (0, 0, 0), 0), (.6, (0, 0, 0), .12), (1, (0, 0, 0), .6)])))
    return s


# ---------------------------------------------------------------- the breath out and the wave

def wave_state(t):
    u = (t - TE) / WS
    if u < 0 or u >= 1: return -1.0, 0.0, u
    return a.wave_reach() * a.wave_front(u), a.wave_fade(u), u


def charge(t):
    return ease((t - (BRAKE - .1)) / .55) * (1 - ease((t - TE) / .3))


def reveal(c, img, R, edge):
    mask = radial(CX, CY, R + edge, [(0, (1, 1, 1), 1), (max(0, R - edge) / (R + edge), (1, 1, 1), 1), (1, (1, 1, 1), 0)])
    c.saveLayer(None, None)
    c.drawImage(img, 0, 0, a._SAMP, None)
    mp_ = skia.Paint(); mp_.setBlendMode(skia.BlendMode.kDstIn); mp_.setShader(mask)
    c.drawRect(skia.Rect.MakeWH(W, H), mp_)
    c.restore()


# ---------------------------------------------------------------- words

def tracked(c, text, x, y, size, rgb, al, track, weight=600, rise=0.0):
    if al <= .002: return
    f = font(size, weight); ws = [f.measureText(ch) for ch in text]
    total = sum(ws) + track * (len(text) - 1); x0 = x - total / 2
    for ch, w in zip(text, ws):
        c.drawString(ch, x0, y + rise, f, paint(rgb, al)); x0 += w + track


def words(c, t):
    size = g('size', lambda: fit_size(LINES, 1900, start=210))
    if t < A_OUT + EXIT_S:
        inked(c, LINES[0], CX, TEXT_Y, size, rgb=TEXT, leave=inout((t - A_OUT) / EXIT_S))
    elif t >= A_IN:
        inked(c, LINES[0], CX, TEXT_Y, size, rgb=TEXT, pen=a.pen_at(LINES[0], t - A_IN))
    if B_IN <= t < B_OUT + EXIT_S:
        inked(c, LINES[1], CX, TEXT_Y, size, rgb=TEXT, pen=a.pen_at(LINES[1], t - B_IN), leave=inout((t - B_OUT) / EXIT_S))
    if C_IN <= t < C_OUT + EXIT_S:
        s2 = g('size2', lambda: fit_size(ANSWER, 2040, start=180))
        lv = inout((t - C_OUT) / EXIT_S)
        k = out3((t - C_IN) / .7) * (1 - lv)
        tracked(c, LABEL, CX, LABEL_Y, 66, GOLD, .95 * k, 30, rise=(1 - k) * 3 * a.PT - lv * 8 * a.PT)
        for j, line in enumerate(ANSWER):
            inked(c, line, CX, ANS_Y[j], s2, rgb=TEXT, pen=a.pen_at(line, t - C_IN - .2 - .45 * j), leave=lv)


# ---------------------------------------------------------------- one frame

def frame(f):
    t = (f % N) / FPS
    s = a.surface(); c = s.getCanvas()
    Rw, amp, wu = wave_state(t)
    pond = 0.0                                      # how much of the window the pond has taken over
    dim = 1 - inout((t - DIM0) / (DIM1 - DIM0))
    if Rw > 0:
        reveal(c, world(t).makeImageSnapshot(), Rw * a.U, .16 * a.U)
    elif TE + WS <= t < DIM1:
        pond = dim
        p = skia.Paint(); p.setAlphaf(dim)
        c.drawImage(world(t).makeImageSnapshot(), 0, 0, a._SAMP, p)
    ck = clock_level(t)
    clock(c, t, ck)
    feed(c, t)
    ch = charge(t)
    a.field(c, t, charge=ch, flare=.25 * math.exp(-(t - TE) * 5) if t >= TE else 0, waveR=Rw, waveAmp=amp, waveU=max(0, wu))
    fk = feed_level(t)

    def light(x, y):
        v = .55 + 1.3 * ck * np.exp(-((x - CX) ** 2 / 900 ** 2 + (y - 1050) ** 2 / 560 ** 2))
        v = v + 1.0 * fk * np.exp(-((x - CX) ** 2 / 1100 ** 2 + (y - 800) ** 2 / 700 ** 2))
        v = v + 1.6 * ch * np.exp(-(np.hypot(x - CX, y - CY) / 420) ** 2)
        if Rw > 0:                                  # the wave wipes the glass clear as it passes
            d = np.hypot(x - CX, y - CY)
            v = v + 1.4 * np.exp(-((d - Rw * a.U) / 150) ** 2) * amp
            v = v * a.sstep(Rw * a.U - 320, Rw * a.U - 40, d)
        elif pond > 0:
            v = v * (1 - pond)
        return np.maximum(v, 0)
    warmth = ck * (1 - fk)
    rgb = mix(mix(a.RAIN['detail'], (1, .86, .7), .55 * warmth), (.8, .88, 1), .3 * fk)
    g('rain', lambda: a.Rain(T, beads=1100, runners=30)).draw(c, f % N, light=light, rgb=rgb)
    words(c, t)
    return a.readout(s)


# ---------------------------------------------------------------- render (memory-bounded, as the header's)

def _init_worker(): os.nice(10)
def _call(f): return frame(f).tobytes()


def _avail_gb():
    import psutil
    return psutil.virtual_memory().available / 2 ** 30


def icc():
    from PIL import ImageCms
    return ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()


def render(out='search.mp4', procs=3, ahead=5, min_gb=3.0, abort_gb=1.5):
    """At most `ahead` frames in flight, 3 low-priority workers; pauses under min_gb free, stops under abort_gb."""
    import time
    from collections import deque
    from PIL import Image
    out = os.path.join(HERE, out); tmp = out + '.part.mp4'
    enc = subprocess.Popen(['nice', '-n', '10', 'ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}',
                            '-r', str(FPS), '-i', '-', '-vf', f'scale={OUT_W}:{OUT_H}:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p',
                            '-c:v', 'libx264', '-preset', 'slow', '-threads', '4', '-crf', '15', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level:v', '5.1',
                            '-g', str(FPS * 2), '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709',
                            '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
                            '-movflags', '+faststart', '-an', tmp], stdin=subprocess.PIPE)
    ok = False
    try:
        with mp.Pool(procs, initializer=_init_worker) as pool:
            q = deque(); nxt = 0
            for k in range(N):
                while nxt < N and len(q) < ahead:
                    while _avail_gb() < min_gb:
                        if _avail_gb() < abort_gb: raise MemoryError(f'only {_avail_gb():.1f} GB available; stopped at frame {k}')
                        time.sleep(.5)
                    q.append(pool.apply_async(_call, (nxt,))); nxt += 1
                b = q.popleft().get()
                if k == 0:
                    Image.frombytes('RGB', (W, H), b).save(os.path.join(HERE, 'search-poster.png'), icc_profile=icc())
                enc.stdin.write(b); del b
                if k % 30 == 0: print(f'{k}/{N}  {_avail_gb():.1f} GB free', flush=True)
        ok = True
    finally:
        enc.stdin.close(); enc.wait()
        if ok and enc.returncode == 0: os.replace(tmp, out)
        elif os.path.exists(tmp): os.remove(tmp)
    print('wrote', out if ok else 'nothing')


def stills(secs, out):
    from PIL import Image, ImageDraw
    tiles = []
    for sec in secs:
        im = Image.fromarray(frame(int(round(sec * FPS)))).resize((W // 5, H // 5), Image.LANCZOS)
        d = ImageDraw.Draw(im); d.text((10, 8), f't={sec}s', fill=(80, 230, 200))
        x0, y0, x1, y1 = SAFE; d.rectangle((x0 // 5, y0 // 5, x1 // 5, y1 // 5), outline=(255, 60, 60))
        tiles.append(im)
    cols = 2; rows = (len(tiles) + 1) // 2
    sheet = Image.new('RGB', (cols * (W // 5 + 10), rows * (H // 5 + 10)), (40, 40, 40))
    for i, im in enumerate(tiles): sheet.paste(im, ((i % cols) * (W // 5 + 10), (i // cols) * (H // 5 + 10)))
    sheet.save(out); print('wrote', out)


if __name__ == '__main__':
    if '--stills' in sys.argv:
        i = sys.argv.index('--stills')
        stills([float(x) for x in sys.argv[i + 1].split(',')], sys.argv[i + 2] if len(sys.argv) > i + 2 else os.path.join(HERE, 'stills.png'))
    elif '--frame' in sys.argv:
        from PIL import Image
        i = sys.argv.index('--frame'); sec = float(sys.argv[i + 1])
        Image.fromarray(frame(int(round(sec * FPS)))).save(sys.argv[i + 2])
    else:
        render()
