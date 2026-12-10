"""Clean the status bar of a 1206x2622 iPhone capture: 9:41, full signal, full battery.

usage: prep_iphone.py <src dir> <dst dir>   (writes <dst>/p7-<name>.png)

Handles both status bar layouts: the usual one, and the one with Inverna's live activity
in the Dynamic Island, where iOS pushes the time left and the icons right.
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
# Where things sit, in 1206x2622 pixels: time box (x0, x1, y0, y1) and its centre, the signal bars, the battery box,
# and the x where the redrawn battery starts.
LAYOUT = {
    'usual': dict(time=(150, 345, 62, 135), tc=245, signal=(822, 900, 76, 124), battery=(990, 1100, 66, 130), bx=999),
    'island': dict(time=(120, 268, 62, 135), tc=193, signal=(870, 945, 76, 124), battery=(1036, 1140, 66, 130), bx=1043),
}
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
    # The island layout has the time's first digit left of x 150, where the usual layout has nothing.
    lay = LAYOUT['island' if a[78:116, 128:148].max() > 200 else 'usual']
    # time: blend the background across, then draw 9:41 centred where the time was
    x0, x1, y0, y1 = lay['time']
    L = a[y0:y1, x0 - 6:x0].mean(1); R = a[y0:y1, x1:x1 + 6].mean(1)
    t = np.linspace(0, 1, x1 - x0)[None, :, None]
    a[y0:y1, x0:x1] = L[:, None, :] * (1 - t) + R[:, None, :] * t
    # signal: light every bar
    x0, x1, y0, y1 = lay['signal']
    reg = a[y0:y1, x0:x1]
    m = reg.max(2); lit = m > np.percentile(m, 30) + 30
    reg[lit] = 255
    # battery: blank it, redraw full with 100
    x0, x1, y0, y1 = lay['battery']
    L = a[y0:y1, x0 - 6:x0].mean(1); R = a[y0:y1, x1:x1 + 6].mean(1)
    t = np.linspace(0, 1, x1 - x0)[None, :, None]
    a[y0:y1, x0:x1] = L[:, None, :] * (1 - t) + R[:, None, :] * t
    im = Image.fromarray(a.clip(0, 255).astype('uint8'))
    d = ImageDraw.Draw(im)
    bb = d.textbbox((0, 0), '9:41', font=T)
    d.text((lay['tc'] - (bb[2] - bb[0]) / 2 - bb[0], 120 - bb[3]), '9:41', font=T, fill=(255, 255, 255))
    bx = lay['bx']
    d.rounded_rectangle((bx, 76, bx + 78, 118), 14, fill=(255, 255, 255))
    d.rounded_rectangle((bx + 82, 89, bx + 88, 105), 3, fill=(255, 255, 255, 150))
    bb = d.textbbox((0, 0), '100', font=BN)
    d.text((bx + 39 - (bb[2] - bb[0]) / 2 - bb[0], 97 - (bb[3] - bb[1]) / 2 - bb[1]), '100', font=BN, fill=(0, 0, 0))
    name = os.path.basename(f)
    im.save(os.path.join(dst, 'p7-' + name), optimize=True)
    print(name)
