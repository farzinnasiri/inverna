"""Tiny slide composer: build HTML for a 3-slide (or N-slide) panorama, render with
headless Chrome at 1320x2868 per slide, then split, strip alpha, and make previews."""
import os, subprocess, base64
from PIL import Image, ImageCms, ImageDraw, ImageFont

SRGB_ICC = ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes()  # App Store slides: RGB, no alpha, tagged sRGB

S = os.path.dirname(os.path.abspath(__file__))
SCR = os.path.join(S, 'screens')
FRAME = os.path.join(S, 'frame-deepblue.png')
CHROME = os.environ.get('CHROME') or os.path.expanduser('~/Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell')
W, H = 1320, 2868
# frame geometry (1470x3000 png, screen hole at 75,66 size 1320x2868)
FW, FH, SX, SY, SWD, SHT = 1470, 3000, 75, 66, 1320, 2868
WHITE = '#F5F5F7'
BRASS = '#D2B06A'


def url(p):
    return 'file://' + p


def scr(name):
    return url(os.path.join(SCR, name))


def phone(screen, x, y, w, rot=0, z=5, shadow=True, frame=FRAME):
    k = w / FW
    h = FH * k
    sh = 'filter:drop-shadow(0 60px 90px rgba(0,0,0,.65)) drop-shadow(0 0 2px rgba(0,0,0,.6));' if shadow else ''
    return f'''<div style="position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{h}px;transform:rotate({rot}deg);z-index:{z};{sh}">
  <div style="position:absolute;left:{SX*k}px;top:{SY*k}px;width:{SWD*k}px;height:{SHT*k}px;border-radius:{200*k}px;overflow:hidden;background:#000">
    <img src="{screen}" style="width:100%;height:100%;object-fit:cover;object-position:top"></div>
  <img src="{url(frame)}" style="position:absolute;left:0;top:0;width:100%;height:100%">
</div>'''


def lens(screen, cx, cy, r, x, y, d, z=8, ring='rgba(255,255,255,.22)', src_w=1170, src_h=2532):
    """Circle crop of `screen` centred (cx,cy) radius r (source px), shown at (x,y) diameter d."""
    k = d / (2 * r)
    return f'''<div style="position:absolute;left:{x}px;top:{y}px;width:{d}px;height:{d}px;border-radius:50%;overflow:hidden;z-index:{z};
  box-shadow:0 40px 80px rgba(0,0,0,.6),0 0 0 3px {ring};background:#000">
  <img src="{screen}" style="position:absolute;left:{-(cx-r)*k}px;top:{-(cy-r)*k}px;width:{src_w*k}px;height:{src_h*k}px"></div>'''


def card(screen, sx, sy, sw, sh, x, y, w, z=8, radius=56, src_w=1170, src_h=2532, border='rgba(255,255,255,.14)'):
    """Rectangular crop (sx,sy,sw,sh in source px) shown at (x,y) width w."""
    k = w / sw
    return f'''<div style="position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{sh*k}px;border-radius:{radius}px;overflow:hidden;z-index:{z};
  box-shadow:0 40px 90px rgba(0,0,0,.65),0 0 0 2px {border};background:#000">
  <img src="{screen}" style="position:absolute;left:{-sx*k}px;top:{-sy*k}px;width:{src_w*k}px;height:{src_h*k}px"></div>'''


def text(html, x, y, w, size=132, weight=700, align='left', color=WHITE, lh=1.04, z=10, ls='-0.025em', extra=''):
    return f'''<div style="position:absolute;left:{x}px;top:{y}px;width:{w}px;font-size:{size}px;font-weight:{weight};line-height:{lh};
  letter-spacing:{ls};text-align:{align};color:{color};z-index:{z};text-wrap:balance;{extra}">{html}</div>'''


def b(s):
    return f'<span style="color:{BRASS}">{s}</span>'


def page(body, n, bg):
    return f'''<!doctype html><html><head><meta charset="utf-8"><style>
html,body{{margin:0;padding:0;background:#000}}
body{{width:{W*n}px;height:{H}px;position:relative;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Display',sans-serif;-webkit-font-smoothing:antialiased}}
</style></head><body><div style="position:absolute;inset:0;{bg}"></div>{body}</body></html>'''


def render(name, body, n=3, bg='background:#000', outdir=None):
    outdir = outdir or os.path.join(S, 'out')
    os.makedirs(outdir, exist_ok=True)
    hp = os.path.join(outdir, name + '.html')
    pp = os.path.join(outdir, name + '.png')
    open(hp, 'w').write(page(body, n, bg))
    subprocess.run([CHROME, '--headless', '--hide-scrollbars', '--force-device-scale-factor=1', '--force-color-profile=srgb',
                    f'--window-size={W*n},{H}', '--allow-file-access-from-files', '--virtual-time-budget=4000',
                    f'--screenshot={pp}', url(hp)], capture_output=True)
    im = Image.open(pp).convert('RGB')
    slides = []
    for i in range(n):
        s = im.crop((i * W, 0, (i + 1) * W, H))
        sp = os.path.join(outdir, f'{name}-{i+1}.png')
        s.save(sp, icc_profile=SRGB_ICC)
        slides.append(s)
    preview(name, slides, outdir)
    return slides


def preview(name, slides, outdir):
    # big side-by-side
    g = 40
    h = 1400
    ws = int(W * h / H)
    c = Image.new('RGB', (len(slides) * (ws + g) + g, h + 2 * g), (30, 30, 32))
    for i, s in enumerate(slides):
        c.paste(rounded(s.resize((ws, h), Image.LANCZOS), 40), (g + i * (ws + g), g))
    c.save(os.path.join(outdir, name + '_prev.png'))
    # App Store dark search row (3 slides at ~ phone size)
    sw, sh = 236, 512
    row = Image.new('RGB', (3 * sw + 4 * 14, sh + 150), (28, 28, 30))
    d = ImageDraw.Draw(row)
    f = ImageFont.truetype('/System/Library/Fonts/SFNS.ttf', 26)
    f2 = ImageFont.truetype('/System/Library/Fonts/SFNS.ttf', 21)
    icon = os.path.normpath(os.path.join(S, '..', '..', '..', 'assets', 'images', 'icon.png'))
    try:
        ic = Image.open(icon).convert('RGB').resize((96, 96))
        row.paste(rounded(ic, 22), (14, 20))
    except Exception:
        pass
    d.text((126, 30), 'Inverna: Sleep Sounds & Games', fill=(240, 240, 240), font=f)
    d.text((126, 66), 'Health & Fitness', fill=(150, 150, 155), font=f2)
    for i, s in enumerate(slides[:3]):
        row.paste(rounded(s.resize((sw, sh), Image.LANCZOS), 18), (14 + i * (sw + 14), 134))
    row.save(os.path.join(outdir, name + '_search.png'))


def rounded(im, r):
    m = Image.new('L', im.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, im.width - 1, im.height - 1), r, fill=255)
    bg = Image.new('RGB', im.size, (30, 30, 32))
    bg.paste(im, (0, 0), m)
    return bg


def slide(i, html, bg=''):
    return f'<div style="position:absolute;left:{i*W}px;top:0;width:{W}px;height:{H}px;overflow:hidden;{bg}">{html}</div>'


def world(base, top, glow, gx, gy, r=1100):
    return f'background:radial-gradient({r}px {r}px at {gx}px {gy}px, rgba{glow}, transparent 70%),linear-gradient(180deg,{top},{base})'


def pills(items, size=56):
    return '<div style="display:flex;flex-wrap:wrap;gap:26px">' + ''.join(
        f'<span style="padding:26px 44px;border-radius:999px;background:rgba(255,255,255,.09);box-shadow:inset 0 0 0 2px rgba(255,255,255,.16)">{t}</span>'
        for t in items) + '</div>'
