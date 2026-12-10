"""Inverna's product-page header: a 20-second loop at 3840x1646, 30 fps.

  uv run --with skia-python --with numpy --with pillow --with psutil --with scipy python build.py     # header.mp4 + poster
  uv run ... python build.py --stills 0,3.5,7.3,9,13,15,17.5,19.5 [out.png]                           # contact sheet

The story, as the app's own first minute (onboarding, then a breath out of the Dynamic Island):

  0.0   Rain on black glass. "Can't sleep?"                                              (the poster frame)
  2.4   It lifts away, and "Can't stop scrolling?" is written in its place, as onboarding writes its lines.
  5.4   The line leaves; a soft light gathers at the island's lower edge, with three slow beats.
  8.0   The breath out: a wave of light leaves the island, and the world fades up behind it, one layer at a
        time over about 3 s: the scene pillars, then the orb's glass, its rings and the ribbon, then its glyph.
 14.0   The ribbon draws in, and the orb's three rings tighten into the three cut-outs of the Inverna mark.
 16.0   The world dims around the mark. The mark then gathers into a soft ball of light (its cut-outs fill, it
        softens and draws in), and the light rises back into the island, which glows once as it takes it:
        the opening's light, in reverse.
 19.0   "Can't sleep?" is written again, as at the start, so the loop closes on the frame it opened with.

Everything is drawn by art.py, which ports the app's orb, ribbon, breath, wave, invitation ring and ink.
"""
import os, sys, math, subprocess
import multiprocessing as mp
import numpy as np
import skia
import art as a
from art import W, H, CX, CY, U, FPS, ease, lerp, sstep

HERE = os.path.dirname(os.path.abspath(__file__))
T = 20.0
N = int(round(T * FPS))

LINES = ('Can’t sleep?', 'Can’t stop scrolling?')
TEXT_Y = 860
EXIT_S = .48                # WelcomeArc EXIT_MS: a line lifts 8 pt and fades
A_OUT, A_IN = 2.4, 19.0     # the first line leaves at A_OUT, and is written again from A_IN for the loop
B_IN, B_OUT = 2.9, 5.3      # the second line is written from B_IN and leaves at B_OUT

TE = 8.0                    # the breath out
WS = 3.6                    # the wave's crossing
M0, M1 = 14.0, 15.4         # the morph into the mark (the ribbon draws in over its first 0.8 s)
D0, D1 = 16.0, 17.2         # the world dims around the mark
G0, G1 = 16.9, 17.9         # the mark gathers into a ball of light
R0, R1 = 17.5, 18.6         # the light rises into the island

PANO = ['adagio', 'delta', 'hearth', 'rain', 'cove', 'starfield', 'tide']   # rain behind the orb, ember left, sea-green right


_G = {}
def g(key, make):
    if key not in _G: _G[key] = make()
    return _G[key]


def inout(x):
    x = min(1.0, max(0.0, x)); return .5 - .5 * math.cos(math.pi * x)


# ---------------------------------------------------------------- timeline

def wave_state(t):
    """The breath out (sim.ts): radius in width units, strength, progress."""
    u = (t - TE) / WS
    if u < 0 or u >= 1: return -1.0, 0.0, u
    return a.wave_reach() * a.wave_front(u), a.wave_fade(u), u


def charge(t):
    """The in-breath before the wave (slow, three beats), and a brief glow as the in-breath reaches the island."""
    before = ease((t - 5.4) / 2.4) * (1 - ease((t - TE) / .35))
    arrive = .5 * ease((t - (R1 - .35)) / .4) * (1 - ease((t - R1 - .1) / .9))
    return max(before, arrive)


def flare(t):
    beats = sum(math.exp(-((t - b) / .13) ** 2) for b in (6.9, 7.3, 7.7)) * .55
    return beats + (.2 * math.exp(-(t - TE) * 5) if t >= TE else 0)


def pano_offset(t):
    img, pw = g('pano', lambda: a.pano(PANO))
    return 3.5 * pw - CX + 140 * math.sin(2 * np.pi * t / T)


# ---------------------------------------------------------------- the world behind the glass

def arrive(t, start, dur):
    """How far one layer of the world has faded up after the breath out (ease-in-out, staggered by `start`)."""
    return inout((t - TE - start) / dur)


def world_lit(t, m, orb_too=True):
    """The pillars, the ribbon playing, the orb (or the mark it becomes). After the breath out each layer fades
    up in turn rather than all at once: pillars, then the orb's glass, then its rings and the ribbon, then the glyph."""
    s = a.surface(); c = s.getCanvas()
    img, pw = g('pano', lambda: a.pano(PANO))
    ap = arrive(t, .15, 3.0)
    a.draw_pano(c, img, pano_offset(t), gain=1.35 * ap, sat=1.2, floor=.03 * ap)
    a.side_falloff(c, .35)
    level = arrive(t, 1.1, 1.8)
    gather = ease((t - M0) / .8)
    if gather < 1:
        a.draw_ribbon(c, 3 * t / T, level=level, gather=gather, alpha=arrive(t, .8, 2.2) * (1 - gather ** 2))
    a.status_band(c)
    orb = g('orb', lambda: a.Orb(T))
    if not orb_too:
        pass
    elif m <= 0:
        ao = arrive(t, .5, 2.0)
        R = a.R_ORB * lerp(.94, 1, 1 - (1 - ao) ** 3)       # it settles to size as it appears, never from nothing
        orb.draw(c, s, t, R=R, level=level, rings=level, glyph=arrive(t, 2.0, 1.2), a=ao)
    else:
        a.morph(c, s, orb, g('mark', a.Mark), m, t)
    return s


def exit_light(c, s, t):
    """The mark gives its light back to the island. It gathers into a soft ball of light (its cut-outs fill with
    ivory, it softens and draws in to about 40% of its size, never to nothing), then the light rises along an
    ease-in-out path, shrinking to the size of the island's own glow, and crossfades into that glow as it arrives.
    It only ever gets brighter and softer, so it never turns into a see-through grey mark. Returns the light's
    place and strength, for the drops it passes."""
    gt = inout((t - G0) / (G1 - G0))
    rt = inout((t - R0) / (R1 - R0))
    alpha = 1 - ease((t - (R1 - .3)) / .6)
    if alpha <= .002: return None
    R = a.R_ORB * lerp(1, .42, gt) * lerp(1, .55, rt)
    cy = lerp(CY, a.ISLAND_Y - 10, rt)
    fill = ease(gt / .45)           # the cut-outs fill with light first, while the mark is still sharp,
    sigma = R * .45 * gt ** 1.6     # then it softens into the light
    tint = a.mix3(a.IVORY, (.88, .93, 1.0), rt)
    e = R * 2.0 + 3 * sigma        # room for the mark's own glow, so the layer never shows an edge
    p = skia.Paint(); p.setAlphaf(alpha)
    if sigma > .5: p.setImageFilter(skia.ImageFilters.Blur(sigma, sigma, skia.TileMode.kDecal, None))
    c.saveLayer(skia.Rect.MakeLTRB(CX - e, cy - e, CX + e, cy + e), p)
    if fill < 1: a.morph(c, s, g('orb', lambda: a.Orb(T)), g('mark', a.Mark), 1.0, t, cy=cy, R=R)
    if fill > 0: c.drawCircle(CX, cy, R, a.paint(tuple(.88 * v for v in tint), fill))
    c.restore()
    a.glow(c, CX, cy, R * 2.4, tint, (.16 * gt) * alpha)
    return cy, R, gt * alpha


def reveal(c, img, R, edge):
    """Draw the world only within R (canvas px) of the island, with a soft edge."""
    mask = a.radial(CX, a.ISLAND_Y, R + edge, [(0, (1, 1, 1), 1), (max(0, R - edge) / (R + edge), (1, 1, 1), 1), (1, (1, 1, 1), 0)])
    c.saveLayer(None, None)
    p = skia.Paint(); p.setBlendMode(skia.BlendMode.kPlus)
    c.drawImage(img, 0, 0, a._SAMP, p)
    mp_ = skia.Paint(); mp_.setBlendMode(skia.BlendMode.kDstIn); mp_.setShader(mask)
    c.drawRect(skia.Rect.MakeWH(W, H), mp_)
    c.restore()


# ---------------------------------------------------------------- one frame

def words(c, t):
    """One line at a time, in one style, as onboarding writes them."""
    size = g('size', lambda: a.fit_size(LINES, 1300))
    if t < A_OUT + EXIT_S:
        a.inked(c, LINES[0], CX, TEXT_Y, size, leave=inout((t - A_OUT) / EXIT_S))
    elif t >= A_IN:
        a.inked(c, LINES[0], CX, TEXT_Y, size, pen=a.pen_at(LINES[0], t - A_IN))
    if B_IN <= t < B_OUT + EXIT_S:
        a.inked(c, LINES[1], CX, TEXT_Y, size, pen=a.pen_at(LINES[1], t - B_IN), leave=inout((t - B_OUT) / EXIT_S))


def frame(f):
    t = (f % N) / FPS
    s = a.surface(); c = s.getCanvas()
    m = ease((t - M0) / (M1 - M0)) if t >= M0 else 0.0
    Rw, amp, wu = wave_state(t)
    ch = charge(t)
    # the world: fading up behind the wave, whole while the orb plays, dimming around the mark at the end
    lit = 0.0
    if Rw > 0:
        lit = arrive(t, .15, 3.0)
        reveal(c, world_lit(t, m).makeImageSnapshot(), Rw * U, .14 * U)
    elif TE + WS <= t < D1:
        lit = 1 - inout((t - D0) / (D1 - D0))
        p = skia.Paint(); p.setBlendMode(skia.BlendMode.kPlus); p.setAlphaf(lit)
        c.drawImage(world_lit(t, m, orb_too=t < D0).makeImageSnapshot(), 0, 0, a._SAMP, p)
    a.status_band(c, .6)
    ball = exit_light(c, s, t) if D0 <= t < A_IN + .5 else None
    a.field(c, t, charge=ch, flare=flare(t), waveR=Rw, waveAmp=amp, waveU=max(0, wu))
    words(c, t)
    # the drops: lit by the light at the island, flashing as a ring of light passes them
    def light(x, y):
        d_isl = np.hypot(x - CX, y - a.ISLAND_Y)
        v = .85 + .35 * lit + 1.6 * ch * np.exp(-(d_isl / 380) ** 2)
        if Rw > 0: v = v + 1.4 * np.exp(-((d_isl - Rw * U) / 150) ** 2) * amp
        if ball: v = v + 1.3 * np.exp(-(np.hypot(x - CX, y - ball[0]) / (ball[1] + 260)) ** 2) * ball[2]
        return v
    rain = g('rain', lambda: a.Rain(T))
    rain.draw(c, f % N, light=light)
    return a.readout(s)


# ---------------------------------------------------------------- render (memory-bounded)

def _init_worker():
    os.nice(10)


def _call(f): return frame(f).tobytes()


def _avail_gb():
    import psutil
    return psutil.virtual_memory().available / 2 ** 30


def icc():
    from PIL import ImageCms
    return ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()


def render(out='header.mp4', procs=3, ahead=6, min_gb=3.0, abort_gb=1.5):
    """At most `ahead` frames in flight, 3 low-priority workers and a 4-thread encoder. Submission pauses
    under min_gb available and stops cleanly under abort_gb. (An unbounded first version crashed a 16 GB Mac.)"""
    import time
    from collections import deque
    from PIL import Image
    out = os.path.join(HERE, out)
    tmp = out + '.part.mp4'
    enc = subprocess.Popen(['nice', '-n', '10', 'ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}',
                            '-r', str(FPS), '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-threads', '4', '-crf', '15',
                            '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level:v', '5.1', '-g', str(FPS * 2),
                            '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709',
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
                    Image.frombytes('RGB', (W, H), b).save(os.path.join(HERE, 'header-poster.png'), icc_profile=icc())
                enc.stdin.write(b); del b
                if k % 60 == 0: print(f'{k}/{N}  {_avail_gb():.1f} GB free', flush=True)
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
        im = Image.fromarray(frame(int(round(sec * FPS)))).resize((W // 4, H // 4), Image.LANCZOS)
        ImageDraw.Draw(im).text((12, 10), f't={sec}s', fill=(80, 230, 200))
        tiles.append(im)
    cols = 2; rows = (len(tiles) + 1) // 2
    sheet = Image.new('RGB', (cols * (W // 4 + 10), rows * (H // 4 + 10)), (40, 40, 40))
    for i, im in enumerate(tiles): sheet.paste(im, ((i % cols) * (W // 4 + 10), (i // cols) * (H // 4 + 10)))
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
