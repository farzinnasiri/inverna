"""The header's soundtrack: Inverna's own sound engine, rendered offline and laid on the video's 20 s story.

  uv run --with numpy --with scipy python sound.py          # header-sound.wav, then muxed into ../header.mp4

The video starts muted; a viewer can turn the sound on. What they hear is the app itself, not a stock track:

  0.0   Theta rain heard through the glass (the engine's own muffle, as onboarding opens), no pad.
  2.9   "Can't stop scrolling?" is written: one note of onboarding's opening tune (the `drop` cue, step 1).
  5.4   The in-breath: a low D swells under a breath of air, with three soft swells on the visual beats.
  8.0   The breath out: the app's `exhale` cue (its rolled chord), the rain opens up as the world fades in,
        and Theta rain's pad comes in. A faint air follows the wave out.
 14.9   The mark is drawn: the app's `resolve` cue, as onboarding plays it when the mark appears.
 16.0   The pad leaves with the world; the rain goes back behind the glass.
 17.0   The light rises: the resolve chord played backwards swells into the island and stops as it arrives.
 19.0   "Can't sleep?" is written again: the opening tune's first note (`drop`, step 0).

How it's built, so the loop is exact:
- The rain and pad bed is one continuous engine render of three cycles; the middle cycle is kept, with its
  first 0.25 s crossfaded from the samples just after it, so the end flows into the start.
- Every cue is its own one-shot engine render, placed on the loop circularly: a tail that runs past 20 s
  comes back at the start, exactly as it does when the video loops.
- The breath and air are synthesized here (numpy), through one small synthetic room.
- Loudness is measured to BS.1770 and set to -18 LUFS integrated, true peak under -1.5 dBTP.
- Binaural beats are left out: they need headphones, and on a phone speaker the carrier is just a hum.
"""
import json, os, shutil, subprocess, sys
import numpy as np
from scipy import signal
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))
HEADER = os.path.dirname(HERE)
REPO = os.path.normpath(os.path.join(HERE, '..', '..', '..', '..'))
NODE = os.path.join(HERE, '.node')                 # node-web-audio-api + esbuild (gitignored)
SR = 48000
T = 20.0
N = int(T * SR)
TARGET_LUFS, CEILING_DBTP = -18.0, -1.5

TE, WS = 8.0, 3.6                                  # build.py: the breath out, the wave's crossing


# ---------------------------------------------------------------- the engine, offline

def engine_bundle():
    js = os.path.join(NODE, 'harness.js')
    if not os.path.exists(os.path.join(NODE, 'node_modules', 'node-web-audio-api')):
        os.makedirs(NODE, exist_ok=True)
        open(os.path.join(NODE, 'package.json'), 'w').write('{"name": "header-sound", "private": true}\n')
        subprocess.run(['npm', 'i', '--silent', 'node-web-audio-api@2.3.0', 'esbuild@0.28.2'], cwd=NODE, check=True)
    subprocess.run([os.path.join(NODE, 'node_modules', '.bin', 'esbuild'), os.path.join(HERE, 'harness.ts'), '--bundle',
                    '--platform=node', '--format=cjs', f'--alias:@={os.path.join(REPO, "src")}',
                    '--external:node-web-audio-api', f'--outfile={js}', '--log-level=warning'], check=True)
    return js


def engine(js, seconds, actions, name):
    plan = os.path.join(NODE, f'{name}.json'); out = os.path.join(NODE, f'{name}.f32')
    json.dump({'seconds': seconds, 'sampleRate': SR, 'actions': actions}, open(plan, 'w'))
    env = dict(os.environ, NODE_PATH=os.path.join(NODE, 'node_modules'))
    subprocess.run(['node', js, plan, out], check=True, env=env)
    x = np.fromfile(out, np.float32).reshape(-1, 2).astype(np.float64)
    os.remove(out); os.remove(plan)
    return x


KEY = [{'t': 0, 'op': 'setHarmonicKey', 'args': ['d-dorian']}, {'t': 0, 'op': 'setMaster', 'args': [0.85, 0]}]
BEHIND_GLASS = {'padGain': 0, 'band': None}
MUFFLE, LEVEL = .4, 1.0                           # the rain behind the glass: darker, a little lower, still clearly there
OPEN = {'band': None}


def bed(js):
    """Three cycles of the rain and pad, continuous; the middle one is the loop."""
    acts = KEY + [{'t': 0, 'op': 'setMix', 'args': ['theta-rain', BEHIND_GLASS, 0]},
                  {'t': 0, 'op': 'setMuffle', 'args': [MUFFLE, 0]},
                  {'t': 0, 'op': 'setAmbientLevel', 'args': [LEVEL, 0]}]
    for c in range(3):
        o = c * T
        acts += [{'t': o + TE, 'op': 'setMix', 'args': ['theta-rain', OPEN, 3.0]},
                 {'t': o + TE, 'op': 'setMuffle', 'args': [0, 2.8]},
                 {'t': o + TE, 'op': 'setAmbientLevel', 'args': [1, 2.8]},
                 {'t': o + 16.0, 'op': 'setMix', 'args': ['theta-rain', BEHIND_GLASS, 1.6]},
                 {'t': o + 16.4, 'op': 'setMuffle', 'args': [MUFFLE, 2.4]},
                 {'t': o + 16.4, 'op': 'setAmbientLevel', 'args': [LEVEL, 2.4]}]
    x = engine(js, 3 * T + 1, acts, 'bed')
    a, b = int(T * SR), int(2 * T * SR)
    loop = x[a:b].copy()
    n = int(.25 * SR); w = np.sin(np.linspace(0, np.pi / 2, n))[:, None] ** 2
    loop[:n] = x[a:a + n] * w + x[b:b + n] * (1 - w)   # the end runs on into the start
    return loop


def cue(js, name, vol, step=0, seconds=6.0):
    acts = KEY + [{'t': .05, 'op': 'cue', 'args': ['drop', 0]} for _ in range(step)]   # advances the opening tune
    acts += [{'t': .1, 'op': 'cue', 'args': [name, vol]}]
    x = engine(js, seconds, acts, f'cue-{name}-{step}')
    return x[int(.1 * SR):]                          # starts on the cue


# ---------------------------------------------------------------- the breath and the air (synthesized here)

def smoother(x): x = np.clip(x, 0, 1); return x * x * x * (x * (6 * x - 15) + 10)


def noise(seed, n, band):
    r = np.random.default_rng(seed).standard_normal((n, 2))
    sos = signal.butter(2, band, 'bandpass', fs=SR, output='sos')
    return signal.sosfiltfilt(sos, r, axis=0)


def room(x, seconds=2.6, wet=.3, seed=11):
    """A small synthetic room: decaying, darkening stereo noise as the impulse response; applied circularly."""
    n = int(seconds * SR); tt = np.arange(n) / SR
    ir = np.random.default_rng(seed).standard_normal((n, 2)) * np.exp(-tt / (seconds / 6.9))[:, None]
    ir = signal.sosfilt(signal.butter(1, 4200, 'low', fs=SR, output='sos'), ir, axis=0)
    ir[:int(.012 * SR)] = 0                          # pre-delay
    ir /= np.sqrt((ir ** 2).sum(0))
    L = len(x) + n
    y = np.stack([np.fft.irfft(np.fft.rfft(x[:, k], L) * np.fft.rfft(ir[:, k], L), L) for k in range(2)], 1)
    out = y[:len(x)].copy(); out[:n] += y[len(x):]     # the tail wraps round, as the loop does
    return x * (1 - wet) + out * wet


def breath():
    """5.4-8.0: a low D (with its fifth and octave) swells under a breath of air, on the visual charge curve,
    with soft swells on the three beats; it lets go as the exhale cue takes over."""
    t = np.arange(N) / SR
    c = smoother((t - 5.4) / 2.4)
    rel = np.where(t < TE, 1.0, np.exp(-(t - TE) / .45))
    beats = sum(np.exp(-((t - b) / .13) ** 2) for b in (6.9, 7.3, 7.7))
    amp = (c ** 1.6 * .9 + .35 * beats * c) * rel
    d2 = 73.42
    tone = np.zeros((N, 2))
    for f, g in ((d2, 1.0), (d2 * 1.5, .32), (d2 * 2, .22)):
        for k, det in enumerate((-.12, .12)):           # a slow shimmer between the ears
            tone[:, k] += g * np.sin(2 * np.pi * (f + det) * t)
    air = noise(5, N, (320, 1500)) * (c ** 2.2 * rel)[:, None] + noise(6, N, (1500, 4200)) * (c ** 3.5 * rel * .5)[:, None]
    x = tone * amp[:, None] * .12 + air * .22
    return room(x, wet=.32)


def wave_air():
    """8.0-11.6: a faint air follows the wave out, darkening as it travels."""
    t = np.arange(N) / SR
    u = np.clip((t - TE) / WS, 0, 1)
    env = np.where((t >= TE) & (t < TE + WS), (1 - u) ** 1.15 * smoother(u / .03), 0)
    x = noise(7, N, (2200, 7000)) * (env * (1 - u))[:, None] + noise(8, N, (700, 2200)) * (env * u * .8)[:, None]
    return room(x * .5, wet=.45, seed=12)


def place(dst, x, at, gain=1.0):
    """Adds x at `at` seconds, wrapping round the loop."""
    i = int(round(at * SR)) % N
    while len(x):
        k = min(len(x), N - i)
        dst[i:i + k] += x[:k] * gain
        x = x[k:]; i = 0


# ---------------------------------------------------------------- loudness (ITU-R BS.1770-4)

def k_weight(x):
    sos = np.array([[1.53512485958697, -2.69169618940638, 1.19839281085285, 1, -1.69065929318241, .73248077421585],
                    [1.0, -2.0, 1.0, 1, -1.99004745483398, .99007225036621]])
    return signal.sosfilt(sos, x, axis=0)


def lufs(x):
    y = k_weight(np.vstack([x, x]))[len(x):]          # loop it once so the filters start warm
    w, h = int(.4 * SR), int(.1 * SR)
    p = np.array([(y[i:i + w] ** 2).mean(0).sum() for i in range(0, len(y) - w, h)])
    l = -.691 + 10 * np.log10(p + 1e-12)
    p = p[l > -70]; rel = -.691 + 10 * np.log10(p.mean()) - 10
    p = p[-.691 + 10 * np.log10(p) > rel]
    return -.691 + 10 * np.log10(p.mean())


def true_peak(x):
    return 20 * np.log10(np.abs(signal.resample_poly(np.vstack([x, x[:SR]]), 4, 1, axis=0)).max())


# ---------------------------------------------------------------- mix, master, mux

def main():
    js = engine_bundle()
    mix = bed(js)
    place(mix, cue(js, 'drop', .66, step=1), 2.9)
    place(mix, cue(js, 'drop', .66, step=0), 19.0)
    place(mix, cue(js, 'exhale', .8, seconds=7), TE)
    res = cue(js, 'resolve', .62, seconds=6)
    place(mix, res, 14.9)
    # the light rising into the island: the resolve chord backwards, swelling in from 17.0, stopping at 18.55
    rev = res[:int(3.2 * SR)][::-1].copy()
    tt = np.arange(len(rev)) / SR + (18.55 - len(rev) / SR)
    rev *= (smoother((tt - 17.0) / 1.2) * np.clip((18.55 - tt) / .04, 0, 1))[:, None]
    place(mix, rev, 18.55 - len(rev) / SR, gain=.8)
    mix += breath() * .16
    mix += wave_air() * .25

    gain = 10 ** ((TARGET_LUFS - lufs(mix)) / 20)
    mix *= gain
    tp = true_peak(mix)
    if tp > CEILING_DBTP:
        mix *= 10 ** ((CEILING_DBTP - tp) / 20)
    print(f'loudness {lufs(mix):.1f} LUFS, true peak {true_peak(mix):.1f} dBTP')
    seam = np.abs(mix[0] - mix[-1]).max(); step = np.abs(np.diff(mix, axis=0)).mean()
    print(f'loop seam jump {seam:.5f} (a typical sample step is {step:.5f})')

    wav = os.path.join(HERE, 'header-sound.wav')
    wavfile.write(wav, SR, mix.astype(np.float32))
    video = os.path.join(HEADER, 'header.mp4'); tmp = video + '.part.mp4'
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', video, '-i', wav, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy',
                    '-c:a', 'aac', '-b:a', '256k', '-ar', str(SR), '-ac', '2', '-t', str(T), '-movflags', '+faststart', tmp], check=True)
    os.replace(tmp, video)
    print('wrote', wav, 'and muxed it into', video)


if __name__ == '__main__':
    main()
