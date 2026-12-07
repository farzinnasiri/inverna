"""Build background.png: the app's own sound-scene renders (scenes/), one per slide, cross-faded at each seam.

usage: python background.py
"""
import os
import numpy as np
from PIL import Image

D = os.path.dirname(os.path.abspath(__file__))
W, H = 1320, 2868
ORDER = ['rain', 'starfield', 'tide', 'hearth', 'adagio', 'cove', 'delta', 'mist']   # slide 1 .. 8


def pano(order, out, blend=760):
    ims = [np.asarray(Image.open(os.path.join(D, 'scenes', f'scene-{n}.png')).convert('RGB').resize((W, H))).astype(np.float32) for n in order]
    n = len(ims); P = np.zeros((H, W * n, 3), np.float32); Wt = np.zeros((1, W * n, 1), np.float32)
    for i, im in enumerate(ims):
        # each scene covers its slide plus half the blend zone either side (mirrored edges)
        ext = np.concatenate([im[:, ::-1][:, W - blend // 2:], im, im[:, ::-1][:, :blend // 2]], 1)
        x0 = i * W - blend // 2
        w = np.ones(W + blend, np.float32)
        ramp = np.linspace(0, 1, blend)
        w[:blend] = ramp; w[-blend:] = ramp[::-1]
        if i == 0: w[:blend] = 1
        if i == n - 1: w[-blend:] = 1
        a, b = max(0, x0), min(W * n, x0 + W + blend)
        P[:, a:b] += ext[:, a - x0:b - x0] * w[a - x0:b - x0][None, :, None]
        Wt[:, a:b] += w[a - x0:b - x0][None, :, None]
    P /= np.maximum(Wt, 1e-3)
    Image.fromarray(P.clip(0, 255).astype('uint8')).save(out)


if __name__ == '__main__':
    pano(ORDER, os.path.join(D, 'background.png'))
