"""pixel_common.py - the parts every pixel_mascot reel shares: beat lookup, caption, flash, specks, blink, face.

The MOTION table is measured from four reference reels (see styles/pixel_mascot.md section 7 for the numbers and how they were
measured). Frame counts are at 30 fps.
"""
import json
import math
import numpy as np
from PIL import Image, ImageDraw
from pixel_engine import C, W, H, bayer, new, rgba, text, markup_line, ease, clamp01, shift, dilate4, part, paste, stroke

FPS = 30

MOTION = {
    "caption_swap": "instant",            # old caption off and new caption on in ONE frame, no slide or typewriter
    "flash_alpha": [0.55, 0.42, 0.30, 0.18, 0.08],   # white wash on the upper 2/3, dithered, frames after a beat change
    "readout_pop": [1.6, 1.6, 1.25],      # new value lands at 1.6x for 2 frames, 1.25x for 1, then 1.0
    "blink_frames": 2,                    # eyes closed to a 1 px line for 2 frames, no in-betweens
    "blink_every": (60, 110),             # frames between blinks (2-3.7 s), our choice, the reference was not measured long enough
    "gaze_every": (3, 6),                 # a pupil moves 1 px every 3-6 frames
    "express_swap": "instant",            # face changes on the beat frame, no in-between
    "specks_per_frame": 12,               # tiny 3-5 px sparkles, each living 2-5 frames
    "move_frames": 24,                    # a major beat may move the world for 0.6-0.8 s, eased; holds are quiet
    "idle_bob_px": 0, "ambient_step": 4,       # no idle bob (reference hero is still in quiet holds); slow ambient things step every 4 frames
}


def load_beats(path):
    d = json.loads(open(path, encoding="utf-8").read())
    return d


def beat_index(beats, t):
    i = 0
    for k, b in enumerate(beats):
        if t >= b["t"] - 1e-9:
            i = k
    return i


def frame_in_beat(beats, t):
    i = beat_index(beats, t)
    return i, int(round((t - beats[i]["t"]) * FPS))


class Blinker:
    def __init__(self, seed, total_frames):
        rng = np.random.default_rng(seed)
        self.starts, f = [], int(rng.integers(40, 80))
        while f < total_frames:
            self.starts.append(f)
            f += int(rng.integers(*MOTION["blink_every"]))

    def closed(self, f):
        return any(0 <= f - s < MOTION["blink_frames"] for s in self.starts)


class Gaze:
    """pupil offset (dx, dy) in px, stepping every few frames, never smooth"""
    def __init__(self, seed, total_frames):
        rng = np.random.default_rng(seed)
        self.keys, f = [], 0
        while f < total_frames + 10:
            self.keys.append((f, (int(rng.integers(-1, 2)), int(rng.integers(-1, 2)))))
            f += int(rng.integers(*MOTION["gaze_every"])) * int(rng.integers(2, 6))

    def at(self, f):
        cur = (0, 0)
        for k, v in self.keys:
            if k <= f:
                cur = v
            else:
                break
        return cur


class Specks:
    """tiny plus-shaped twinkles that live 2-5 frames at hashed positions: constant small ambient motion on 1s"""
    def __init__(self, seed, n=130, box=(0, 0, W, H), cols=None, avoid=None):
        rng = np.random.default_rng(seed)
        self.n, self.box = n, box
        self.period = rng.integers(18, 60, n)
        self.life = rng.integers(2, 6, n)
        self.off = rng.integers(0, 60, n)
        self.seed = seed
        self.cols = cols or [C["white"], C["yellow"], C["ice"]]
        self.kind = rng.integers(0, 3, n)
        self.avoid = avoid or []

    def draw(self, img, f):
        d = ImageDraw.Draw(img)
        x0, y0, x1, y1 = self.box
        for i in range(self.n):
            ph = (f + self.off[i]) % self.period[i]
            if ph >= self.life[i]:
                continue
            cyc = (f + self.off[i]) // self.period[i]
            r = np.random.default_rng(self.seed * 100003 + i * 977 + int(cyc))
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


def top_shade(img, y_end=150, strength=0.7):
    """dithered dark band behind the caption (keeps the palette clean, no alpha blend)"""
    a = np.array(img)
    h = y_end
    dens = np.linspace(strength, 0, h)[:, None]
    m = bayer(h, W) < dens
    a[:h][m] = (*C["ink"], 255)
    img.paste(Image.fromarray(a), (0, 0))


def flash(img, fidx, y_end=430):
    fa = MOTION["flash_alpha"]
    if fidx < 0 or fidx >= len(fa):
        return
    a = np.array(img)
    m = bayer(y_end, W, oy=fidx) < fa[fidx]
    a[:y_end][m] = (*C["white"], 255)
    img.paste(Image.fromarray(a), (0, 0))


def draw_caption(img, cap, fidx, y=84, flick=True):
    """cap = 'LINE ONE|LINE *TWO*'. Whole-caption swap, instant. The highlight word flickers white on its first 4 frames."""
    lines = cap.split("|")
    hl = (255, 210, 63)
    for k, ln in enumerate(lines):
        markup_line(img, ln, W // 2, y + k * 21, 2, C["white"], C["yellow"], flick=(flick and 0 <= fidx < 4 and fidx % 2 == 1),
                    outline=C["ink"], shadow=C["ink"])


def panel(img, x, y, w, h, border=None):
    d = ImageDraw.Draw(img)
    border = border or C["yellow"]
    d.rectangle([x - 2, y - 2, x + w + 1, y + h + 1], fill=rgba(C["ink"]))
    d.rectangle([x, y, x + w - 1, y + h - 1], fill=rgba(C["night0"]), outline=rgba(border))
    d.rectangle([x + 1, y + 1, x + w - 2, y + h - 2], outline=rgba(C["night2"]))


def pop_scaled(spr, fidx):
    """readout pop: scale the sprite about its centre for the first frames after a tick"""
    p = MOTION["readout_pop"]
    if 0 <= fidx < len(p):
        s = p[fidx]
        w, h = spr.size
        return spr.resize((int(w * s), int(h * s)), Image.NEAREST)
    return spr


EXPR = ["happy", "determined", "curious", "worried", "shocked", "sad", "hopeful", "calm", "proud", "tired"]


def face(spr, cx, cy, expr, closed, gaze, eye_dx=17, eye_r=6, scale=1.0, blush=True):
    """dot-eye face with brows and mouth on an RGBA sprite. eyes: white sclera + dark pupil + 1 px glint. 10 expressions max."""
    d = ImageDraw.Draw(spr)
    ink, white = rgba(C["ink"]), rgba(C["white"])
    s = scale
    ex = int(eye_dx * s); r = int(eye_r * s)
    gx, gy = gaze
    squint = {"determined": 0.85, "tired": 0.5, "calm": 0.8, "smug": 0.6}.get(expr, 1.0)
    for side in (-1, 1):
        x = cx + side * ex
        if closed:
            d.line([x - r, cy, x + r, cy], fill=ink, width=1)
            d.line([x - r, cy + 1, x + r, cy + 1], fill=ink)
        else:
            rx, ry = r, int(r * 1.25 * squint) if squint < 1 else int(r * 1.25)
            if expr == "shocked":
                rx, ry = r + 1, int(r * 1.5)
            d.ellipse([x - rx, cy - ry, x + rx, cy + ry], fill=white, outline=ink)
            pr = max(2, int(r * 0.55)) + (0 if expr != "shocked" else -1)
            px, py = x + gx, cy + gy + (1 if expr in ("sad", "worried") else 0)
            d.ellipse([px - pr + 1, py - pr, px + pr - 1, py + pr], fill=ink)
            d.point([px - 1, py - 2], white)
    # brows
    by = cy - int(r * 1.9)
    bw = int(r * 1.3)
    for side in (-1, 1):
        x = cx + side * ex
        if expr in ("determined",):
            d.line([x + side * bw, by - 3, x - side * bw, by + 3], fill=ink, width=2)      # inner end low: set jaw
        elif expr in ("worried", "sad"):
            d.line([x - side * bw, by - 3, x + side * bw, by + 3], fill=ink, width=2)      # inner end high: pleading
        elif expr in ("shocked",):
            d.line([x - bw, by - 3, x + bw, by - 3], fill=ink, width=2)
        elif expr in ("curious", "hopeful"):
            yy = by - (4 if side > 0 else 0)
            d.line([x - bw, yy, x + bw, yy], fill=ink, width=2)
        elif expr == "tired":
            d.line([x - bw, by + 4, x + bw, by + 4], fill=ink, width=2)
        else:
            d.line([x - bw, by, x + bw, by - 1], fill=ink, width=2)
    # mouth
    my = cy + int(r * 2.3)
    mw = int(8 * s)
    if expr == "happy":
        d.chord([cx - mw, my - 6, cx + mw, my + 8], 0, 180, fill=rgba(C["oct0"]), outline=ink)
    elif expr == "proud":
        d.arc([cx - mw, my - 8, cx + mw, my + 6], 20, 160, fill=ink, width=2)
    elif expr == "determined":
        d.line([cx - mw + 2, my + 2, cx + mw - 2, my + 2], fill=ink, width=2)
        d.point([cx - mw + 1, my + 1], ink); d.point([cx + mw - 1, my + 1], ink)
    elif expr == "worried":
        pts = [(cx - mw + i * 4, my + 2 + (2 if i % 2 else 0)) for i in range(5)]
        d.line(pts, fill=ink, width=2)
    elif expr == "shocked":
        d.ellipse([cx - 6, my - 5, cx + 6, my + 9], fill=rgba(C["oct0"]), outline=ink)
    elif expr == "sad":
        d.arc([cx - mw, my + 1, cx + mw, my + 15], 200, 340, fill=ink, width=2)
    elif expr == "hopeful":
        d.ellipse([cx - 4, my - 2, cx + 4, my + 6], fill=rgba(C["oct0"]), outline=ink)
    elif expr == "curious":
        d.line([cx - 5, my + 3, cx + 7, my], fill=ink, width=2)
    elif expr == "tired":
        d.arc([cx - mw, my - 2, cx + mw, my + 10], 200, 340, fill=ink, width=1)
    else:  # calm
        d.arc([cx - mw + 2, my - 4, cx + mw - 2, my + 6], 20, 160, fill=ink, width=1)
    if blush and expr in ("happy", "proud", "hopeful", "curious"):
        for side in (-1, 1):
            d.rectangle([cx + side * (ex + r) - 3, cy + int(r * 1.6), cx + side * (ex + r) + 3, cy + int(r * 1.6) + 2], fill=rgba(C["pink"]))
    if expr in ("worried",):  # sweat drop
        x = cx + ex + r + 5
        d.polygon([(x, cy - r - 4), (x - 3, cy - r + 3), (x + 3, cy - r + 3)], fill=rgba(C["ice"]), outline=ink)
        d.ellipse([x - 3, cy - r, x + 3, cy - r + 6], fill=rgba(C["ice"]), outline=ink)
