"""Inverna's App Store screenshots (iPhone 6.9", 8 slides, one connected panorama). See README.md.

Title rule: two lines. Line 1 (white) sets up what it is; line 2 (gold) is the payoff. No subtitles on 2-5.

"""
import sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
D = os.path.dirname(os.path.abspath(__file__))
ICONS = json.load(open(os.path.join(D, 'icons.json')))
ICONS['clock'] = [['circle', {'cx': '12', 'cy': '12', 'r': '10'}], ['polyline', {'points': '12 6 12 12 16 14'}]]
ICONS['bell'] = [['path', {'d': 'M10.268 21a2 2 0 0 0 3.464 0'}],
                 ['path', {'d': 'M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326'}]]
ICONS['gamepad'] = [['line', {'x1': '6', 'x2': '10', 'y1': '11', 'y2': '11'}], ['line', {'x1': '8', 'x2': '8', 'y1': '9', 'y2': '13'}],
                    ['line', {'x1': '15', 'x2': '15.01', 'y1': '12', 'y2': '12'}], ['line', {'x1': '18', 'x2': '18.01', 'y1': '10', 'y2': '10'}],
                    ['path', {'d': 'M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z'}]]
ICONS['sliders'] = [['line', {'x1': x1, 'x2': x2, 'y1': y, 'y2': y}] for x1, x2, y in (('21', '14', '4'), ('10', '3', '4'), ('21', '12', '12'), ('8', '3', '12'), ('21', '16', '20'), ('12', '3', '20'))] + \
                   [['line', {'x1': x, 'x2': x, 'y1': y1, 'y2': y2}] for x, y1, y2 in (('14', '2', '6'), ('8', '10', '14'), ('16', '18', '22'))]
ICONS['alarm'] = [['circle', {'cx': '12', 'cy': '13', 'r': '8'}], ['path', {'d': 'M12 9v4l2 2'}], ['path', {'d': 'M5 3 2 6'}],
                 ['path', {'d': 'm22 6-3-3'}], ['path', {'d': 'M6.38 18.7 4 21'}], ['path', {'d': 'M17.64 18.67 20 21'}]]
ICONS['hand'] = [['path', {'d': 'M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2'}], ['path', {'d': 'M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2'}],
                 ['path', {'d': 'M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8'}],
                 ['path', {'d': 'M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15'}]]
N = 8

# Screens: real iPhone captures (captures/; prep_iphone.py cleans the status bar -> screens/p7-*).
SCREENS = {
    'sounds': 'p7-sounds-theta-rain.png',
    'kumiko': 'p7-kumiko-mid.png',
    'lanterns': 'p7-lanterns-mid.png',
    'pond': 'p7-pond-families.png',
    'hearth': 'p7-sounds-hearth-and-drift.png',
    'mix': 'p7-sounds-your-mix.png',
    'busy-mind': 'p7-pick-a-sound-busy-mind.png',          # Help me pick a sound, first step
    'for-you': 'p7-pick-a-sound-sounds-for-you.png',      # Help me pick a sound, the answer
    'composer': 'p7-composer-new-sound.png',
    'nap-full': 'p7-nap-sheet-80-min-full-nap.png',
    'sleepy-prompt': 'p7-lanterns-sleepy-prompt.png',
    'sleepy-sheet': 'p7-bedtime-sheet-very-sleepy.png',
    'nap-sheet': 'p7-nap-sheet-30-min-quick-rest.png',
}
STANDIN = {}


def s(name): return scr(SCREENS[name])


def icon(name, size, color=BRASS, sw=1.65):
    inner = ''.join('<%s %s/>' % (t, ' '.join(f'{k}="{v}"' for k, v in a.items() if k != 'key')) for t, a in ICONS[name])
    return f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">{inner}</svg>'


# The Composer's own little wave glyphs for the noise and pulse rows (MixSheet.tsx WaveGlyph / WAVE).
WAVE = {'brown': (1.5, .85, False), 'pink': (4, .7, False), 'white': (11, .55, False), 'theta': (3.5, .7, False)}


def wave_glyph(kind, color, w=60, h=30):
    cyc, amp, _ = WAVE[kind]
    d = ''.join(f'{"M" if x == 0 else "L"}{x:.1f} {h/2 + math.sin(x/w*math.pi*2*cyc)*(h/2-2)*amp:.1f}' for x in range(0, w + 1))
    return f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}"><path d="{d}" fill="none" stroke="{color}" stroke-width="3" stroke-linecap="round"/></svg>'


def head(l1, l2, y=190, size=124, **k):
    """Two lines: white sets it up, gold lands the payoff."""
    return text(f"{l1}<br>{b(l2)}", 110, y, 1110, size=size, **k)


def scrim(y0, y1, a=.55, top=True, x0=0, w=W):
    g = f'linear-gradient(180deg,rgba(0,0,0,{a}),transparent)' if top else f'linear-gradient(0deg,rgba(0,0,0,{a}),transparent)'
    return f'<div style="position:absolute;left:{x0}px;top:{y0}px;width:{w}px;height:{y1-y0}px;background:{g};z-index:4"></div>'


def chips(items, x, y, size=42, gap=20):
    c = ''.join(f'''<span style="display:inline-flex;align-items:center;gap:16px;padding:20px 32px 20px 26px;border-radius:999px;
        background:rgba(255,255,255,.08);box-shadow:inset 0 0 0 2px rgba(255,255,255,.14);white-space:nowrap">
        {icon(ic, size*1.15, BRASS, 1.8)}<span>{t}</span></span>''' for ic, t in items)
    return f'''<div style="position:absolute;left:{x}px;top:{y}px;width:{W-2*x}px;z-index:12;display:flex;flex-wrap:wrap;gap:{gap}px;
      font-size:{size}px;font-weight:600;color:{WHITE};letter-spacing:-0.005em">{c}</div>'''


def tag(t, cx, y, z=12):
    return f'''<div style="position:absolute;left:{cx-200}px;top:{y}px;width:400px;z-index:{z};display:flex;justify-content:center">
      <span style="white-space:nowrap;padding:14px 34px;border-radius:999px;font-size:40px;font-weight:650;letter-spacing:.02em;color:{BRASS};
      background:rgba(20,16,10,.8);box-shadow:inset 0 0 0 2px rgba(210,176,106,.55)">{t}</span></div>'''


def label(ic, t, col, x, y, w):
    return (f'<div style="position:absolute;left:{x}px;top:{y}px;width:{w}px;z-index:9;display:flex;align-items:center;'
            f'justify-content:center;gap:16px">{icon(ic,56,col,1.8)}<span style="font-size:48px;font-weight:600;color:{col}">{t}</span></div>')


def logo(cx, cy, d, z=6):
    m = url(os.path.normpath(os.path.join(D, '..', '..', '..', 'assets', 'images', 'splash-mark.png')))
    return f'''<div style="position:absolute;left:{cx-d/2}px;top:{cy-d/2}px;width:{d}px;height:{d}px;z-index:{z};
      filter:drop-shadow(0 0 30px rgba(255,255,255,.18)) drop-shadow(0 0 120px rgba(190,220,255,.16))"><img src="{m}" style="width:100%;height:100%;opacity:.96"></div>'''


def screen_pt(px, py, sx, sy, w):
    """Where a point on a 1320x2868 screen lands for phone(..., x=sx, y=sy, w=w, rot=0), in slide px."""
    k = w / FW
    return sx + (SX + px) * k, sy + (SY + py) * k


# ------------------------------------------------------------- the ribbon
# Crests and troughs placed slide by slide: big, uneven swings that stay clear of every title.
# Monotone cubic (flat at each crest and trough), so it never overshoots into text.
MID = 1640                                  # S2's rows fan out around this height
ORBX = 1000                                 # S2: where the rows braid into the orb (slide px)
# Every seam is a crest, so the line crosses each gap between screenshots level and lines up on both sides;
# each slide's middle is a trough. Heights vary slide to slide for the swing.
RIBPTS = [(-60, 1150), (650, 2300), (W, MID), (W + ORBX, MID),        # S1, then hidden under S2's rows until the orb
          (2 * W, 900), (2 * W + 660, 2030),                            # S3
          (3 * W, 1300), (3 * W + 660, 2600),                           # S4
          (4 * W, 800), (4 * W + 660, 2550),                            # S5
          (5 * W, 1300), (5 * W + 660, 1980),                           # S6
          (6 * W, 900), (6 * W + 660, 1750),                            # S7
          (7 * W, 1000), (7 * W + 660, 2090), (W * N + 60, 1650)]       # S8


def pchip(pts):
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]; n = len(pts)
    h = [xs[i+1]-xs[i] for i in range(n-1)]; d = [(ys[i+1]-ys[i])/h[i] for i in range(n-1)]
    m = [0.0]*n
    for i in range(1, n-1):
        if d[i-1]*d[i] > 0:
            w1 = 2*h[i]+h[i-1]; w2 = h[i]+2*h[i-1]; m[i] = (w1+w2)/(w1/d[i-1]+w2/d[i])
    def f(x):
        i = 0
        while i < n-2 and x > xs[i+1]: i += 1
        u = min(max((x-xs[i])/h[i], 0), 1)
        return (2*u**3-3*u**2+1)*ys[i]+(u**3-2*u**2+u)*h[i]*m[i]+(-2*u**3+3*u**2)*ys[i+1]+(u**3-u**2)*h[i]*m[i+1]
    return f


rib_y = pchip(RIBPTS)


STRANDS = [(0, 0, '#D2B06A', 5, .95), (-30, 1.6, '#9FC3EE', 3, .55), (34, 3.1, '#E8D3A8', 2.5, .45)]


def ribbon():
    def path(off, ph):
        return 'M' + ' L'.join(f'{x},{rib_y(x) + off*(0.8+0.2*math.cos(2*math.pi*x/3800+ph)):.1f}' for x in range(-40, W * N + 80, 10))
    ps = ''.join(f'<path d="{path(dy,ph)}" stroke="{c}" stroke-width="{w}" stroke-opacity="{o}" fill="none" stroke-linecap="round"/>'
                 for dy, ph, c, w, o in STRANDS)
    # Hidden across S2 until the orb, where the nine sound rows (lanes()) braid back into it.
    a, b_ = W + 10, W + ORBX
    mask = (f'<mask id="m"><rect x="-100" y="0" width="{W*N+200}" height="{H}" fill="white"/>'
            f'<rect x="{a}" y="0" width="{b_-a}" height="{H}" fill="black"/></mask>')
    return (f'<svg style="position:absolute;left:0;top:0;z-index:3;filter:drop-shadow(0 0 10px rgba(226,190,120,.8)) drop-shadow(0 0 40px rgba(210,176,106,.45))" '
            f'width="{W*N}" height="{H}" viewBox="0 0 {W*N} {H}"><defs>{mask}</defs><g mask="url(#m)">{ps}</g></svg>')


def smooth(t): t = min(1, max(0, t)); return t * t * (3 - 2 * t)


B = []

# ---------------------------------------------------------------- S1 intro
B.append(slide(0,
    scrim(0, 1000, .5) +
    head('Tired, but your head', 'won’t switch off?', y=170, size=122) +
    text('Sleep sounds and games designed to help your mind slow down for sleep.', 110, 465, 1100, size=56, weight=600,
         color='rgba(245,245,247,.9)', lh=1.2, ls='-0.01em') +
    # the Premium sheet's own pills (copy.ts paywall.pills)
    chips([('ban', 'No ads'), ('calendar-x', 'Pay once'), ('wifi-off', 'Plays offline'), ('shield-check', 'No data collected')], 110, 650) +
    phone(s('lanterns'), 10, 1180, 690, rot=-8, z=2) +    # under the ribbon: it weaves over this one
    phone(s('sounds'), 440, 1000, 790, rot=5, z=6)))

# ------------------------------------------------- S2 sounds: the ribbon unbraids
TAU = 2 * math.pi
def shape(k, u, t, hz=5):
    """The Composer's row shapes (src/ui/rn/sound/StudioScopeCanvas.tsx `shape`)."""
    if k == 0: return .6 * math.sin(TAU * (u * 13 - t * 1.6)) + .4 * math.sin(TAU * (u * 21 + t * 1.1) + 1.3)
    if k == 1:
        sw = .35 + .65 * (.5 + .5 * math.sin(TAU * (u * .9 - t * .09))) ** 2
        return sw * math.sin(TAU * (u * 3.2 - t * .5))
    if k == 2:
        base = .75 * math.sin(TAU * (u * 6 - t * .9)) * (.8 + .2 * math.sin(TAU * (t * .7 + u * 2)))
        cr = max(0, math.sin(TAU * (u * 2.3 + t * .37)) * math.sin(TAU * (u * 5.1 - t * .53))) ** 6
        return base + .9 * cr * math.sin(TAU * u * 22)
    if k == 3: return math.sin(TAU * (u * 1.6 - t * .12) + .8 * math.sin(TAU * t * .05))
    if k == 4: return math.sin(TAU * (u * 2 - t * .18))
    if k == 5: return .7 * math.sin(TAU * (u * 6 - t * .35)) + .3 * math.sin(TAU * (u * 2 + t * .2))
    if k == 6: return .55 * math.sin(TAU * (u * 17 - t * 1.2)) + .45 * math.sin(TAU * (u * 24 + t * .9))
    if k == 7: return .3 * sum(math.sin(TAU * (u * f - t * v)) for f, v in [(3, .2), (3.6, .23), (4.5, .17), (5.4, .26)])
    return math.sin(TAU * (u * max(1, hz * 1.1) - t * .45))

# Name, fader colour (MixSheet LAYER_COLORS; chords and pulse use the accent), the Composer's icon for it.
ROWS = [('Rain', '#8DB0D8', 'cloud-rain'), ('Waves', '#69B3AC', 'waves'), ('Fire', '#E0925C', 'flame'), ('Wind', '#AFC0D2', 'wind'),
        ('Brown noise', '#B5835A', 'brown'), ('Pink noise', '#D99BAA', 'pink'), ('White noise', '#E9E4D8', 'white'),
        ('Soft chords', BRASS, 'music-2'), ('Slow pulse', BRASS, 'theta')]
PITCH = 172
FAN = 300          # px over which the rows peel off the ribbon (and braid back)


def lanes():
    out, labels = [], ''
    t = 3.7
    for k, (name, col, ic) in enumerate(ROWS):
        ly = MID + (k - 4) * PITCH
        pts = []
        for lx in range(0, ORBX + 1, 4):
            x = W + lx
            m = smooth(lx / FAN) * smooth((ORBX - lx) / 280)          # 0 on the ribbon at the seam and at the orb, 1 in its own lane
            cy = rib_y(x) + (ly - rib_y(x)) * m
            amp = 30 * smooth((lx - FAN * .7) / 160) * (0.25 + .75 * m)
            pts.append((x, cy + shape(k, lx / ORBX * 1.0, t) * amp))
        d = 'M' + ' L'.join(f'{a},{c:.1f}' for a, c in pts)
        out.append(f'<path d="{d}" stroke="{col}" stroke-width="5" stroke-opacity=".92" fill="none" stroke-linecap="round" stroke-linejoin="round"/>')
        glyph = wave_glyph(ic, col, 56, 30) if ic in WAVE else icon(ic, 48, col, 1.9)
        labels += (f'<div style="position:absolute;left:{FAN+30}px;top:{ly-96}px;z-index:11;display:flex;align-items:center;gap:16px">'
                   f'<div style="width:56px;display:flex;justify-content:center">{glyph}</div>'
                   f'<span style="font-size:46px;font-weight:650;color:{col};line-height:1">{name}</span></div>')
    svg = (f'<svg style="position:absolute;left:{-W}px;top:0;z-index:10;filter:drop-shadow(0 0 8px rgba(0,0,0,.6)) drop-shadow(0 0 18px rgba(210,176,106,.18))" '
           f'width="{W*3}" height="{H}" viewBox="0 0 {W*3} {H}">{"".join(out)}</svg>')
    return svg + labels


def orb(img, cx, cy, r, x, y, d, z=12):
    """The Sounds page's orb, cut from a capture with a soft round edge (centre cx,cy and radius r in capture px)."""
    k = d / (2 * r)
    return f'''<div style="position:absolute;left:{x-d/2}px;top:{y-d/2}px;width:{d}px;height:{d}px;z-index:{z};
      -webkit-mask-image:radial-gradient(closest-side,#000 80%,transparent 100%);filter:drop-shadow(0 0 60px rgba(150,190,240,.35))">
      <img src="{s(img)}" style="position:absolute;left:{-(cx-r)*k}px;top:{-(cy-r)*k}px;width:{1206*k}px;height:{2622*k}px"></div>'''


B.append(slide(1, scrim(0, 900, .55) + head('Sounds that carry you', 'off to sleep.', size=110) + lanes() +
    orb('sounds', 600, 620, 420, ORBX, MID, 600)))

# ------------------------------------------------------------- S3 games
B.append(slide(2,
    phone(s('pond'), -150, 560, 620, rot=-9, z=2) +
    phone(s('lanterns'), 850, 560, 620, rot=9, z=5) + tag('Premium', 1150, 1930) +
    phone(s('kumiko'), 300, 330, 720, rot=0, z=8) +
    scrim(2050, 2868, .75, top=False) + head('Play yourself', 'to sleep.', y=2280, z=12)))

# ------------------------------------------------------------- S4 made for you: it asks, then picks (adaptive light in the line)
B.append(slide(3,
    scrim(0, 900, .5) +
    text('Made for you', 110, 120, 1100, size=44, weight=650, color=BRASS, ls='.14em', extra='text-transform:uppercase') +
    head('What do you need tonight?', 'Inverna asks how you feel.', y=200, size=92) +
    text('Tell it how busy your mind is, or how long you want to nap. It picks your sound and timer, '
         'and dims the screen as bedtime gets close.', 110, 470, 1080, size=52, weight=500,
         color='rgba(245,245,247,.8)', lh=1.22, ls='-0.005em') +
    label('compass', 'Help me pick a sound', '#F2CF9A', 40, 900, 640) + label('moon', 'Take a nap', '#E9A866', 620, 1010, 640) +
    phone(s('busy-mind'), 40, 1000, 640, rot=-4, z=2) +
    phone(s('nap-full'), 620, 1110, 640, rot=4, z=6) + tag('Alarm with Premium', 940, 2440, z=13)))

# ------------------------------------------------------- S5 the sounds (new)
B.append(slide(4,
    scrim(0, 800, .5) +
    head('Can’t sleep in silence?', 'Pick a sound for tonight.', size=100) +
    phone(s('for-you'), -120, 1080, 600, rot=-8, z=4) +
    phone(s('mix'), 840, 1080, 600, rot=8, z=4) +
    phone(s('hearth'), 320, 900, 680, rot=0, z=6) + tag('With Premium', 660, 2340)))

# ------------------------------------------------------- S6 a sound of your own
CP = (430, 200, 760)                       # composer phone x, y, width (upright)
# The Composer's slider rows on the 1320x2868 screen (Rain .. White, then the Soft chords heading), from composer-new-sound.
K7 = 1320 / 1206
CROWS = [y * K7 for y in (1353, 1485, 1617, 1749, 1988, 2120, 2252, 2384)]
CCOL = ['#8DB0D8', '#69B3AC', '#E0925C', '#AFC0D2', '#B5835A', '#D99BAA', '#E9E4D8', BRASS]


def feed():
    """Strands leave the ribbon at the slide's left edge and run into the Composer's rows."""
    x0 = 5 * W
    out = ''
    for i, (ry, col) in enumerate(zip(CROWS, CCOL)):
        ex, ey = screen_pt(36, ry, *CP)
        sx = -40 + i * 12
        sy = rib_y(x0 + sx)
        out += (f'<path d="M{sx},{sy:.1f} C{sx+300},{sy:.1f} {ex-300:.0f},{ey:.1f} {ex:.0f},{ey:.1f}" stroke="{col}" '
                f'stroke-width="4" stroke-opacity=".85" fill="none" stroke-linecap="round"/>')
    return (f'<svg style="position:absolute;left:0;top:0;z-index:4;filter:drop-shadow(0 0 10px rgba(210,176,106,.35))" '
            f'width="{W}" height="{H}" viewBox="0 0 {W} {H}">{out}</svg>')


B.append(slide(5, feed() + phone(s('composer'), *CP, rot=0, z=6) +
    scrim(2000, 2868, .7, top=False) + head('Make a sleep sound', 'just for you.', y=2230, z=12)))

# ------------------------------------------------------- S7 it keeps track of the night for you
PL = (-10, 660, 560, -4)                   # the game asking (Lanterns with its prompt): x, y, width, rotation
PC = (390, 780, 560, 0)                    # the bedtime sheet: "How sleepy are you?"
PR = (820, 900, 560, 4)                    # the nap sheet: "How long do you want to rest?"
PROMPT = (232, 228, 685, 142)              # the prompt pill on the 1320x2868 screen (lanterns-sleepy-prompt)


def ring_on(rect, x, y, w, rot):
    """A gold ring round a rect on a phone's screen, turned with the phone (phone() rotates about its centre)."""
    k = w / FW
    px, py, pw, ph = rect
    return (f'<div style="position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{FH*k}px;transform:rotate({rot}deg);z-index:9">'
            f'<div style="position:absolute;left:{(SX+px)*k-14}px;top:{(SY+py)*k-14}px;width:{pw*k+28}px;height:{ph*k+28}px;border-radius:999px;'
            f'box-shadow:0 0 0 3px rgba(210,176,106,.9),0 0 60px 10px rgba(210,176,106,.45)"></div></div>')


# What it does on its own through the night (notifications.ts reminder, sleepiness.ts, the bedtime sheet, the sound timer)
rows6 = [('bell', 'Reminds you when it’s time to get ready for bed.'), ('moon', 'If you start to slow down, it asks if you’re sleepy.'),
         ('sliders', 'Tell it how sleepy you are, and it picks your sound and timer.'), ('alarm', 'For naps, pick how long.<br>With Premium, it wakes you up.')]
r6 = ('<div style="position:absolute;left:110px;top:2140px;width:1100px;z-index:12;display:flex;flex-direction:column;gap:34px">' + ''.join(
    f'''<div style="display:flex;align-items:flex-start;gap:28px"><div style="flex:none;margin-top:2px">{icon(ic,56,BRASS,1.8)}</div>
      <span style="font-size:46px;font-weight:600;line-height:1.22;color:{WHITE};letter-spacing:-0.01em;text-wrap:balance">{t}</span></div>''' for ic, t in rows6) + '</div>')
B.append(slide(6,
    head('How is it 1 AM already?', 'Inverna keeps track for you.', size=92) +
    phone(s('sleepy-prompt'), *PL[:3], rot=PL[3], z=5) + ring_on(PROMPT, *PL) + tag('Premium', PL[0] + PL[2] / 2, 1780, z=13) +
    phone(s('sleepy-sheet'), *PC[:3], rot=PC[3], z=6) +
    phone(s('nap-sheet'), *PR[:3], rot=PR[3], z=7) +
    scrim(2060, 2868, .9, top=False) + r6))

# ------------------------------------------------------------- S8 free / premium
def lines(items): return ''.join(f'<div style="display:flex;gap:22px;align-items:flex-start"><span style="color:{BRASS}">✓</span><span>{t}</span></div>' for t in items)
eyebrow = lambda t: f'<div style="font-size:40px;letter-spacing:.14em;text-transform:uppercase;color:{BRASS};margin-bottom:28px">{t}</div>'
card7 = f'''<div style="position:absolute;left:110px;top:900px;width:1100px;z-index:12;box-sizing:border-box;padding:56px 60px;border-radius:56px;
    background:rgba(22,24,34,.92);box-shadow:inset 0 0 0 2px rgba(255,255,255,.13),0 40px 90px rgba(0,0,0,.5);font-size:50px;font-weight:600;color:{WHITE};line-height:1.25">
    {eyebrow('Free')}<div style="display:flex;flex-direction:column;gap:20px">{lines(['3 games', '4 sleep sounds'])}</div>
    <div style="height:2px;background:rgba(255,255,255,.12);margin:46px 0 40px"></div>
    {eyebrow('Premium')}<div style="display:flex;flex-direction:column;gap:20px">{lines(['14 games crafted for bedtime', '12 sounds designed for sleep',
        'Save as many sounds as you like', 'Customize brightness and warmth', 'An alarm to end your nap'])}</div></div>'''
B.append(slide(7,
    head('Start free.', 'Pay once,<br>keep it for life.') + card7 +
    logo(660, 2330, 230) +
    text('Made with ❤️<br>by someone who couldn’t sleep either.', 0, 2480, W, size=50, lh=1.35, weight=600, color='rgba(245,245,247,.86)', align='center', ls='-0.005em', z=12)))


bg = f"background:url('{url(os.path.join(D,'background.png'))}') 0 0/{W*N}px {H}px no-repeat"
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(D, 'out')
render('inverna', ribbon() + ''.join(B), n=N, bg=bg, outdir=out)
for k, v in STANDIN.items(): print(f'STAND-IN {k}: {SCREENS[k]} ({v})')
