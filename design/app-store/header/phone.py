"""iPhone preview of the header.

  uv run --with pillow --with numpy python phone.py            # phone-header.mp4 + island-check.png

Assumes iPhone portrait shows the centred 1646x1646 square from the canvas top (see hdr.py). The status bar,
Dynamic Island, back and share buttons are drawn over it; the icon row sits below. Verify the real crop in
App Store Connect's Preview before choosing.
"""
import os, glob, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..', '..'))
ICON = os.path.join(REPO, 'assets', 'images', 'icon.png')
SF = '/System/Library/Fonts/SFNS.ttf'
SQ = (1097, 0, 1646, 1646)


def font(size, weight=None):
    f = ImageFont.truetype(SF, size)
    if weight:
        try: f.set_variation_by_axes([100, min(96, max(17, size / 3)), 400, weight])   # width, optical size, grade, weight
        except Exception: pass
    return f


def chrome(pt_w=393, kind='island', scale=3, page=True):
    """RGBA overlay for a pt_w-point-wide iPhone at @scale: header square transparent, page below."""
    Wp = pt_w * scale; Hh = Wp; Hp = Hh + (190 * scale if page else 0)
    im = Image.new('RGBA', (Wp, Hp), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    s = scale
    if kind == 'island':
        iw, ih, top = 126 * s, 37.33 * s, 11 * s
        d.rounded_rectangle(((Wp - iw) / 2, top, (Wp + iw) / 2, top + ih), radius=ih / 2, fill=(0, 0, 0, 255))
        sb_y = 21 * s
    else:   # notch (iPhone 14 / 16e)
        nw, nh = 160 * s, 33 * s
        d.rounded_rectangle(((Wp - nw) / 2, -20 * s, (Wp + nw) / 2, nh), radius=20 * s, fill=(0, 0, 0, 255))
        sb_y = 16 * s
    # status bar
    d.text((44 * s if kind == 'island' else 34 * s, sb_y), '9:41', font=font(17 * s, 600), fill=(255, 255, 255, 255), anchor='lm')
    bx = Wp - 34 * s
    d.rounded_rectangle((bx - 25 * s, sb_y - 6 * s, bx, sb_y + 6 * s), radius=4 * s, outline=(255, 255, 255, 200), width=max(1, s))
    d.rounded_rectangle((bx - 23 * s, sb_y - 4 * s, bx - 5 * s, sb_y + 4 * s), radius=2.5 * s, fill=(255, 255, 255, 255))
    for k in range(4):
        x = bx - 58 * s + k * 5 * s; hgt = (4 + 2.5 * k) * s
        d.rectangle((x, sb_y + 5 * s - hgt, x + 3 * s, sb_y + 5 * s), fill=(255, 255, 255, 255))
    # back and share buttons (glass circles)
    by = 76 * s
    for cx in (16 * s + 22 * s, Wp - 16 * s - 22 * s):
        d.ellipse((cx - 22 * s, by - 22 * s, cx + 22 * s, by + 22 * s), fill=(60, 60, 64, 150))
    cx = 38 * s
    d.line([(cx + 4 * s, by - 8 * s), (cx - 4 * s, by), (cx + 4 * s, by + 8 * s)], fill=(255, 255, 255, 255), width=int(2.4 * s), joint='curve')
    cx = Wp - 38 * s
    d.rounded_rectangle((cx - 7 * s, by - 3 * s, cx + 7 * s, by + 11 * s), radius=3 * s, outline=(255, 255, 255, 255), width=int(2 * s))
    d.rectangle((cx - 3 * s, by - 4 * s, cx + 3 * s, by - 2 * s), fill=(60, 60, 64, 255))
    d.line([(cx, by - 12 * s), (cx, by + 4 * s)], fill=(255, 255, 255, 255), width=int(2 * s))
    d.line([(cx - 5 * s, by - 7 * s), (cx, by - 12 * s), (cx + 5 * s, by - 7 * s)], fill=(255, 255, 255, 255), width=int(2 * s))
    if page:
        d.rectangle((0, Hh, Wp, Hp), fill=(0, 0, 0, 255))
        ic = Image.open(ICON).convert('RGBA').resize((96 * s, 96 * s), Image.LANCZOS)
        mask = Image.new('L', ic.size, 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, *ic.size), radius=22 * s, fill=255)
        im.paste(ic, (20 * s, Hh + 20 * s), mask)
        tx = 130 * s
        d.text((tx, Hh + 30 * s), 'Inverna: Sleep Sounds', font=font(20 * s, 600), fill=(255, 255, 255, 255))
        d.text((tx, Hh + 55 * s), '& Games', font=font(20 * s, 600), fill=(255, 255, 255, 255))
        d.text((tx, Hh + 82 * s), 'Classic Puzzles & Brown Noise', font=font(14 * s), fill=(150, 150, 156, 255))
        d.rounded_rectangle((tx, Hh + 112 * s, tx + 74 * s, Hh + 140 * s), radius=14 * s, fill=(10, 132, 255, 255))
        d.text((tx + 37 * s, Hh + 126 * s), 'Get', font=font(15 * s, 700), fill=(255, 255, 255, 255), anchor='mm')
    return im


def phone_video(src, dst):
    ov = chrome(); ovp = os.path.join(HERE, '.phone-overlay.png'); ov.save(ovp)
    Wp, Hp = ov.size
    Wp += Wp % 2; Hp += Hp % 2          # H.264 4:2:0 needs even sizes
    x, y, w, h = SQ
    subprocess.run(['nice', '-n', '10', 'ffmpeg', '-y', '-v', 'error', '-threads', '2', '-i', src, '-i', ovp, '-filter_complex',
                    f'[0:v]crop={w}:{h}:{x}:{y},scale={Wp}:{Wp}:flags=lanczos,pad={Wp}:{Hp}:0:0:black[b];[b][1:v]overlay=0:0',
                    '-c:v', 'libx264', '-preset', 'medium', '-threads', '2', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', dst], check=True)
    os.remove(ovp)


def island_check(frames, dst):
    """frames: [(label, PIL image of the 3840x1646 frame)]. One row per header: 393 pt island, 440 pt Pro Max, 390 pt notch."""
    devices = [(393, 'island', 'iPhone 393 pt'), (440, 'island', 'Pro Max 440 pt'), (390, 'notch', 'notch 390 pt')]
    tiles = []
    for label, fr in frames:
        row = []
        x, y, w, h = SQ
        sq = fr.crop((x, y, x + w, y + h))
        for pt, kind, name in devices:
            ov = chrome(pt, kind, scale=2, page=False)
            base = sq.resize(ov.size, Image.LANCZOS).convert('RGBA')
            base.alpha_composite(ov)
            # zoom on the top third: that's where the island meets the art
            top = base.crop((0, 0, base.width, base.height // 3)).resize((700, round(700 * (base.height // 3) / base.width)), Image.LANCZOS)
            ImageDraw.Draw(top).text((10, top.height - 26), f'{label} · {name}', font=font(18), fill=(80, 230, 200))
            row.append(top)
        tiles.append(row)
    tw, th = tiles[0][0].size
    sheet = Image.new('RGB', (3 * tw + 40, len(tiles) * (th + 20) + 20), (40, 40, 40))
    for r, row in enumerate(tiles):
        for c, t in enumerate(row): sheet.paste(t.convert('RGB'), (10 + c * (tw + 10), 10 + r * (th + 20)))
    sheet.save(dst)


if __name__ == '__main__':
    src = os.path.join(HERE, 'header.mp4')
    phone_video(src, os.path.join(HERE, 'phone-header.mp4')); print('wrote phone-header.mp4')
    frames = []
    for label, tt in (('poster', 0.0), ('breath', 7.3), ('wave', 8.4)):
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(tt), '-i', src, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                             capture_output=True, check=True).stdout
        frames.append((label, Image.frombytes('RGB', (3840, 1646), raw)))
    island_check(frames, os.path.join(HERE, 'island-check.png')); print('wrote island-check.png')
