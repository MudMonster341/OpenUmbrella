"""reel_octopus.py - 'Octopus, three hearts' in the pixel_mascot style. Hero role: the octopus (a small pink octopus with a face)."""
import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from pixel_engine import *
import pixel_common as PC
from pixel_common import MOTION, FPS

HERE = Path(__file__).resolve().parent
HEART = ["..##.##..", ".#######.", "#########", "#########", ".#######.", "..#####..", "...###...", "....#...."]


def heart_mask(scale):
    m = np.array([[c == "#" for c in r] for r in HEART], bool)
    return np.kron(m, np.ones((scale, scale), bool))


def draw_heart(img, cx, cy, scale, col, hi, outline=True, x_mark=False):
    m = heart_mask(scale)
    h, w = m.shape
    pad = 2
    A = np.zeros((h + 2 * pad, w + 2 * pad), bool)
    A[pad:pad + h, pad:pad + w] = m
    arr = np.zeros((*A.shape, 4), np.uint8)
    if outline:
        arr[dilate4(A) & ~A] = (*C["ink"], 255)
    arr[A] = (*col, 255)
    arr[A & ~shift(A, 2, 2)] = (*hi, 255)
    spr = Image.fromarray(arr)
    paste(img, spr, cx - spr.size[0] // 2, cy - spr.size[1] // 2)
    if x_mark:
        d = ImageDraw.Draw(img)
        r = scale * 2
        d.line([cx - r, cy - r, cx + r, cy + r], fill=rgba(C["red"]), width=2)
        d.line([cx - r, cy + r, cx + r, cy - r], fill=rgba(C["red"]), width=2)


def pulse_times(cfg, hearts):
    """times (s) at which each heart beats: gill hearts together, the body heart 0.15 s later; the body heart is silent while it is stopped"""
    T = cfg["heart_period"]
    out = {"gill": [], "body": []}
    k = 0
    while k * T < cfg["dur"]:
        out["gill"].append(k * T)
        tb = k * T + 0.15
        if not (cfg["stop"][0] <= tb < cfg["stop"][1]):
            out["body"].append(tb)
        k += 1
    return out


class Octopus:
    def __init__(self, beats_path=None):
        import time
        self.cfg = PC.load_beats(beats_path or HERE / "beats" / "octopus.json")
        self.beats = self.cfg["beats"]
        self.dur = self.cfg["dur"]
        self.nf = int(round(self.dur * FPS))
        t0 = time.time()
        rng = np.random.default_rng(12)
        self.blink = PC.Blinker(8, self.nf)
        self.gaze = PC.Gaze(9, self.nf)
        self.specks = PC.Specks(21, 140, box=(0, 0, W, 440), cols=[C["sea4"], C["white"], C["sea3"]])
        self.bubbles = [(float(rng.random() * W), float(rng.random() * 700), float(rng.random() * 0.7 + 0.5), int(rng.integers(1, 4)), float(rng.random() * 6.28)) for _ in range(22)]
        self.fish = [(float(rng.random() * 500), int(rng.integers(190, 330)), float(rng.random() * 0.8 + 0.4), int(rng.integers(0, 2)) * 2 - 1, int(rng.integers(9, 15))) for _ in range(4)]
        self.sand = self.build_sand()
        self.far_layer = self.build_far()
        self.mid_layer = self.build_mid()
        self.front = self.build_front()
        self.spots = vnoise(300, 300, 6, 5) > 0.66
        self.build_time = time.time() - t0
        self.pt = pulse_times(self.cfg, None)

    # ---------------- background layers (static art, ambient motion is added per frame)
    def build_sand(self):
        h = H - 400
        n = vnoise(W, h, 4, 3); n2 = vnoise(W, h, 10, 4)
        v = 0.55 * n + 0.45 * n2 + np.linspace(0.25, -0.15, h)[:, None]
        idx = np.clip(np.floor(v * 3.6 + (bayer(h, W) - 0.5) * 0.9), 0, 3).astype(int)
        lut = np.array(RAMP_SAND[:4], np.uint8)
        a = np.zeros((h, W, 4), np.uint8)
        a[..., :3] = lut[idx]
        a[..., 3] = 255
        # ripples
        for y in range(8, h, 22):
            for x in range(0, W, 3):
                yy = y + int(2 * math.sin(x * 0.07 + y))
                if 0 <= yy < h and (x // 3) % 3 != 2:
                    a[yy, x] = (*C["sand3"], 255)
        top = np.zeros((h, W), bool); top[:2] = True
        a[top] = (*C["sand3"], 255)
        return Image.fromarray(a)

    def build_far(self):
        img = new()
        d = ImageDraw.Draw(img)
        rng = np.random.default_rng(31)
        # rock arch and pillars (dark, hazy)
        for (x0, x1, top) in ((-10, 70, 300), (255, 370, 270), (130, 200, 345)):
            d.polygon([(x0, 410), (x0 + 10, top + 24), (x0 + 22, top), ((x0 + x1) // 2, top - 8), (x1 - 20, top + 6), (x1 - 6, top + 34), (x1, 410)], fill=rgba(C["sea1"]), outline=rgba(C["sea0"]))
            for _ in range(40):
                px, py = int(rng.integers(x0 + 6, x1 - 6)), int(rng.integers(top + 14, 406))
                d.point((px, py), rgba(C["sea0"]))
                d.point((px + 1, py), rgba(C["sea2"]))
        d.rectangle([0, 405, W, 420], fill=rgba(C["sea1"]))
        return img

    def build_mid(self):
        img = new()
        d = ImageDraw.Draw(img)
        rng = np.random.default_rng(41)
        # coral: branching fans left and right, sponge tubes
        def branch(x, y, ang, ln, depth, col, wd):
            x2, y2 = x + math.cos(ang) * ln, y - math.sin(ang) * ln
            d.line([x, y, x2, y2], fill=rgba(col), width=wd)
            if depth > 0:
                branch(x2, y2, ang + 0.5, ln * 0.72, depth - 1, col, max(1, wd - 1))
                branch(x2, y2, ang - 0.45, ln * 0.7, depth - 1, col, max(1, wd - 1))
            else:
                d.ellipse([x2 - 2, y2 - 2, x2 + 2, y2 + 2], fill=rgba(C["pink"]))
        for bx, col in ((30, C["coral1"]), (60, C["coral0"]), (310, C["coral1"]), (336, C["coral0"])):
            branch(bx, 410, 1.57 + (0.25 if bx < 180 else -0.25), 36, 4, col, 5)
        for tx in (14, 84, 296, 340):
            hgt = int(rng.integers(30, 60))
            d.rounded_rectangle([tx, 410 - hgt, tx + 14, 412], 5, fill=rgba(C["teal"]), outline=rgba(C["green0"]))
            d.ellipse([tx + 2, 410 - hgt - 2, tx + 12, 410 - hgt + 4], fill=rgba(C["sea0"]))
            d.line([(tx + 3, 410 - hgt + 8), (tx + 3, 404)], fill=rgba(C["sea4"]))
        return img

    def build_front(self):
        img = new()
        d = ImageDraw.Draw(img)
        # foreground rocks (overlap with the hero's tentacles), shells, starfish
        d.polygon([(0, 440), (0, 392), (30, 380), (64, 388), (84, 410), (96, 440)], fill=rgba(C["rock1"]), outline=rgba(C["ink"]))
        d.polygon([(0, 392), (30, 380), (44, 384), (16, 396)], fill=rgba(C["rock3"]))
        d.polygon([(300, 440), (310, 404), (340, 394), (360, 398), (360, 440)], fill=rgba(C["rock1"]), outline=rgba(C["ink"]))
        d.polygon([(310, 404), (340, 394), (350, 398), (322, 408)], fill=rgba(C["rock3"]))
        # starfish
        cx, cy = 120, 418
        pts = []
        for k in range(10):
            r = 11 if k % 2 == 0 else 5
            a = -math.pi / 2 + k * math.pi / 5
            pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
        d.polygon(pts, fill=rgba(C["orange"]), outline=rgba(C["ink"]))
        for k in range(0, 10, 2):
            d.point((cx + int(math.cos(-math.pi / 2 + k * math.pi / 5) * 6), cy + int(math.sin(-math.pi / 2 + k * math.pi / 5) * 6)), rgba(C["yellow"]))
        # shell
        sx, sy = 262, 420
        d.pieslice([sx - 10, sy - 10, sx + 10, sy + 10], 180, 360, fill=rgba(C["cream"]), outline=rgba(C["ink"]))
        for a in (200, 230, 260, 290, 320):
            d.line([sx, sy, sx + math.cos(math.radians(a)) * 9, sy + math.sin(math.radians(a)) * 9], fill=rgba(C["sand2"]))
        return img

    def water(self, f):
        f = (f // 8) * 8
        stops = [C["sea3"], C["sea2"], C["sea1"], C["sea0"]]
        rows = np.linspace(0, 1, H) ** 0.9
        n = len(stops)
        idx = np.clip(np.floor(rows[:, None] * (n - 1) + bayer(H, W)).astype(int), 0, n - 1)
        a = np.array(stops, np.uint8)[idx]
        img = Image.fromarray(np.dstack([a, np.full((H, W), 255, np.uint8)]), "RGBA")
        # light rays: slanted bands that sway, dithered
        arr = np.array(img)
        ys, xs = np.mgrid[0:420, 0:W]
        for i, (x0, wd) in enumerate(((40, 34), (150, 26), (250, 40), (330, 20))):
            sway = int(round(6 * math.sin(f / FPS * 0.9 + i * 1.7)))
            cx = x0 + sway + (ys * 0.35)
            m = (np.abs(xs - cx) < wd * (0.4 + 0.6 * ys / 420.0)) & (bayer(420, W) < (0.30 * (1 - ys / 520.0)))
            arr[:420][m] = (*C["sea4"], 255)
        return Image.fromarray(arr)

    def kelp(self, img, f):
        f = (f // MOTION['ambient_step']) * MOTION['ambient_step']
        d = ImageDraw.Draw(img)
        for i, (x, hgt, col) in enumerate(((8, 150, C["green0"]), (46, 110, C["green1"]), (322, 130, C["green0"]), (350, 170, C["green1"]), (292, 90, C["green1"]))):
            pts = []
            for s in range(0, hgt, 4):
                sway = math.sin(f * 0.08 + s * 0.045 + i) * (2 + s * 0.06)
                pts.append((x + sway, 412 - s))
            for k in range(len(pts) - 1):
                d.line([pts[k], pts[k + 1]], fill=rgba(col), width=6 if k < len(pts) // 2 else 4)
            for k in range(2, len(pts), 5):
                px, py = pts[k]
                d.ellipse([px + 3, py - 2, px + 8, py + 3], fill=rgba(C["green2"]), outline=rgba(C["green0"]))

    def drift(self, img, f):
        d = ImageDraw.Draw(img)
        for (x, y0, sp, r, ph) in self.bubbles:
            y = 440 - ((f * sp * 1.1 + y0) % 560)
            if y < 135:
                continue
            xx = x + math.sin(f * 0.07 + ph) * 4
            d.ellipse([xx - r, y - r, xx + r, y + r], outline=rgba(C["sea4"]))
            if r > 1:
                d.point((int(xx - r + 1), int(y - r + 1)), rgba(C["white"]))
        for (x0, y, sp, dirn, ln) in self.fish:
            x = (x0 + dirn * sp * (f // 2 * 2) * 0.5) % (W + 80) - 40
            x = x if dirn > 0 else (W - x)
            ty = y + int(math.sin(f * 0.1 + x0) * 3)
            body = [(x - dirn * ln, ty), (x, ty - 4), (x + dirn * ln // 2, ty), (x, ty + 4)]
            d.polygon(body, fill=rgba(C["sea1"]))
            d.polygon([(x - dirn * ln, ty), (x - dirn * (ln + 5), ty - 4), (x - dirn * (ln + 5), ty + 4)], fill=rgba(C["sea1"]))
            d.point((int(x + dirn * (ln // 3)), ty - 1), rgba(C["sea4"]))

    # ---------------- hero
    def hero(self, f, t, b, bi, bf):
        mode = b["mode"]
        spr = new(300, 300)
        # swim = jet: head up, tentacles stream together; crawl = wide stance, feet on the sand; calm = gentle sway
        T = (f // MOTION['ambient_step']) * MOTION['ambient_step'] * 0.11     # tentacles move in 4-frame steps (ambient on 4s)
        # contraction pulse for swim
        jet = 0.0
        if mode == "swim":
            ph = ((t - 23.0) % 1.3) / 1.3
            jet = max(0.0, 1.0 - ph * 2.2)           # quick squeeze then glide
        for rank in (3, 2, 1, 0):
            for side in (0, 1):
                i = rank if side == 0 else 7 - rank
                ang = (i - 3.5) / 3.5
                bx = 150 + ang * 44
                by = 186
                if mode == "calm":
                    spread, length, amp = 70, 112, 13
                elif mode == "swim":
                    spread, length, amp = 12 + 20 * (1 - jet), 150 - 20 * jet, 4 + 5 * (1 - jet)
                else:
                    spread, length, amp = 100, 92, 9
                pts = []
                N = 14
                for k in range(N + 1):
                    s = k / N
                    wav = math.sin(T * 1.2 + i * 0.9 + s * 3.4) * amp * s
                    if mode == "crawl":
                        step = max(0.0, math.sin(T * 0.7 + i * 1.1))
                        wav = (math.sin(T * 0.7 + i * 1.1) * 8) * s
                        yy = by + s * length - (6 * step * s if k == N else 0)
                        yy = min(yy, 208)
                    else:
                        yy = by + s * length * (1 - 0.12 * abs(ang)) + abs(math.sin(T * 0.6 + i)) * 3 * s
                    xx = bx + ang * s * spread + wav
                    if mode == "crawl":
                        xx = bx + ang * s * spread * (1 + 0.15 * s) + wav
                        yy = by + s * (length + 18 * (1 - abs(ang)) * 0.0)
                        yy = min(yy, by + 22 + (1 - abs(ang)) * 6) if s > 0.4 else yy
                    pts.append((xx, yy))
                def tent(dr, pts=pts):
                    stroke(dr, pts, 11, 2.2)
                part(spr, tent, C["oct2"], C["oct3"], C["oct1"], d_hi=2, d_lo=3)
                d = ImageDraw.Draw(spr)
                for k in range(2, N - 1, 2):
                    (x1, y1), (x2, y2) = pts[k], pts[k + 1]
                    nx, ny = -(y2 - y1), (x2 - x1)
                    nl = math.hypot(nx, ny) or 1
                    r = 11 - (11 - 2.2) * k / N
                    d.point((int(x1 + nx / nl * -r * 0.45), int(y1 + ny / nl * -r * 0.45)), rgba(C["oct4"]))
        # head / mantle
        def head(dr):
            dr.ellipse([84, 28, 216, 200], fill=255)
        A = part(spr, head, C["oct2"], C["oct3"], C["oct1"], d_hi=3, d_lo=7, spec=C["oct4"])
        arr = np.array(spr)
        spots = A & self.spots
        arr[spots] = (*C["oct1"], 255)
        # veins (blue blood) and hearts glow through the skin
        spr = Image.fromarray(arr)
        d = ImageDraw.Draw(spr)
        if b.get("veins"):
            veins = ((150, 36, 150, 86), (150, 60, 126, 78), (150, 60, 174, 78), (126, 78, 116, 100), (174, 78, 184, 100),
                     (98, 168, 92, 128), (202, 168, 208, 128), (92, 128, 98, 108), (208, 128, 202, 108))
            for (x1, y1, x2, y2) in veins:
                d.line([x1, y1, x2, y2], fill=rgba(C["blood0"]), width=2)
                d.point((x1 + 1, y1), rgba(C["blood1"]))
        PC.face(spr, 150, 132, b["expr"], self.blink.closed(f), self.gaze.at(f), eye_dx=24, eye_r=8, scale=1.35)
        return spr, jet

    # ---------------- readout
    def pulse_scale(self, t, kind):
        best = None
        for tp in self.pt[kind]:
            if 0 <= t - tp < 0.3:
                best = int(round((t - tp) * FPS))
        if best is None:
            return 1.0
        return [1.4, 1.4, 1.2, 1.2, 1.1, 1.0, 1.0, 1.0, 1.0][min(best, 8)]

    def readout(self, img, b, bf, f, t):
        x, y, w, h = 30, 446, 260, 62
        PC.panel(img, x, y, w, h, border=C["pink"])
        text(img, "BEATING", x + 12, y + 6, 1, C["pink"])
        spr = new(60, 24)
        stopped = b["beating"] < 3
        text(spr, f"{b['beating']}/3", 0, 2, 2, C["red"] if stopped else C["white"], outline=C["ink"])
        sp = PC.pop_scaled(spr, bf if b['t'] > 0 else 99)
        paste(img, sp, x + 12, y + 18 - (sp.size[1] - 24) // 2)
        d = ImageDraw.Draw(img)
        d.line([(x + 82, y + 6), (x + 82, y + 54)], fill=rgba(C["night2"]))
        bstop = (self.cfg["stop"][0] <= t < self.cfg["stop"][1])
        centres = {"gl": x + 112, "bd": x + 170, "gr": x + 228}
        for key, cx, sc, lab in (("gl", centres["gl"], 2, "GILL"), ("bd", centres["bd"], 3, "BODY"), ("gr", centres["gr"], 2, "GILL")):
            kind = "gill" if key != "bd" else "body"
            stop = (key == "bd" and bstop)
            focus = (b["focus"] == kind)
            ps = 1.0 if stop else self.pulse_scale(t, kind)
            s2 = max(1, int(round(sc * ps)))
            col, hi = (C["rock1"], C["rock2"]) if stop else ((C["red"], C["pink"]) if ps > 1.0 else (C["coral0"], C["coral1"]))
            if focus and not stop:
                d.rectangle([cx - 17, y + 8, cx + 17, y + 42], outline=rgba(C["yellow"]))
            draw_heart(img, cx, y + 26, s2, col, hi, x_mark=stop)
            text(img, lab if not stop else "STOP", cx, y + 47, 1, C["red"] if stop else C["sea4"], anchor="c")

    # ---------------- frame
    def frame(self, f):
        t = f / FPS
        bi, bf = PC.frame_in_beat(self.beats, t)
        b = self.beats[bi]
        img = self.water(f)
        paste(img, self.far_layer, int(2 * math.sin(f * 0.02)), 0)
        self.kelp(img, f)
        paste(img, self.mid_layer, int(3 * math.sin(f * 0.017 + 1)), 0)
        paste(img, self.sand, 0, 400)
        # hero position
        mode = b["mode"]
        hx, hy = 30, 168
        spr, jet = self.hero(f, t, b, bi, bf)
        bob = 0
        if mode == "swim":
            ph = ((t - 23.0) % 1.3) / 1.3
            lift = -int(round(20 * (1 - (1 - min(1.0, ph * 2.2)) ** 2) - 10 * ph)) if ph < 1 else 0
            bob = -20 + int(round(24 * max(0, 1 - ph * 2.2) ** 0 * (ph * 0.8))) + lift // 2
            bob = int(-14 * math.sin(min(1.0, ph * 1.6) * math.pi / 1.0 * 0.5) + 6 * ph)
        if mode == "crawl":
            hy = 196
            bob = 0
        # soft shadow on the sand
        d = ImageDraw.Draw(img)
        if mode != "swim":
            d.ellipse([180 - 70, 404, 180 + 70, 414], fill=rgba(C["sand1"]))
        paste(img, spr, hx, hy + bob)
        if mode == "swim":                     # jet puffs under the mantle, one set per squeeze
            ph = ((t - 23.0) % 1.3) / 1.3
            if ph < 0.6:
                for k in range(5):
                    yy = 392 + bob + k * 12 + int(ph * 60)
                    r = 3 + k
                    d.ellipse([180 + (k % 2) * 14 - 8 - r, yy - r, 180 + (k % 2) * 14 - 8 + r, yy + r], outline=rgba(C["white"]), fill=rgba(C["sea3"]))
        paste(img, self.front, 0, 0)
        self.drift(img, f)
        self.specks.draw(img, f)
        if bi == 5 and 0 <= bf < 3:
            dx, dy = [(4, -3), (-3, 3), (2, -1)][bf]
            img = img.transform(img.size, Image.AFFINE, (1, 0, -dx, 0, 1, -dy))
        PC.top_shade(img, 135, 0.7)
        cd = int(b.get("cap_delay", 0) * FPS)
        if bf >= cd:
            PC.draw_caption(img, b["caption"], bf - cd)
        self.readout(img, b, bf, f, t)
        if b["t"] > 0:
            PC.flash(img, bf)
        return img
