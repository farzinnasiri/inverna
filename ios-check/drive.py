"""Walks the app on a simulator the way a person would, recording each part.

drive.py <app> <udid> <outdir> [NAME=value for the app...]
Exits 1 when a step isn't reached, so a green run means the app was really used.
"""
import json, os, re, signal, subprocess, sys, time

APP, U, OUT = sys.argv[1:4]
ENV = dict(kv.split('=', 1) for kv in sys.argv[4:])
ID = 'com.oooflabs.inverna'
os.makedirs(OUT, exist_ok=True)
missed = []


def sh(*a, **k):
    return subprocess.run(a, capture_output=True, text=True, **k)


def say(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def nodes():
    r = sh('axe', 'describe-ui', '--udid', U)
    try:
        todo = json.loads(r.stdout)
    except ValueError:
        say('describe-ui failed', r.returncode, r.stderr[-300:])
        return []
    todo = todo if isinstance(todo, list) else [todo]
    out = []
    while todo:
        n = todo.pop(0)
        out.append(n)
        todo += n.get('children') or []
    return out


def find(pattern, last=False):
    hits = [n for n in nodes() if re.fullmatch(pattern, n.get('AXLabel') or '') and (n.get('frame') or {}).get('width')]
    return (hits[-1] if last else hits[0]) if hits else None


def centre(n):
    f = n['frame']
    return f['x'] + f['width'] / 2, f['y'] + f['height'] / 2


def tap_at(x, y):
    r = sh('axe', 'tap', '-x', str(round(x)), '-y', str(round(y)), '--udid', U)
    if r.returncode:
        say('tap failed', r.stderr[-300:])


def tap(pattern, last=False, wait=8):
    end = time.time() + wait
    while time.time() < end:
        n = find(pattern, last)
        if n:
            say('tap', pattern, n['frame'])
            tap_at(*centre(n))
            return True
        time.sleep(0.4)
    say('MISSED', pattern, '| on screen:', [x.get('AXLabel') for x in nodes() if x.get('AXLabel')][:25])
    missed.append(pattern)
    shot('missed-' + re.sub(r'\W+', '-', pattern))
    return False


def hold(pattern, seconds):
    n = find(pattern)
    if not n:
        say('MISSED hold', pattern)
        missed.append(pattern)
        return False
    x, y = centre(n)
    r = sh('axe', 'touch', '-x', str(round(x)), '-y', str(round(y)), '--down', '--up', '--delay', str(seconds), '--udid', U)
    if r.returncode:
        say('hold failed', r.stderr[-300:])
    return True


def shot(name):
    sh('xcrun', 'simctl', 'io', U, 'screenshot', f'{OUT}/{name}.png')


class Film:
    def __init__(self, name):
        self.name = name

    def __enter__(self):
        self.p = subprocess.Popen(['xcrun', 'simctl', 'io', U, 'recordVideo', '--codec=h264', '--force', f'{OUT}/{self.name}.mp4'],
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(2)

    def __exit__(self, *_):
        self.p.send_signal(signal.SIGINT)
        self.p.wait(60)


def skip_to_end():
    for _ in range(40):
        if find('Let.s Unplug', last=True):
            return True
        skip = find('Skip this step')
        if skip:
            tap_at(*centre(skip))
            time.sleep(1.2)
        else:
            tap_at(196, 300)
            time.sleep(1.2)
    say('MISSED the end of onboarding')
    missed.append('end of onboarding')
    shot('missed-onboarding')
    return False


sh('xcrun', 'simctl', 'uninstall', U, ID)
r = sh('xcrun', 'simctl', 'install', U, APP)
say('install', r.returncode, r.stderr[-300:])
env = {**os.environ, **{f'SIMCTL_CHILD_{k}': v for k, v in ENV.items()}}

with Film('intro'):
    say(sh('xcrun', 'simctl', 'launch', f'--stdout={OUT}/app.txt', f'--stderr={OUT}/app-err.txt', U, ID, env=env).stdout)
    time.sleep(7)
    if 'LOW_VOLUME' in ENV:
        for _ in range(14):
            if find('I can hear it'):
                break
            tap_at(196, 300)
            time.sleep(1.5)
        time.sleep(3)
        shot('volume-low')
        n = find('Phone volume')
        if n:
            f = n['frame']
            y = f['y'] + f['height'] / 2
            sh('axe', 'swipe', '--start-x', str(round(f['x'] + 18 + 0.31 * (f['width'] - 36))), '--start-y', str(round(y)),
               '--end-x', str(round(f['x'] + 18 + 0.625 * (f['width'] - 36))), '--end-y', str(round(y)), '--duration', '1.2', '--udid', U)
            time.sleep(1)
            shot('volume-up')
        else:
            missed.append('volume slider')
        tap('I can hear it')
        time.sleep(1)
    ok = skip_to_end()

with Film('end'):
    time.sleep(1)
    shot('unplug')
    for _ in range(4):
        n = find('Let.s Unplug', last=True)
        if not n:
            break
        tap_at(*centre(n))
        time.sleep(1.5)
    time.sleep(9)
shot('play')

# Whatever Play offers first is put away.
for _ in range(3):
    n = find('Not now') or find('Close')
    if not n:
        break
    tap_at(*centre(n))
    time.sleep(1.5)

with Film('tabs'):
    for name in ('Settings', 'Sounds', 'Play', 'Settings', 'Play'):
        tap(f'{name}(, tab.*)?', last=True)
        time.sleep(2.2)
        shot(f'tab-{name.lower()}')

if 'TABS_ONLY' not in ENV:
    with Film('more'):
        if tap('Sound timer,.*'):
            time.sleep(1.6)
            shot('timer-sheet')
            tap('Close')
            time.sleep(1.2)
        if hold('Sound timer,.*', 0.9):
            time.sleep(1.2)
            shot('timer-menu')
            tap('30 min')
            time.sleep(1.5)
            shot('timer-after-menu')
        if hold('Settle.*', 0.8):
            time.sleep(1.5)
            shot('game-peek')
            tap('Close')
            time.sleep(1.2)
        if tap('(Take a nap|Get ready for bed|Going to sleep).*'):
            time.sleep(2)
            shot('bedtime-sheet')
            tap('Close')
            time.sleep(1.2)
        if tap('Kumiko.*'):
            time.sleep(4)
            shot('game')

say('missed:', missed)
sys.exit(1 if missed else 0)
