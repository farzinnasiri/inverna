"""Clean the status bar of a 1206x2622 iPhone capture: 9:41, full signal, full battery.

usage: prep_iphone.py <src dir> <dst dir>   (writes <dst>/p7-<name>.png)
"""
import sys, glob, os, io
import numpy as np
from PIL import Image, ImageCms, ImageDraw, ImageFont

src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)


def font(size, weight):
    f = ImageFont.truetype('/System/Library/Fonts/SFNS.ttf', size)
    try: f.set_variation_by_name(weight)
    except Exception: pass
    return f


SRGB = ImageCms.createProfile('sRGB')
T = font(64, 'Semibold')
BN = font(33, 'Semibold')
for f in sorted(glob.glob(os.path.join(src, '*.png'))):
    im = Image.open(f)
    icc = im.info.get('icc_profile')
    im = im.convert('RGB')
    if icc:  # iOS tags wide-colour shots Display P3; the slides are sRGB, so convert rather than drop the tag
        im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)), SRGB)
    assert im.size == (1206, 2622), (f, im.size)
    a = np.asarray(im).astype(float)
    # time: blend the background across, then draw 9:41 centred where the time was
    x0, x1, y0, y1 = 150, 345, 62, 135
    L = a[y0:y1, x0 - 6:x0].mean(1); R = a[y0:y1, x1:x1 + 6].mean(1)
    t = np.linspace(0, 1, x1 - x0)[None, :, None]
    a[y0:y1, x0:x1] = L[:, None, :] * (1 - t) + R[:, None, :] * t
    # signal: light every bar
    reg = a[76:124, 822:900]
    m = reg.max(2); lit = m > np.percentile(m, 30) + 30
    reg[lit] = 255
    # battery: blank it, redraw full with 100
    x0, x1, y0, y1 = 990, 1100, 66, 130
    L = a[y0:y1, x0 - 6:x0].mean(1); R = a[y0:y1, x1:x1 + 6].mean(1)
    t = np.linspace(0, 1, x1 - x0)[None, :, None]
    a[y0:y1, x0:x1] = L[:, None, :] * (1 - t) + R[:, None, :] * t
    im = Image.fromarray(a.clip(0, 255).astype('uint8'))
    d = ImageDraw.Draw(im)
    bb = d.textbbox((0, 0), '9:41', font=T)
    d.text((245 - (bb[2] - bb[0]) / 2 - bb[0], 120 - bb[3]), '9:41', font=T, fill=(255, 255, 255))
    d.rounded_rectangle((999, 76, 1077, 118), 14, fill=(255, 255, 255))
    d.rounded_rectangle((1081, 89, 1087, 105), 3, fill=(255, 255, 255, 150))
    bb = d.textbbox((0, 0), '100', font=BN)
    d.text((1038 - (bb[2] - bb[0]) / 2 - bb[0], 97 - (bb[3] - bb[1]) / 2 - bb[1]), '100', font=BN, fill=(0, 0, 0))
    name = os.path.basename(f)
    im.save(os.path.join(dst, 'p7-' + name))
    print(name)
