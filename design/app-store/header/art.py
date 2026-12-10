"""Drawing pieces for the product-page header, ported from the app so the video looks like Inverna itself:

- the sound orb: clear glass that bends what's behind it (GlassLens), with three tilted rings of light,
  a rim lit from the top right and the scene's colour pooling low (src/ui/rn/sound/LensLightCanvas.tsx);
- the sound ribbon: five fine strands, brass at the heart (src/ui/rn/sound/RibbonCanvas.tsx);
- the breath from the island and the wave it lets out: the app's own SkSL (src/ui/rn/backdrop/fieldShader.ts);
- the Theta rain drops on the window, and the scene renders as pillars behind it;
- the Inverna mark (assets/brand/inverna-mark.svg), and a morph from the orb's three rings to its three cut-outs.

Skia at 3840x1646, rendered in half-float and dithered to 8-bit so the dark gradients don't band.

Geometry (check in App Store Connect's Preview): iPhone portrait is assumed to show the centred 1646x1646
square from the canvas top. One app point is then about 4.19 px on a 393 pt iPhone. Nothing is drawn on the
Dynamic Island; light starts just under it, as the app's IslandBreath does.
"""
import os, re, math
import numpy as np
import skia

W, H, FPS = 3840, 1646, 30
CX, CY = 1920, 840
U = 1646                 # the phone's width in canvas px: the app's shader units
ISLAND_Y = 192           # the island's lower edge, where the app's breathOrigin puts the light (48 pt down):
                         # y 201 on a 393 pt iPhone, 180 on a 440 pt Pro Max, if the iPhone shows the square from the top
R_ORB = 450
PT = U / 393             # canvas px per app point on a 393 pt iPhone

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..', '..'))
SCENES = os.path.join(REPO, 'design', 'app-store', 'screenshots', 'scenes')
MARK_SVG = os.path.join(REPO, 'assets', 'brand', 'inverna-mark.svg')


def hexc(h): return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))


# Theta rain's palette (src/core/backdrop/scenes.ts) and the app's brass accent.
RAIN = dict(canopy=hexc('#1E467A'), mid=hexc('#3464A2'), horizon=hexc('#1B3A63'), caustic=hexc('#A8D0FA'), detail=hexc('#D6EBFF'))
BRASS = hexc('#C9A55E')
PALE = hexc('#9FC3EE')
IVORY = (.94, .92, .87)


def sstep(a, b, x):
    t = np.clip((np.asarray(x, dtype=np.float64) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ease(x):
    x = min(1.0, max(0.0, float(x)))
    return x * x * x * (x * (6 * x - 15) + 10)


def lerp(a, b, t): return a + (b - a) * t
def mix3(a, b, t): return tuple(lerp(x, y, t) for x, y in zip(a, b))


def color(rgb, a=1.0):
    r, g, b = [min(1.0, max(0.0, v)) for v in rgb]
    return skia.Color4f(r, g, b, min(1.0, max(0.0, a))).toColor()


def paint(rgb=(1, 1, 1), a=1.0, stroke=None, blur=None, plus=False, shader=None):
    p = skia.Paint()
    p.setAntiAlias(True)
    p.setColor(color(rgb, a))
    if stroke is not None:
        p.setStyle(skia.Paint.kStroke_Style); p.setStrokeWidth(stroke)
        p.setStrokeCap(skia.Paint.kRound_Cap); p.setStrokeJoin(skia.Paint.kRound_Join)
    if blur: p.setMaskFilter(skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, blur))
    if plus: p.setBlendMode(skia.BlendMode.kPlus)
    if shader is not None:
        p.setShader(shader)
        if a < 1: p.setAlphaf(max(0.0, a))
    return p


def radial(x, y, r, stops):
    """stops: [(pos, rgb, alpha)]"""
    return skia.GradientShader.MakeRadial(skia.Point(x, y), max(r, 1e-3), [color(c, a) for _, c, a in stops], [p for p, _, _ in stops])


def sweep(x, y, stops):
    return skia.GradientShader.MakeSweep(x, y, [color(c, a) for _, c, a in stops], [p for p, _, _ in stops])


def linear(p0, p1, stops):
    return skia.GradientShader.MakeLinear([skia.Point(*p0), skia.Point(*p1)], [color(c, a) for _, c, a in stops], [p for p, _, _ in stops])


def glow(c, x, y, r, rgb, a, falloff=((0, 1), (.35, .45), (1, 0))):
    if a <= 0.002 or r <= 1: return
    c.drawCircle(x, y, r, paint(plus=True, shader=radial(x, y, r, [(p, rgb, a * k) for p, k in falloff])))


def surface():
    s = skia.Surface.MakeRaster(skia.ImageInfo.Make(W, H, skia.kRGBA_F16_ColorType, skia.kPremul_AlphaType))
    s.getCanvas().clear(skia.ColorBLACK)
    return s


_DITHER = None
def readout(s):
    """Half-float surface -> RGB uint8 with a fixed 1-LSB dither (black stays 0, no banding).
    Converted in bands of rows so the float temporaries stay small."""
    global _DITHER
    a = s.makeImageSnapshot().toarray(colorType=skia.kRGBA_F16_ColorType)
    if _DITHER is None:
        _DITHER = (np.random.default_rng(7).random((H, W, 1), dtype=np.float32) - .5)
    out = np.empty((H, W, 3), np.uint8)
    for y0 in range(0, H, 256):
        v = a[y0:y0 + 256, :, :3].astype(np.float32) * 255
        v += np.where(v > .6, _DITHER[y0:y0 + 256], 0)
        np.clip(v + .5, 0, 255, out=v)
        out[y0:y0 + 256] = v
    return out


def poly(xs, ys, close=False):
    p = skia.Path()
    p.moveTo(float(xs[0]), float(ys[0]))
    for x, y in zip(xs[1:], ys[1:]): p.lineTo(float(x), float(y))
    if close: p.close()
    return p


def noise1(seed, x):
    return (np.sin(x * 1.7 + seed * 12.9) * .5 + np.sin(x * 3.1 + seed * 7.3) * .3 + np.sin(x * 5.3 + seed * 3.1) * .2)


_SAMP = skia.SamplingOptions(skia.FilterMode.kLinear, skia.MipmapMode.kLinear)


# ---------------------------------------------------------------- text

_FM = skia.FontMgr()
_TF = {}
def font(size, weight=400):
    if weight not in _TF:
        _TF[weight] = _FM.matchFamilyStyle('.AppleSystemUIFont', skia.FontStyle(weight, 5, skia.FontStyle.kUpright_Slant))
    f = skia.Font(_TF[weight], size); f.setSubpixel(True); f.setEdging(skia.Font.Edging.kAntiAlias)
    return f


PEN_CPS, PEN_SOFT = 21, 6     # WelcomeArc.tsx: the pen's pace in characters a second, and its soft edge in characters


def pen_at(text, since):
    """Where onboarding's pen is (in characters) `since` seconds after it starts: one eased move along the line."""
    end = len(text) + PEN_SOFT
    u = max(0.0, min(1.0, since / (end / PEN_CPS)))
    return end * (.5 - .5 * math.cos(math.pi * u))


def inked(c, text, x, y, size, rgb=(1, 1, 1), pen=1e9, leave=0.0, weight=600):
    """A centred line inked word by word as onboarding writes it (WelcomeArc.tsx InkWord): each word fades up
    and rises 3 pt as the pen passes over it. `leave` 0..1: the line lifts 8 pt and fades (EXIT_MS)."""
    if leave >= 1: return
    f = font(size, weight)
    words = text.split(' ')
    space = f.measureText(' ')
    widths = [f.measureText(w) for w in words]
    x0 = x - (sum(widths) + space * (len(words) - 1)) / 2
    at = 0
    lift = 8 * PT * leave
    for w, ww in zip(words, widths):
        k = max(0.0, min(1.0, (pen - at) / (len(w) + PEN_SOFT)))
        ink = k * k * (3 - 2 * k) * (1 - leave)
        if ink > .002:
            c.drawString(w, x0, y - lift + (1 - k * k * (3 - 2 * k)) * 3 * PT, f, paint(rgb, ink))
        x0 += ww + space; at += len(w) + 1


def fit_size(texts, max_w, weight=600, start=200):
    """The largest size at which every line fits max_w: one size for all of them."""
    size = start
    while size > 20 and max(font(size, weight).measureText(t) for t in texts) > max_w: size -= 2
    return size


# ---------------------------------------------------------------- the scene pillars

def pano(order, blend=320):
    """The app's scene renders side by side as tall pillars at canvas height, cross-faded at the seams (cyclic)."""
    from PIL import Image
    import scipy.ndimage as nd
    ims = []
    for n in order:
        im = Image.open(os.path.join(SCENES, f'scene-{n}.png')).convert('RGB')
        w = round(im.width * H / im.height)
        arr = np.asarray(im.resize((w, H), Image.LANCZOS)).astype(np.float32) / 255
        # take out the scene art's fine lines (arcs, smoke strands, specks): a grey opening removes anything
        # thinner than the kernel and keeps the broad glows that make the pillars
        arr = np.stack([nd.grey_opening(arr[..., ch], size=(11, 11)) for ch in range(3)], -1)
        ims.append(nd.gaussian_filter(arr, (3, 3, 0)))
    pw = ims[0].shape[1]; total = pw * len(ims)
    P = np.zeros((H, total, 3), np.float32); Wt = np.zeros((1, total, 1), np.float32)
    r = np.linspace(0, 1, blend, dtype=np.float32)
    for i, im in enumerate(ims):
        ext = np.concatenate([im[:, ::-1][:, pw - blend // 2:], im, im[:, ::-1][:, :blend // 2]], 1)
        wgt = np.ones(pw + blend, np.float32); wgt[:blend] = r; wgt[-blend:] = r[::-1]
        X = (np.arange(pw + blend) + i * pw - blend // 2) % total
        np.add.at(P, (slice(None), X), ext * wgt[None, :, None])
        np.add.at(Wt, (slice(None), X), wgt[None, :, None])
    P /= np.maximum(Wt, 1e-3)
    a = np.dstack([np.clip(P, 0, 1), np.ones(P.shape[:2], np.float32)])
    return skia.Image.fromarray(np.ascontiguousarray((a * 255 + .5).astype(np.uint8)), colorType=skia.kRGBA_8888_ColorType), pw


def draw_pano(c, img, offset, gain=1.0, sat=1.0, floor=0.0):
    """The cyclic panorama shifted left by offset. `floor` is subtracted after the gain, which takes out the
    scene art's haze so the pillars read as light on black rather than mist."""
    lum = (.2126, .7152, .0722)
    m = []
    for i in range(3):
        m += [((1 - sat) * lum[j] + (sat if i == j else 0)) * gain for j in range(3)] + [0, -floor]
    m += [0, 0, 0, 1, 0]
    p = skia.Paint(); p.setColorFilter(skia.ColorFilters.Matrix(m))
    w = img.width(); x = -(offset % w)
    while x < W:
        c.drawImage(img, x, 0, _SAMP, p); x += w


def status_band(c, k=.92, y1=360):
    """Keeps the status-bar band dark so the island and the clock sit on black."""
    c.drawRect(skia.Rect.MakeLTRB(0, 0, W, y1), paint(shader=linear((0, 0), (0, y1), [(0, (0, 0, 0), k), (1, (0, 0, 0), 0)])))


def side_falloff(c, k=.4):
    for xa, xb in ((0, 900), (W, W - 900)):
        c.drawRect(skia.Rect.MakeLTRB(min(xa, xb), 0, max(xa, xb), H),
                   paint(shader=linear((xa, 0), (xb, 0), [(0, (0, 0, 0), k), (1, (0, 0, 0), 0)])))


# ---------------------------------------------------------------- the ribbon (RibbonCanvas.tsx)

def draw_ribbon(c, cycles, level, alpha=1.0, cy=CY, band=520, tint=RAIN['caustic'], accent=BRASS, motion=.6, gather=0.0):
    """Five strands across the canvas. `cycles` = phase / 2pi; the app's phase rates (1, -0.7, 1.3) are rounded to
    (1, -2/3, 4/3) so that a whole number of cycles per loop is seamless."""
    if alpha <= .002: return
    ph = 2 * np.pi * cycles
    X = np.arange(-20, W + 21, 8, dtype=np.float64)
    u = X / W
    env = np.sin(np.pi * np.clip(u, 0, 1))
    amp = band * (0.03 + (0.12 + 0.08 * motion) * level)
    fade_pos = [0, .18, .5, .82, 1]
    glow_a = (0.12 + 0.55 * level) * alpha
    line_a = (0.3 + 0.62 * level) * alpha
    for k, (rgb, wd, a) in sorted({0: (tint, .8, .45), 4: (tint, .8, .45), 1: (tint, 1, .65), 3: (tint, 1, .65), 2: (accent, 1.5, 1)}.items()):
        spread = (k - 2) * (1.4 + 2 * level) * PT
        wave = (np.sin(u * 2 * np.pi * 1.1 + ph + k * .35) + .45 * np.sin(u * 2 * np.pi * 2.6 - ph * 2 / 3 + k * .6)
                + .2 * np.sin(u * 2 * np.pi * 4.3 + ph * 4 / 3))
        Y = cy + spread * env + wave * amp * env
        # gather: the strands are drawn in toward the orb, as if the sound were gathering into it
        Xg = CX + (X - CX) * (1 - gather)
        Y = cy + (Y - cy) * (1 - .6 * gather)
        path = poly(Xg, Y)
        x0g, x1g = CX - CX * (1 - gather), CX + (W - CX) * (1 - gather) + 1
        def grad(aa): return linear((x0g, 0), (x1g, 0), [(p, rgb, aa * m) for p, m in zip(fade_pos, (0, .7, 1, .7, 0))])
        c.drawPath(path, paint(stroke=wd * 4 * PT, blur=5 * PT, shader=grad(a * .8), a=glow_a))
        c.drawPath(path, paint(stroke=wd * PT, shader=grad(a), a=line_a))


# ---------------------------------------------------------------- the orb (GlassLens + LensLightCanvas.tsx)

# The glass: clear, no tint. It bends what's behind it, most near the rim, with a little colour split there,
# as the app's native clear Liquid Glass does. Samples the snapshot of the canvas behind the orb.
LENS_SKSL = '''
uniform shader bg;
uniform float2 c;
uniform float R;
float k(float r) { return 0.9 + 0.1 * r * r + 0.55 * pow(smoothstep(0.62, 1.0, r), 2.0); }
half4 main(float2 p) {
  float2 d = p - c;
  float r = length(d) / R;
  if (r >= 1.0) { return half4(0); }
  float ca = 0.025 * smoothstep(0.7, 1.0, r);
  float2 q = c + d * k(r);
  // a touch soft, and darker: what's seen through thick glass, so the light inside it leads
  float b = 5.0 + 9.0 * r;
  half4 g = 0.4 * bg.eval(q) + 0.15 * (bg.eval(q + float2(b, 0)) + bg.eval(q - float2(b, 0)) + bg.eval(q + float2(0, b)) + bg.eval(q - float2(0, b)));
  half rr = bg.eval(c + d * (k(r) + ca)).r;
  half bb = bg.eval(c + d * (k(r) - ca)).b;
  float aa = 1.0 - smoothstep(0.995, 1.0, r);
  float dark = mix(0.42, 0.75, smoothstep(0.55, 1.0, r));
  return half4(mix(g.r, rr, 0.5), g.g, mix(g.b, bb, 0.5), 1.0) * dark * aa;
}
'''
_LENS = None


def glass(c, s, cx, cy, R, a=1.0):
    """Redraw the disc of the canvas behind the orb as seen through the glass."""
    global _LENS
    if a <= .002: return
    if _LENS is None: _LENS = skia.RuntimeEffect.MakeForShader(LENS_SKSL)
    img = s.makeImageSnapshot(skia.IRect.MakeLTRB(int(cx - R - 40), int(cy - R - 40), int(cx + R + 40), int(cy + R + 40)))
    m = skia.Matrix.Translate(cx - R - 40, cy - R - 40)
    child = img.makeShader(skia.TileMode.kClamp, skia.TileMode.kClamp, skia.SamplingOptions(skia.FilterMode.kLinear), m)
    sh = _LENS.makeShader(skia.Data.MakeWithCopy(np.array([cx, cy, R], np.float32).tobytes()), child, 1)
    p = skia.Paint(); p.setShader(sh); p.setAlphaf(a); p.setAntiAlias(True)
    c.drawCircle(cx, cy, R, p)


SHAPES = [[(3, 5), (4, 6), (5, 7)], [(2, 5), (3, 4), (5, 6)], [(3, 4), (5, 3), (4, 7)], [(4, 5), (2, 6), (6, 5)], [(3, 6), (4, 3), (5, 4)], [(2, 3), (4, 5), (6, 4)]]
RADIUS = (0.4, 0.37, 0.33)
OFFSET = (0.03, 0.07, 0.12)
TILT = (0.78, 0.98, 0.62)
AZIMUTH = (0.4, 2.5, 4.5)


class Orb:
    """The Theta rain orb. Time enters as whole cycles per loop so it's seamless: the rings' spin turns once a
    loop, their precession sways (the app lets it drift; a sway reads the same over a few seconds)."""
    def __init__(self, T, shape=0, lean=3):
        self.T = T
        self.pair = SHAPES[shape]
        self.tilts = [t + .12 * math.sin(lean * 1.7 + k * 2.1) for k, t in enumerate(TILT)]
        self.az = [a + lean * .9 + shape * .35 for a in AZIMUTH]

    def ring(self, k, t, level=1.0, motion=.6, size=2 * R_ORB, cx=CX, cy=CY, steps=180):
        """Ring k (LensLightCanvas buildRing) as arrays, plus its near and far points for the depth gradient."""
        T = self.T; ph = 2 * np.pi * t / T
        n, m = self.pair[k]
        base = RADIUS[k] * size
        swing = .008 + (.012 + .016 * motion) * level
        sp = ph * (1, -1, 1)[k]
        breathe = 1 + .018 * math.sin(ph - k * .7) * level
        az = self.az[k] + .55 * math.sin(ph + k * 2.1)
        tilt = self.tilts[k] + .08 * math.sin(ph * 2 + k)
        st, ct, sa, ca = math.sin(tilt), math.cos(tilt), math.sin(az), math.cos(az)
        d = OFFSET[k] * size
        ox, oy = st * ca * d, st * sa * d
        th = np.linspace(0, 2 * np.pi, steps + 1)[:-1]
        r = base * breathe * (1 + swing * np.sin(n * th + sp) + swing * .5 * np.sin(m * th - sp + k))
        u, v = np.cos(th) * r, np.sin(th) * r
        x = cx + ox + ct * ca * u - sa * v
        y = cy + oy + ct * sa * u + ca * v
        near = (cx + ox - ct * ca * base, cy + oy - ct * sa * base)
        far = (cx + ox + ct * ca * base, cy + oy + ct * sa * base)
        return x, y, near, far

    SPECS = ((2, 'light', .5, .4, 1, 8), (1, 'accent', .95, .65, 1.5, 5), (0, 'light', .62, .45, 1, 4))

    def draw(self, c, s, t, cx=CX, cy=CY, R=R_ORB, level=1.0, a=1.0, rings=1.0, glyph=1.0, light=RAIN['detail'],
             bounce=RAIN['caustic'], accent=BRASS, glass_a=1.0, skip_rings=()):
        if a <= .002: return
        size = 2 * R; k_ = size / 232          # canvas px per app unit at the app's largest orb
        ph = 2 * np.pi * t / self.T
        glass(c, s, cx, cy, R, glass_a * a)
        # thick glass darkens toward its edge
        c.drawCircle(cx, cy, R, paint(shader=radial(cx, cy, R, [(0, (0, 0, 0), 0), (.7, (0, 0, 0), 0), (.9, (0, 0, 0), .26), (1, (0, 0, 0), .46)]), a=a))
        pool = .35 + .65 * level
        glow_ = .16 + .34 * level
        line = .32 + .6 * level
        c.drawCircle(cx, cy, R - k_, paint(shader=radial(cx - R + size * .3, cy - R + size * .76, size * .3, [(0, bounce, .2), (1, bounce, 0)]), a=pool * a))
        core = .18 + level * (.5 + .32 * math.sin(ph * 2))
        c.drawCircle(cx, cy + size * .02, size * .26, paint(plus=True, a=core * a, shader=radial(cx, cy + size * .02, size * .26,
                     [(0, accent, .4), (.3, accent, .16), (1, accent, 0)])))
        if rings > .002:
            for k, hue, la, ga, sw, bl in self.SPECS:
                if k in skip_rings: continue
                rgb = light if hue == 'light' else accent
                x, y, near, far = self.ring(k, t, level, size=size, cx=cx, cy=cy)
                path = poly(x, y, close=True)
                c.drawPath(path, paint(stroke=sw * 4 * k_, blur=bl * k_, plus=True, a=glow_ * rings * a,
                                       shader=linear(near, far, [(0, rgb, ga), (1, rgb, ga * .18)])))
                c.drawPath(path, paint(stroke=sw * k_, a=line * rings * a, shader=linear(near, far, [(0, rgb, la), (1, rgb, la * .18)])))
        # the rim: soft inner ring, the key light from the top right, a thin reflection inside it, the scene's colour lower left
        c.drawCircle(cx, cy, R - 2 * k_, paint(light, .1 * pool * a, stroke=3 * k_, blur=3 * k_, plus=True))
        key = (.88 + .12 * math.sin(ph)) * a
        pos = [0, .06, .74, .87, .96, 1]
        c.drawCircle(cx, cy, R - 1.2 * k_, paint(stroke=7 * k_, blur=5 * k_, plus=True, a=key,
                     shader=sweep(cx, cy, list(zip(pos, [light] * 6, [.2, 0, 0, .7, .3, .2])))))
        c.drawCircle(cx, cy, R - .9 * k_, paint(stroke=1 * k_, a=key, shader=sweep(cx, cy, list(zip(pos, [light] * 6, [.3, 0, 0, .95, .45, .3])))))
        c.drawCircle(cx, cy, R - size * .034, paint(stroke=3.2 * k_, blur=3.5 * k_, a=key,
                     shader=sweep(cx, cy, list(zip([0, .76, .87, .97, 1], [light] * 5, [0, 0, .18, 0, 0])))))
        c.drawCircle(cx, cy, R - 1.5 * k_, paint(stroke=2.4 * k_, blur=2 * k_, a=pool * a,
                     shader=sweep(cx, cy, list(zip([0, .26, .37, .48, 1], [bounce] * 5, [0, 0, .45, 0, 0])))))
        if glyph > .002:
            draw_glyph(c, 'rain', cx, cy, size * .17, accent, glyph * a)


GLYPHS = {'rain': ['M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242', 'M16 14v6', 'M8 14v6', 'M12 16v6']}
_SVG = {}
def draw_glyph(c, name, x, y, size, rgb, a, sw=1.5):
    if a <= .002: return
    if name not in _SVG:
        paths = ''.join(f'<path d="{d}"/>' for d in GLYPHS[name])
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" '
               f'stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">{paths}</svg>').encode()
        dom = skia.SVGDOM.MakeFromStream(skia.MemoryStream(svg)); dom.setContainerSize(skia.Size(24, 24))
        _SVG[name] = dom
    lp = skia.Paint(); lp.setColorFilter(skia.ColorFilters.Blend(color(rgb, a), skia.BlendMode.kSrcIn))
    c.saveLayer(None, lp)
    c.translate(x - size / 2, y - size / 2); c.scale(size / 24, size / 24)
    _SVG[name].render(c)
    c.restore()


# ---------------------------------------------------------------- the mark, and the morph into it

def _mark_subpaths(n=14):
    d = re.search(r' d="([^"]+)"', open(MARK_SVG).read()).group(1)
    toks = re.findall(r'[MLQCZ]|-?\d*\.?\d+(?:e-?\d+)?', d)
    out, cur, pos, i, cmd = [], [], None, 0, None
    def num():
        nonlocal i; v = float(toks[i]); i += 1; return v
    while i < len(toks):
        if toks[i] in 'MLQCZ': cmd = toks[i]; i += 1
        if cmd == 'M':
            if cur: out.append(np.array(cur))
            pos = (num(), num()); cur = [pos]; cmd = 'L'
        elif cmd == 'L':
            pos = (num(), num()); cur.append(pos)
        elif cmd == 'Q':
            c1 = np.array((num(), num())); e = np.array((num(), num())); p0 = np.array(pos)
            for t in np.linspace(0, 1, n)[1:]: cur.append(tuple((1 - t) ** 2 * p0 + 2 * (1 - t) * t * c1 + t * t * e))
            pos = tuple(e)
        elif cmd == 'C':
            c1 = np.array((num(), num())); c2 = np.array((num(), num())); e = np.array((num(), num())); p0 = np.array(pos)
            for t in np.linspace(0, 1, n)[1:]:
                cur.append(tuple((1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t * t * c2 + t ** 3 * e))
            pos = tuple(e)
        elif cmd == 'Z':
            if cur: out.append(np.array(cur)); cur = []
            cmd = None
    if cur: out.append(np.array(cur))
    return out


def resample(x, y, n):
    """A closed curve resampled to n points evenly by arc length, counter-clockwise on screen, from its leftmost point."""
    P = np.stack([x, y], 1)
    if 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1]) > 0: P = P[::-1]
    Q = np.vstack([P, P[:1]])
    seg = np.hypot(*np.diff(Q, axis=0).T); s = np.concatenate([[0], np.cumsum(seg)])
    tt = np.linspace(0, s[-1], n, endpoint=False)
    R = np.stack([np.interp(tt, s, Q[:, 0]), np.interp(tt, s, Q[:, 1])], 1)
    i0 = int(np.argmin(R[:, 0] - 1e-3 * R[:, 1]))
    return np.roll(R, -i0, 0)


class Mark:
    """The Inverna mark: a disc with three cut-outs (top wave, middle wave, teardrop)."""
    N = 360

    def __init__(self):
        self.holes = [np.array(p) for p in _mark_subpaths()[1:]]

    def hole(self, i, cx=CX, cy=CY, R=R_ORB):
        p = self.holes[i]
        return resample(cx + (p[:, 0] - 128) * R / 128, cy + (p[:, 1] - 128) * R / 128, self.N)


RING_TO_HOLE = {0: 0, 1: 1, 2: 2}     # outer pale ring -> top wave, brass ring -> middle wave, inner pale ring -> teardrop


def morph(c, s, orb, mark, m, t, cx=CX, cy=CY, R=R_ORB, light=RAIN['detail'], accent=BRASS, behind=None):
    """m = 0: the playing orb. m = 1: the mark, in ivory. Each of the orb's rings tightens into one of the mark's
    cut-outs while the glass fills with light from its centre; once the shapes have arrived, the light settles into
    the ivory disc and the cut-outs open onto the night behind it."""
    e_shape = ease(m / .62)                    # rings -> cut-out outlines
    e_fill = ease((m - .25) / .55)             # light fills the glass
    e_solid = ease((m - .55) / .45)            # ivory disc with open cut-outs
    e_glyph = 1 - ease(m / .25)
    orb.draw(c, s, t, cx, cy, R, level=1.0, rings=0.0, glyph=e_glyph, a=1.0)
    shapes = []; depth = {}
    for k in (2, 1, 0):
        x, y, near, far = orb.ring(k, t, 1.0, size=2 * R, cx=cx, cy=cy)
        depth[k] = (near, far)
        A = resample(x, y, Mark.N); B = mark.hole(RING_TO_HOLE[k], cx, cy, R)
        # stagger: the brass ring leads, the pale rings follow
        e = ease((e_shape - (0, .0, .12)[k] * (1 - e_shape)) )
        shapes.append((k, A + (B - A) * e))
    # light pooling from the centre outwards, then the solid disc
    if e_fill > 0 and e_solid < 1:
        rr = R * (.35 + .65 * e_fill)
        c.drawCircle(cx, cy, R, paint(plus=True, a=e_fill * (1 - e_solid),
                     shader=radial(cx, cy, rr, [(0, IVORY, .55), (.7, IVORY, .32), (1, IVORY, .0)])))
    if e_solid > 0:
        disc = skia.Path(); disc.setFillType(skia.PathFillType.kEvenOdd); disc.addCircle(cx, cy, R)
        for k, P in shapes: disc.addPoly([skia.Point(float(a), float(b)) for a, b in P], True)
        h_ = .5 - .5 * math.cos(2 * np.pi * t / 4.0)
        glow(c, cx, cy, R * 1.9, (1, .96, .88), (.12 + .04 * h_) * e_solid, ((0, 0), (.5, 1), (.62, .35), (1, 0)))
        c.drawPath(disc, paint(IVORY, e_solid))
        c.drawCircle(cx, cy, R, paint(IVORY, .45 * e_solid, stroke=3))
    # the ring lines, travelling into the cut-outs' edges and fading as the disc takes over. They start exactly as
    # the orb draws its rings (same alphas, blur and near-to-far depth fade), so nothing jumps when the morph begins,
    # and only brighten and even out as they travel.
    fade = 1 - e_solid
    if fade > .002:
        k_ = 2 * R / 232
        spec = {k: (la_, ga_, sw_, bl_) for k, _, la_, ga_, sw_, bl_ in Orb.SPECS}
        for k, P in shapes:
            la_, ga_, sw_, bl_ = spec[k]
            rgb = accent if k == 1 else mix3(light, IVORY, e_fill)
            sw = sw_ * k_ * (1 + .6 * e_fill)
            far_k = lerp(.18, 1.0, e_shape)
            near, far = depth[k]
            path = poly(P[:, 0], P[:, 1], close=True)
            ga = lerp(.5 * ga_, .5, e_shape) * fade
            lna = lerp(.92 * la_, .95, e_shape) * fade
            c.drawPath(path, paint(stroke=sw * 4, blur=lerp(bl_, 5, e_shape) * k_, plus=True, a=ga,
                                   shader=linear(near, far, [(0, rgb, 1), (1, rgb, far_k)])))
            c.drawPath(path, paint(stroke=sw, a=lna, shader=linear(near, far, [(0, rgb, 1), (1, rgb, far_k)])))


# ---------------------------------------------------------------- rain on the window

def _bead_sprite(n=96):
    """The app's backlit water drop (backdrop/draw.ts atlas, third cell), as an alpha mask."""
    y, x = np.mgrid[0:n, 0:n] + .5
    nx, ny = (x - n / 2) / (n / 2 * .875), (y - n / 2) / (n / 2 * .875)
    r = np.hypot(nx, ny)
    inside = 1 - sstep(.9, 1, r)
    crescent = sstep(.55, .95, r) * sstep(-.2, .7, ny) * .85
    hl = np.exp(-((nx + .32) ** 2 + (ny + .38) ** 2) / .02)
    rim = sstep(.8, .97, r) * .25
    a = np.clip(inside * np.minimum(1, .1 + crescent + hl + rim), 0, 1)
    return skia.Image.fromarray(np.ascontiguousarray((a * 255).astype(np.uint8)), colorType=skia.kAlpha_8_ColorType)


_BEAD = None
def stamp(c, x, y, d, rgb, a):
    global _BEAD
    if a <= .003 or d < 1: return
    if _BEAD is None: _BEAD = _bead_sprite()
    c.drawImageRect(_BEAD, skia.Rect.MakeXYWH(x - d / 2, y - d / 2, d, d), _SAMP, paint(rgb, min(1, a), plus=True))


class Rain:
    """Drops on the window, as in Theta rain: beads that come and go, and runners that wait, then slide down in
    fits and starts with a trail. Periodic in T, so the loop is seamless."""
    def __init__(self, T, seed=3, beads=760, runners=24, size=(10, 40), rsize=(34, 52)):
        rng = np.random.default_rng(seed)
        self.T = T
        self.bx = rng.random(beads) * W
        self.by = rng.random(beads) * H
        self.bd = size[0] + (size[1] - size[0]) * rng.random(beads) ** 2.2
        self.bb = rng.random(beads) * T
        self.bl = np.minimum(T * .95, 9 + rng.random(beads) * 14)
        self.ba = .55 + .45 * rng.random(beads)
        n = int(round(T * FPS)); self.n = n
        self.rx = rng.random(runners) * W
        self.rd = rsize[0] + (rsize[1] - rsize[0]) * rng.random(runners)
        self.rseed = rng.random(runners) * 100
        self.ry = np.zeros((runners, n)); self.ra = np.zeros((runners, n)); self.rtop = np.zeros((runners, n))
        for i in range(runners):
            start = int(rng.random() * n); wait = int((1.5 + rng.random() * 3) * FPS)
            ys = rng.random() * H * .55; y = ys; v = 0
            for k in range(n):
                f = (start + k) % n
                tt = k / FPS
                if k > wait:
                    moving = noise1(self.rseed[i], tt * .9) > -.15
                    vt = (190 + 300 * (.5 + .5 * noise1(self.rseed[i] + 3, tt * .4))) if moving else 8
                    v += (vt - v) * min(1, (1 / FPS) / .35)
                    y += v / FPS
                self.ry[i, f] = y; self.rtop[i, f] = ys
                life = sstep(0, 1.2 * FPS, k) * sstep(0, 1.2 * FPS, n - 1 - k)
                self.ra[i, f] = life * (0 if y > H + 60 else 1)

    def rx_at(self, i, y):
        return self.rx[i] + noise1(self.rseed[i], y * .0032) * 38

    def draw(self, c, f, light=None, alpha=1.0, rgb=RAIN['detail']):
        t = f / FPS
        age = (t - self.bb) % self.T
        env = sstep(0, 2.5, age) * sstep(0, 3, self.bl - age) * (age < self.bl)
        a = .55 * env * self.ba * alpha
        if light is not None: a = a * light(self.bx, self.by)
        for x, y, d, aa in zip(self.bx, self.by, self.bd, a):
            if aa > .004: stamp(c, x, y, d, rgb, aa)
        fi = f % self.n
        for i in range(len(self.rx)):
            ra = self.ra[i, fi] * alpha
            if ra <= .004: continue
            y = self.ry[i, fi]; x = self.rx_at(i, y)
            li = float(np.atleast_1d(light(np.array([x]), np.array([y])))[0]) if light is not None else 1
            top = max(self.rtop[i, fi], y - 480)
            if y - top > 12:
                for part in range(4):
                    fr = (part + 1) / 4; ya = top + part * (y - top) / 4; yb = y - self.rd[i] * .3 if part == 3 else ya + (y - top) / 4
                    yy = np.arange(ya, yb, 12.0)
                    if len(yy) < 2: continue
                    c.drawPath(poly(self.rx_at(i, yy), yy), paint(rgb, .12 * fr * fr * ra * min(li, 1.2), stroke=self.rd[i] * (.10 + .22 * fr), blur=2.5, plus=True))
            stamp(c, x, y, self.rd[i], rgb, .8 * ra * li)


# ---------------------------------------------------------------- the breath and the wave (fieldShader.ts)

# breathLight() and ring() from the app's field shader, unchanged but for the uniforms they read. Coordinates are
# the app's: p = position / phone width (U), with the breath's origin under the island.
FIELD_SKSL = '''
uniform float U;
uniform float t;
uniform float4 breath;   // x, y (width units), charge 0..1, flare 0..1
uniform float4 wave;     // front radius (width units), strength, progress 0..1
uniform float3 warm;
uniform float3 pale;
uniform float2 beckon;   // the in-breath rising into the island: radius (width units), strength

float hash(float2 p) { p = fract(p * float2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(float2 p) {
  float2 i = floor(p); float2 f = fract(p); float2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + float2(1.0, 0.0)), u.x), mix(hash(i + float2(0.0, 1.0)), hash(i + float2(1.0, 1.0)), u.x), u.y);
}
float fbm(float2 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + float2(17.1, 9.2); a *= 0.5; }
  return v;
}
float4 glow(float4 base, float3 c, float a) { float k = clamp(a, 0.0, 1.0); return float4(base.rgb + c * k, min(1.0, base.a + k)); }
float ring(float2 p, float d, float R, float bandW, float rimW) {
  float dw = d + (fbm(p * 3.2 + float2(R * 1.5, t * 0.1)) - 0.5) * 0.08;
  float kb = (dw - R) / bandW;
  float kr = (dw - R) / rimW;
  return 0.42 * exp(-kb * kb) + 0.55 * exp(-kr * kr);
}

half4 main(float2 fc) {
  float2 p = fc / U;
  float4 col = float4(0.0);
  float2 q = p - breath.xy;
  float d = length(q);
  float ch = breath.z;
  float fl = breath.w;
  if (ch > 0.001 || fl > 0.001) {
    float e = max(ch, 0.45 * fl);
    float beat = 1.0 + 0.6 * fl;
    float core = exp(-d * d / (0.0015 + 0.007 * e));
    float halo = exp(-d * d / (0.02 + 0.12 * e));
    float3 c = mix(mix(warm, pale, e), float3(1.0), 0.25 + 0.5 * e * e);
    float a = (1.0 * core + 0.3 * halo) * e * beat;
    // (the app adds slow rays and a streak once it's well filled; on a 21:9 header they read as a camera flare)
    a *= 0.55;
    col = glow(col, c, a);
  }
  if (beckon.y > 0.001) {
    col = glow(col, mix(mix(warm, float3(1.0), 0.3), pale, 0.4), ring(p, d, beckon.x, 0.1, 0.022) * beckon.y);
  }
  float amp = wave.y;
  if (amp > 0.001) {
    float R = wave.x;
    float dw = d + (fbm(p * 3.2 + float2(R * 1.5, t * 0.1)) - 0.5) * 0.08;
    float kb = (dw - R) / 0.16;
    float kr = (dw - R) / 0.03;
    float band = exp(-kb * kb);
    float rim = exp(-kr * kr);
    float R2 = R * 0.8 - 0.05;
    float ke = (dw - R2) / 0.04;
    float echo = R2 > 0.0 ? exp(-ke * ke) : 0.0;
    float inside = 1.0 - smoothstep(R - 0.03, R + 0.05, dw);
    float trail = inside * exp(-(R - dw) / 0.45);
    float3 c = mix(mix(warm, float3(1.0), 0.3), pale, smoothstep(0.0, 1.4, dw));
    col = glow(col, c, (0.22 * band + 0.6 * rim + 0.22 * echo + 0.1 * trail) * amp * 0.75);
    float flash = exp(-wave.z * 8.0) * exp(-d * d / 0.03);
    col = glow(col, mix(warm, float3(1.0), 0.55), 0.3 * flash * amp);
  }
  return half4(col.rgb, 0.0);
}
'''
_FIELD = None


def field(c, t, charge=0.0, flare=0.0, waveR=-1.0, waveAmp=0.0, waveU=0.0, beckonR=-1.0, beckonAmp=0.0,
          warm=RAIN['caustic'], pale=RAIN['detail'], rect=None):
    """The breath light and the wave, added over whatever is there (light never darkens the scene)."""
    global _FIELD
    if charge <= .001 and flare <= .001 and waveAmp <= .001 and beckonAmp <= .001: return
    if _FIELD is None: _FIELD = skia.RuntimeEffect.MakeForShader(FIELD_SKSL)
    # runtime-effect uniforms are packed in declaration order: U, t, breath, wave, warm, pale
    u = np.array([U, t, CX / U, ISLAND_Y / U, charge, flare, waveR, waveAmp, waveU, 0, *warm, *pale, beckonR, beckonAmp], np.float32)
    p = skia.Paint(); p.setShader(_FIELD.makeShader(skia.Data.MakeWithCopy(u.tobytes()))); p.setBlendMode(skia.BlendMode.kPlus)
    c.drawRect(rect or skia.Rect.MakeWH(W, H), p)


def wave_front(u): return 1 - (1 - u) ** 2.2                       # sim.ts waveFront
def wave_fade(u): return (1 - u) ** 1.15 * float(sstep(0, .03, u))  # sim.ts waveFade
def wave_reach():                                                     # sim.ts waveReach, in width units
    dx = max(CX, W - CX) / U; dy = max(ISLAND_Y, H - ISLAND_Y) / U
    return math.sqrt(dx * dx + dy * dy) + .16 * 2
