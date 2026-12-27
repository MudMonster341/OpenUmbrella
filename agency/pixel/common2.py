"""common2.py - v2 shared code for pixel_mascot: 60 fps, every timing in seconds.

v2 changes (critic round, 2026-11-23): soft full-frame flash (+10-15 levels, big beats only), a clean dark band behind the caption,
two clearly separated caption lines, icons instead of readout word labels, hero transform (squash, tilt) helper, camera spring.
"""
import math
import numpy as np
from PIL import Image, ImageDraw
from pixel_engine import C, W, H, bayer, new, rgba, text, markup_line, ease, clamp01, shift, dilate4, part, paste, stroke, text_size
from pixel_common import face  # the face drawer is frame-rate independent

FPS = 60


def load(path):
    import json
    return json.loads(open(path, encoding="utf-8").read())


def beat_at(beats, t):
    i = 0
    for k, b in enumerate(beats):
        if t >= b["event"] - 1e-9:
            i = k
    return i


class Blinker:
    """2 frames at 30 fps = 0.0667 s closed"""
    def __init__(self, seed, dur):
        rng = np.random.default_rng(seed)
        self.starts, t = [], float(rng.uniform(1.0, 2.0))
        while t < dur:
            self.starts.append(t)
            t += float(rng.uniform(2.0, 3.7))

    def closed(self, t):
        return any(0 <= t - s < 0.0667 for s in self.starts)


class Gaze:
    def __init__(self, seed, dur):
        rng = np.random.default_rng(seed)
        self.keys, t = [], 0.0
        while t < dur + 1:
            self.keys.append((t, (int(rng.integers(-1, 2)), int(rng.integers(-1, 2)))))
            t += float(rng.uniform(0.15, 0.6)) * int(rng.integers(2, 6))

    def at(self, t):
        cur = (0, 0)
        for k, v in self.keys:
            if k <= t:
                cur = v
            else:
                break
        return cur


class Specks:
    """tiny twinkles, 0.07-0.17 s each, ~12 alive per frame; positions hashed per cycle"""
    def __init__(self, seed, n=110, box=(0, 0, W, H), cols=None, avoid=None):
        rng = np.random.default_rng(seed)
        self.n, self.box, self.seed = n, box, seed
        self.period = rng.uniform(0.5, 1.8, n)
        self.life = rng.uniform(0.07, 0.17, n)
        self.off = rng.uniform(0, 2, n)
        self.kind = rng.integers(0, 3, n)
        self.cols = cols or [C["white"], C["yellow"], C["ice"]]
        self.avoid = avoid or []

    def draw(self, img, t):
        d = ImageDraw.Draw(img)
        x0, y0, x1, y1 = self.box
        for i in range(self.n):
            ph = (t + self.off[i]) % self.period[i]
            if ph >= self.life[i]:
                continue
            cyc = int((t + self.off[i]) // self.period[i])
            r = np.random.default_rng(self.seed * 100003 + i * 977 + cyc)
            x = int(r.integers(x0, x1)); y = int(r.integers(y0, y1))
            if any(a <= x <= c and b <= y <= e for a, b, c, e in self.avoid):
                continue
            col = rgba(self.cols[int(r.integers(0, len(self.cols)))])
            k = self.kind[i]
            if k == 0:
                d.point((x, y), col)
            elif k == 1:
                d.rectangle([x, y, x + 1, y + 1], col)
            else:
                d.point([(x, y), (x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)], col)


# ---------------------------------------------------------------- soft flash, caption band, caption
_YY, _XX = np.mgrid[0:H, 0:W]
_RAD = np.sqrt(((_XX - W / 2) / (W / 2)) ** 2 + ((_YY - H * 0.45) / (H * 0.55)) ** 2)


def soft_flash(img, age, peak=0.075):
    """full-frame white dither, radial (no edge), decays over ~0.17 s. peak density 0.075 is about +10 to +14 levels on a mid-dark picture"""
    if age < 0 or age > 0.2:
        return
    dens = peak * math.exp(-age / 0.055) * np.clip(1.15 - 0.45 * _RAD, 0.3, 1.0)
    a = np.array(img)
    m = bayer(H, W, ox=int(age * 600) % 4, oy=int(age * 300) % 4) < dens
    a[m] = (*C["white"], 255)
    img.paste(Image.fromarray(a), (0, 0))


def caption_band(img, y0=62, y1=140, fade=26):
    """a clean dark band behind the caption: solid-ish ink dither, fading out at both ends"""
    a = np.array(img)
    prof = np.zeros(H)
    prof[y0:y1] = 0.88
    for k in range(fade):
        if y1 + k < H:
            prof[y1 + k] = 0.88 * (1 - (k + 1) / fade)
        if y0 - k - 1 >= 0:
            prof[y0 - k - 1] = 0.88 * (1 - (k + 1) / fade)
    m = bayer(H, W) < prof[:, None]
    a[m] = (*C["ink"], 255)
    img.paste(Image.fromarray(a), (0, 0))


def caption(img, cap, age, y=80):
    """two lines, 26 px apart, white with ink outline and shadow, one yellow word. highlight flickers white for the first 0.13 s"""
    lines = cap.split("|")
    flick = 0 <= age < 0.13 and int(age / 0.0333) % 2 == 1
    for k, ln in enumerate(lines):
        markup_line(img, ln, W // 2, y + k * 26, 2, C["white"], C["yellow"], flick=flick, outline=C["ink"], shadow=C["ink"])


def panel(img, x, y, w, h, border):
    d = ImageDraw.Draw(img)
    d.rectangle([x - 2, y - 2, x + w + 1, y + h + 1], fill=rgba(C["ink"]))
    d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgba(C["night0"]), outline=rgba(border))
    d.rectangle([x + 1, y + 1, x + w - 2, y + h - 2], outline=rgba(C["night2"]))


POP = [1.6, 1.6, 1.6, 1.6, 1.25, 1.25]     # 60 fps frames: 1.6x for 4 frames (2 at 30), 1.25x for 2 frames


def pop(spr, age):
    k = int(age * FPS)
    if 0 <= age and k < len(POP):
        s = POP[k]
        w, h = spr.size
        return spr.resize((int(w * s), int(h * s)), Image.NEAREST)
    return spr


# ---------------------------------------------------------------- icons (bitmap, ours)
ICON_MOUNTAIN = ["....#....", "...###...", "..#####.#", ".#######.", "#########"]
ICON_THERMO = ["..##..", "..##..", "..##..", "..##..", "..##..", "..##..", ".####.", "######", ".####."]
ICON_HEART = ["..##.##..", ".#######.", "#########", "#########", ".#######.", "..#####..", "...###...", "....#...."]


def icon(img, rows, x, y, col, scale=1, hi=None):
    m = np.array([[c == "#" for c in r] for r in rows], bool)
    if scale > 1:
        m = np.kron(m, np.ones((scale, scale), bool))
    h, w = m.shape
    arr = np.zeros((h + 2, w + 2, 4), np.uint8)
    A = np.zeros((h + 2, w + 2), bool)
    A[1:-1, 1:-1] = m
    arr[dilate4(A) & ~A] = (*C["ink"], 255)
    arr[A] = (*col, 255)
    if hi is not None:
        arr[A & ~shift(A, 1, 1)] = (*hi, 255)
    paste(img, Image.fromarray(arr), x - 1, y - 1)


# ---------------------------------------------------------------- hero transform and camera
def transform_hero(spr, feet, pivot, sx=1.0, sy=1.0, tilt=0.0, flip=False):
    """squash/stretch about the feet pivot, tilt (degrees, clockwise positive), optional mirror. returns (img, paste_xy) so that the sprite
    point `pivot` lands on screen point `feet`."""
    if flip:
        spr = spr.transpose(Image.FLIP_LEFT_RIGHT)
        pivot = (spr.size[0] - pivot[0], pivot[1])
    if abs(tilt) > 0.01:
        spr = spr.rotate(-tilt, resample=Image.NEAREST, center=pivot)
    if abs(sx - 1) > 0.005 or abs(sy - 1) > 0.005:
        w, h = spr.size
        spr = spr.resize((max(1, int(round(w * sx))), max(1, int(round(h * sy)))), Image.NEAREST)
        pivot = (pivot[0] * sx, pivot[1] * sy)
    return spr, (int(round(feet[0] - pivot[0])), int(round(feet[1] - pivot[1])))


def spring_follow(targets, dt, freq=3.2, damp=1.0):
    """critically damped follow of a target path (list of (x, y)); returns a list of the same length"""
    w = 2 * math.pi * freq
    x = np.array(targets[0], float); v = np.zeros(2)
    out = []
    for tg in targets:
        tg = np.array(tg, float)
        a = w * w * (tg - x) - 2 * damp * w * v
        v = v + a * dt
        x = x + v * dt
        out.append((float(x[0]), float(x[1])))
    return out


def sky_gradient(v_top, v_bot, stops):
    n = len(stops)
    rows = np.linspace(v_top, v_bot, H)[:, None]
    idx = np.clip(np.floor(rows * (n - 1) + bayer(H, W)).astype(int), 0, n - 1)
    a = np.array(stops, np.uint8)[idx]
    return Image.fromarray(np.dstack([a, np.full((H, W), 255, np.uint8)]), "RGBA")
