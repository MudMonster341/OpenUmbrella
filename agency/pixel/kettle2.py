"""kettle2.py - v2 of 'Kettle on a mountain' (pixel_mascot). Hero role: the kettle.

v2 (critic round): the hero performs the climb itself (anticipation, arc, squash on landing, tilt); the ledges stay put in the world and
the camera follows on a spring; frame 0 is a beach at sea level; the payoff is a hard cut to a close-up (pouring, a cup of pale tea, a
cut-open boiled egg); then the kettle hops back down while the readout counts back to 100 C, ending on the beach (a loop to frame 1).
60 fps, all timings in seconds.
"""
import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from pixel_engine import *
import common2 as K2
from common2 import FPS

HERE = Path(__file__).resolve().parent
STEP_X, STEP_Y, X0, LY0 = 240, 175, 60, 1410
WWD, WHD = X0 + STEP_X * 5 + 360, 1700
ALT = [0, 1, 2, 5, 8.8]
TEMP = [100, 97, 93, 83, 70]


def lx(k): return X0 + STEP_X * k
def ly(k): return LY0 - STEP_Y * k
def stand(k): return (lx(k) + 120, ly(k))


# ------------------------------------------------------------------------------------------------ world
def boulder(dr, x, y, r, col=None):
    col = col or C["rock2"]
    dr.ellipse([x - r, y - r * 0.8, x + r, y + r * 0.35], fill=rgba(col), outline=rgba(C["ink"]))
    dr.chord([x - r + 2, y - r * 0.8 + 2, x + r - 4, y + 2], 190, 290, fill=rgba(C["rock3"]))
    dr.line([(x + r * 0.2, y - r * 0.4), (x + r * 0.5, y + r * 0.1)], fill=rgba(C["rock0"]))
    dr.line([(x - r * 0.3, y), (x + r * 0.1, y + r * 0.2)], fill=rgba(C["rock0"]))
    dr.arc([x - r + 3, y - r * 0.2, x + r - 3, y + r * 0.3], 20, 160, fill=rgba(C["rock1"]))


def shrub(dr, x, y, r, flowers=True):
    for dx, dy, rr in ((-r * 0.6, 0, r * 0.7), (r * 0.6, 0, r * 0.7), (0, -r * 0.5, r * 0.8)):
        dr.ellipse([x + dx - rr, y + dy - rr, x + dx + rr, y + dy + rr], fill=rgba(C["green1"]), outline=rgba(C["green0"]))
    dr.arc([x - r * 0.5, y - r * 1.2, x + r * 0.5, y - r * 0.1], 200, 300, fill=rgba(C["green2"]), width=2)
    if flowers:
        for dx, dy in ((-r * 0.5, -r * 0.2), (r * 0.4, -r * 0.6), (0, -r * 0.9)):
            dr.point((x + dx, y + dy), rgba(C["pink"]))
            dr.point((x + dx + 1, y + dy), rgba(C["yellow"]))


def crystal(dr, x, y, h):
    for dx, hh, col in ((-6, h * 0.7, C["ice2"]), (0, h, C["ice"]), (6, h * 0.6, C["ice2"])):
        dr.polygon([(x + dx - 3, y), (x + dx, y - hh), (x + dx + 3, y)], fill=rgba(col), outline=rgba(C["rock1"]))
        dr.line([(x + dx - 1, y - 2), (x + dx, y - hh + 3)], fill=rgba(C["snow"]))


def pickaxe(dr, x, y):
    dr.line([(x, y), (x + 6, y - 22)], fill=rgba(C["earth3"]), width=3)
    dr.arc([x - 8, y - 32, x + 20, y - 14], 200, 340, fill=rgba(C["rock3"]), width=3)


def rope_pegs(dr, x, y, n=3):
    for i in range(n):
        px = x + i * 22
        dr.rectangle([px, y, px + 2, y + 9], fill=rgba(C["rock4"]), outline=rgba(C["ink"]))
    for i in range(n - 1):
        x1, x2 = x + i * 22 + 1, x + (i + 1) * 22 + 1
        pts = [(x1 + (x2 - x1) * s / 8, y + 3 + 6 * math.sin(s / 8 * math.pi)) for s in range(9)]
        dr.line(pts, fill=rgba(C["orange"]), width=1)


def plank_sign(dr, x, y):
    dr.rectangle([x, y - 26, x + 3, y], fill=rgba(C["earth2"]), outline=rgba(C["ink"]))
    dr.rectangle([x - 12, y - 34, x + 15, y - 22], fill=rgba(C["earth3"]), outline=rgba(C["ink"]))
    dr.line([(x - 9, y - 30), (x + 12, y - 30)], fill=rgba(C["earth1"]))
    dr.line([(x - 9, y - 26), (x + 6, y - 26)], fill=rgba(C["earth1"]))


def cairn(dr, x, y):
    for i, (w, h) in enumerate(((13, 7), (10, 6), (7, 5), (4, 4))):
        yy = y - sum(hh * 1.6 for _, hh in ((13, 7), (10, 6), (7, 5), (4, 4))[:i])
        dr.ellipse([x - w, yy - h * 1.6, x + w, yy], fill=rgba([C["rock2"], C["rock3"], C["rock2"], C["rock3"]][i]), outline=rgba(C["ink"]))


def palm(dr, x, y):
    pts = [(x, y), (x + 4, y - 24), (x + 12, y - 46), (x + 14, y - 62)]
    for i in range(len(pts) - 1):
        dr.line([pts[i], pts[i + 1]], fill=rgba(C["earth2"]), width=7 - i)
    for a in (-170, -140, -105, -75, -40, -10):
        ex = pts[-1][0] + math.cos(math.radians(a)) * 30; ey = pts[-1][1] + math.sin(math.radians(a)) * 14 + 8 + abs(math.cos(math.radians(a))) * 10
        dr.line([pts[-1], ((pts[-1][0] + ex) / 2, pts[-1][1] - 8 + abs(math.cos(math.radians(a))) * 2), (ex, ey)], fill=rgba(C["green1"]), width=3)
        dr.line([((pts[-1][0] + ex) / 2, pts[-1][1] - 8), (ex, ey)], fill=rgba(C["green2"]), width=1)
    dr.ellipse([pts[-1][0] - 4, pts[-1][1] - 2, pts[-1][0] + 4, pts[-1][1] + 5], fill=rgba(C["earth1"]), outline=rgba(C["ink"]))


def pine(dr, x, y, h, snowy=False):
    dr.rectangle([x - 2, y - 8, x + 2, y + 2], fill=rgba(C["earth1"]), outline=rgba(C["ink"]))
    for t in range(3):
        ty = y - 6 - t * (h // 3.2)
        w = int((h * 0.36) * (1 - t * 0.27)); hh = int(h // 2.6)
        dr.polygon([(x - w, ty), (x + w, ty), (x, ty - hh)], fill=rgba(C["green0"] if t % 2 else C["green1"]), outline=rgba(C["ink"]))
        dr.line([(x - w + 2, ty - 2), (x - 1, ty - hh + 3)], fill=rgba(C["green2"]))
        if snowy:
            dr.line([(x - w // 2, ty - hh // 2), (x + w // 2, ty - hh // 2)], fill=rgba(C["snow"]))


def build_world():
    ys, xs = np.mgrid[0:WHD, 0:WWD]
    warp = (vnoise(8, WHD, 10, 3)[:, 0] * 2 - 1) * 4
    xw = xs + warp[:, None]
    surf = np.full((WHD, WWD), 1700.0)
    for k in range(6):
        surf = np.where(xw >= lx(k), ly(k), surf)
    surf = surf + (vnoise(WWD, 1, 12, 5)[0] - 0.5)[None, :] * 6
    rock = ys >= surf
    d = ys - surf
    zv = np.clip((LY0 - ys) / STEP_Y, -0.5, 4.6)
    n1, n2, n3 = vnoise(WWD, WHD, 5, 11), vnoise(WWD, WHD, 18, 12), vnoise(WWD, WHD, 3, 13)
    strata = 0.5 + 0.5 * np.sin(ys * 0.21 + n2 * 2.0 + xs * 0.004)
    val = 0.22 * n1 + 0.18 * n2 + 0.60 * strata - np.clip(d / 600, 0, 0.18)
    B = bayer(WHD, WWD)
    idx = np.clip(np.floor(val * 3.2 + (B - 0.5) * 0.85 + 0.85), 1, 4).astype(int)
    idx = np.where((np.abs(n3 - 0.5) < 0.012) & (n2 > 0.4), 0, idx)
    zz = zv + (B - 0.5) * 1.0
    rid = (zz > 1.4).astype(int) + (zz > 2.8).astype(int)
    lut = np.array([RAMP_EARTH, RAMP_ROCK, RAMP_ICE], np.uint8)
    out = np.zeros((WHD, WWD, 4), np.uint8)
    out[..., :3] = lut[rid, idx]
    t = 5 + n1 * 6
    cap = rock & (d < t)
    ci = np.where(d < 2, 2, np.where(d < t - 2, 1, 0))
    grass = np.array(RAMP_GREEN, np.uint8)[ci]
    sand = np.array([C["sand1"], C["sand2"], C["sand3"]], np.uint8)[ci]
    snow = np.array([C["ice2"], C["ice"], C["snow"]], np.uint8)[ci]
    snowy = (zz + (n2 - 0.5) * 1.2) > 2.0
    beach = ys > (ly(0) - 40)
    capcol = np.where(beach[..., None], sand, np.where(snowy[..., None], snow, grass))
    out[..., :3] = np.where(cap[..., None], capcol, out[..., :3])
    colh = (np.random.default_rng(21).random(WWD) * 4).astype(int)
    air_t = (~rock) & (d > -4) & (d < 0) & ((-d) <= colh[None, :]) & (np.random.default_rng(22).random(WWD)[None, :] < 0.5) & (~beach)
    tuft = np.where(snowy[..., None], np.array(C["snow"], np.uint8), np.array(C["green2"], np.uint8))
    out[..., :3] = np.where(air_t[..., None], tuft, out[..., :3])
    solid = rock | air_t
    top = rock & ~shift(rock, 2, 0)
    left = rock & ~shift(rock, 0, 2)
    out[..., :3] = np.where((top & ~cap)[..., None], np.array(C["rock4"], np.uint8), out[..., :3])
    out[..., :3] = np.where((left & ~top)[..., None], np.array(C["rock3"], np.uint8), out[..., :3])
    ring = dilate4(solid) & ~solid
    out[..., :3] = np.where(ring[..., None], np.array(C["ink"], np.uint8), out[..., :3])
    out[..., 3] = np.where(solid | ring, 255, 0)
    world = Image.fromarray(out)
    dr = ImageDraw.Draw(world)
    rng = np.random.default_rng(5)
    for k in range(5):
        x0, x1 = lx(k), lx(k + 1)
        sy = ly(k)
        # on the ledge surface
        if k == 0:
            palm(dr, x0 + 205, sy)
            palm(dr, x0 + 20, sy)
            for _ in range(6):
                sx_ = int(rng.integers(x0 + 10, x1 - 10))
                dr.pieslice([sx_ - 5, sy - 8, sx_ + 5, sy + 2], 180, 360, fill=rgba(C["cream"]), outline=rgba(C["ink"]))
            dr.polygon([(x0 + 150, sy), (x0 + 158, sy - 10), (x0 + 166, sy), (x0 + 160, sy - 3)], fill=rgba(C["orange"]), outline=rgba(C["ink"]))
        if k == 1:
            for px in (x0 + 205, x0 + 20):
                pine(dr, px, sy, 54)
            shrub(dr, x0 + 40, sy + 2, 9); shrub(dr, x0 + 195, sy + 2, 8)
        if k == 2:
            pine(dr, x0 + 214, sy, 46, True); pine(dr, x0 + 24, sy, 40, True)
            boulder(dr, x0 + 40, sy + 3, 11); shrub(dr, x0 + 205, sy + 2, 7, False)
        if k == 3:
            crystal(dr, x0 + 35, sy + 2, 24); crystal(dr, x0 + 205, sy + 2, 30); cairn(dr, x0 + 215, sy + 1)
        if k == 4:
            crystal(dr, x0 + 205, sy + 2, 20); boulder(dr, x0 + 215, sy + 3, 10, C["rock3"])
            boulder(dr, x0 + 40, sy + 3, 8, C["rock3"])
        # hand-placed detail on the cliff face under the ledge (the bottom third of the frame)
        for i in range(9):
            bx = int(rng.integers(x0 + 14, x1 - 14)); by = sy + int(rng.integers(34, 168))
            kind = int(rng.integers(0, 6))
            if kind in (0, 1):
                boulder(dr, bx, by, int(rng.integers(7, 15)), [C["rock2"], C["rock1"], C["earth3"]][int(rng.integers(0, 3))])
            elif kind == 2 and k <= 2:
                shrub(dr, bx, by, 6, True)
            elif kind == 2:
                crystal(dr, bx, by, int(rng.integers(12, 22)))
            elif kind == 3:
                pickaxe(dr, bx, by)
            elif kind == 4:
                rope_pegs(dr, bx, by, 3)
            else:
                plank_sign(dr, bx, by)
        # strata ledge-lines and cracks for form
        for _ in range(7):
            cx0 = int(rng.integers(x0 + 6, x1 - 40)); cy0 = sy + int(rng.integers(20, 170))
            pts = [(cx0, cy0)]
            for _s in range(5):
                pts.append((pts[-1][0] + int(rng.integers(5, 12)), pts[-1][1] + int(rng.integers(-4, 5))))
            dr.line(pts, fill=rgba(C["rock0"] if k >= 2 else C["earth0"]), width=1)
            dr.line([(p[0], p[1] - 1) for p in pts], fill=rgba(C["rock3"] if k >= 2 else C["earth4"]), width=1)
    return world


def build_ridge(width, seed, base, amp, colors, snow_line, cell):
    h = 520
    prof = vnoise(width, 1, cell, seed)[0] * 0.65 + vnoise(width, 1, cell // 3 + 2, seed + 1)[0] * 0.35
    top = (base - prof * amp).astype(int)
    ys, xs = np.mgrid[0:h, 0:width]
    m = ys >= top[None, :]
    depth = ys - top[None, :]
    n = vnoise(width, h, 5, seed + 2)
    slope = np.gradient(top.astype(float))
    lit = (slope[None, :] < -0.3).astype(float) * 0.5
    v = 0.5 * n + lit * 0.5 + 0.25 - np.clip(depth / 300, 0, 0.35)
    idx = np.clip(np.floor(v * 3.2 + (bayer(h, width) - 0.5) * 0.9), 0, len(colors) - 1).astype(int)
    out = np.zeros((h, width, 4), np.uint8)
    out[..., :3] = np.array(colors, np.uint8)[idx]
    sn = m & (depth < snow_line * (0.5 + 0.6 * n)) & (top[None, :] < base - amp * 0.35)
    out[..., :3] = np.where(sn[..., None], np.array(C["snow"], np.uint8), out[..., :3])
    out[..., 3] = np.where(m, 255, 0)
    out[dilate4(m) & ~m] = (*C["ink"], 255)
    return Image.fromarray(out)


SKY_STOPS = [C["ink"], C["night0"], C["night1"], C["sea1"], C["sea2"], C["sea3"], C["sea4"], C["cream"]]


class Kettle:
    def __init__(self, path=None):
        import time
        t0 = time.time()
        self.cfg = K2.load(path or HERE / "beats" / "kettle_v2.json")
        self.beats = self.cfg["beats"]
        self.dur = self.cfg["dur"]
        self.nf = int(round(self.dur * FPS))
        self.world = build_world()
        self.far = build_ridge(1000, 31, 400, 105, [C["night1"], C["night2"], C["dusk"], C["mauve"]], 12, 34)
        self.mid = build_ridge(1000, 47, 450, 110, [C["rock0"], C["rock1"], C["rock2"], C["rock3"]], 9, 22)
        rng = np.random.default_rng(9)
        self.stars = [(int(rng.integers(0, W)), int(rng.integers(-300, 330)), float(rng.uniform(0.35, 1.2)), float(rng.uniform(0, 1))) for _ in range(110)]
        self.clouds = [(int(rng.integers(-60, 380)), int(rng.integers(-900, 400)), int(rng.integers(40, 90)), float(rng.random() * 0.5 + 0.3), float(rng.random() * 6 + 2)) for _ in range(14)]
        self.birds = [(float(rng.uniform(0, 5)), int(rng.integers(150, 250)), float(rng.uniform(18, 34))) for _ in range(4)]
        self.blink, self.gaze = K2.Blinker(4, self.dur), K2.Gaze(5, self.dur)
        self.specks = K2.Specks(11, 110, box=(0, 0, W, 420), cols=[C["white"], C["yellow"], C["ice"]])
        self.frost = [(int(rng.integers(-44, 44)), int(rng.integers(-92, -8))) for _ in range(90)]
        # hero timeline and camera (precomputed)
        self.hero = [self.hero_state(i / FPS) for i in range(self.nf)]
        tg = []
        for i in range(self.nf):
            h = self.hero[i]
            t = i / FPS
            fy = 395 if 18.0 <= t < 22.5 else (372 if (t < 3.5 or t >= 30.5) else 350)
            tg.append((h["x"] - 180, h["y"] - fy))
        cam = []
        # two springs: a stiff one in the descent
        w1 = K2.spring_follow(tg, 1 / FPS, 1.5)
        w2 = K2.spring_follow(tg, 1 / FPS, 3.0)
        for i in range(self.nf):
            t = i / FPS
            c = w2[i] if 26.9 <= t < 31.5 else w1[i]
            cam.append((min(max(c[0], 0), WWD - W), min(max(c[1], 0), WHD - H)))
        self.cam = cam
        # steam puffs in world coordinates
        self.puffs, acc = [], 0.0
        for i in range(self.nf):
            t = i / FPS
            if 22.5 <= t < 27.0:
                continue
            temp = self.temp_at(t)
            acc += max(0.0, temp - 62) / 38.0 * 7.5 / FPS
            if acc >= 1:
                acc -= 1
                h = self.hero[i]
                tipx, tipy = self.spout_tip(h)
                self.puffs.append((t, int(rng.integers(0, 1 << 30)), tipx, tipy))
        self.build_time = time.time() - t0

    # ---------------------------------------------------------------- timeline
    def hero_state(self, t):
        B = self.beats
        s = dict(x=stand(0)[0], y=stand(0)[1], sx=1.0, sy=1.0, tilt=0.0, air=False, hidden=False)
        pos = stand(0)

        def put(p, sx=1.0, sy=1.0, tilt=0.0, air=False):
            s.update(x=p[0], y=p[1], sx=sx, sy=sy, tilt=tilt, air=air)
        # climbs
        cur = 0
        for k in range(1, 5):
            tb = B[k]["t"]
            if t < tb:
                break
            cur = k
            a, b = stand(k - 1), stand(k)
            if t < tb + 0.30:
                u = ease((t - tb) / 0.30)
                put(a, 1 + 0.15 * u, 1 - 0.22 * u, -4 * u)
                return s
            if t < tb + 1.05:
                u = clamp01((t - tb - 0.30) / 0.75)
                xf, yf = u ** 2.2, 1 - (1 - u) ** 2.2
                arc = 45 * 4 * u * (1 - u)
                put((a[0] + (b[0] - a[0]) * xf, a[1] + (b[1] - a[1]) * yf - arc), 0.9 + 0.1 * u, 1.18 - 0.14 * u, 14 * (1 - u) - 9 * u, True)
                return s
            if t < tb + 1.35:
                u = clamp01((t - tb - 1.05) / 0.30)
                lam = 1 - u
                sy = 1 - 0.24 * lam ** 1.6 + 0.07 * math.sin(u * math.pi * 2) * lam
                put(b, 1 / max(0.6, sy) ** 0.7, sy, -5 * lam)
                return s
            put(b)
        if t < 22.5:
            return s
        if t < 27.0:
            s["hidden"] = True
            return s
        # descent: four hops down
        for j in range(4):
            t0 = 27.0 + j * 0.8
            a, b = stand(4 - j), stand(3 - j)
            if t < t0:
                put(a)
                return s
            if t < t0 + 0.14:
                u = ease((t - t0) / 0.14)
                put(a, 1 + 0.12 * u, 1 - 0.18 * u, 3 * u)
                return s
            if t < t0 + 0.59:
                u = clamp01((t - t0 - 0.14) / 0.45)
                arc = 34 * math.sin(math.pi * min(1, u * 1.3)) * (1 - u) * 1.3
                put((a[0] + (b[0] - a[0]) * ease(u), a[1] + (b[1] - a[1]) * u ** 1.8 - arc), 0.94, 1.1, -12 * (1 - u) + 6 * u, True)
                return s
            if t < t0 + 0.82:
                u = clamp01((t - t0 - 0.59) / 0.23)
                lam = 1 - u
                sy = 1 - 0.22 * lam ** 1.5 + 0.05 * math.sin(u * math.pi * 2) * lam
                put(b, 1 / max(0.6, sy) ** 0.7, sy, 4 * lam)
                return s
            put(b)
        put(stand(0))
        return s

    def level_at_y(self, y):
        return max(0.0, min(4.0, (LY0 - y) / STEP_Y))

    def temp_at(self, t):
        if 27.2 <= t < 30.4:
            h = self.hero[min(self.nf - 1, int(t * FPS))]
            return float(np.interp(self.level_at_y(h["y"]), [0, 1, 2, 3, 4], TEMP))
        i = K2.beat_at(self.beats, t)
        if t >= 30.4:
            return 100.0
        return float(self.beats[i]["temp"])

    def alt_at(self, t):
        if 27.2 <= t < 30.4:
            h = self.hero[min(self.nf - 1, int(t * FPS))]
            return float(np.interp(self.level_at_y(h["y"]), [0, 1, 2, 3, 4], ALT))
        if t >= 30.4:
            return 0.0
        return float(self.beats[K2.beat_at(self.beats, t)]["alt"])

    def spout_tip(self, h, S=1.0, flip=False):
        dx, dy = -86 * h["sx"] * S, -82 * h["sy"] * S
        if flip:
            dx = -dx
        th = math.radians(h["tilt"])
        return (h["x"] + dx * math.cos(th) - dy * math.sin(th), h["y"] + dx * math.sin(th) + dy * math.cos(th))

    # ---------------------------------------------------------------- sprites
    def kettle_sprite(self, S, expr, closed, gaze, t, temp, frost, sad_rattle=0, tilt_hint=0.0):
        """draw the kettle upright at scale S. returns (sprite, pivot): pivot is the bottom-centre of the body"""
        cx, by = int(165 * S), int(222 * S)
        spr = new(int(330 * S), int(250 * S))

        def P(x, y): return (cx + x * S, by + y * S)

        def spout(dr): stroke(dr, [P(-38, -20), P(-60, -42), P(-76, -64), P(-84, -80)], 12 * S, 6 * S)
        part(spr, spout, C["copper2"], C["copper3"], C["copper1"])
        ImageDraw.Draw(spr).ellipse([P(-90, -86)[0], P(-90, -86)[1], P(-80, -78)[0], P(-80, -78)[1]], fill=rgba(C["ink"]))

        def handle(dr): dr.arc([P(4, -90)[0], P(4, -90)[1], P(76, -20)[0], P(76, -20)[1]], -95, 85, fill=255, width=int(8 * S))
        part(spr, handle, C["copper1"], C["copper2"], C["copper0"], d_hi=2, d_lo=3)

        def body(dr):
            dr.ellipse([P(-56, -98)[0], P(-56, -98)[1], P(56, -2)[0], P(56, -2)[1]], fill=255)
            dr.polygon([P(-46, -30), P(46, -30), P(40, 0), P(-40, 0)], fill=255)
        A = part(spr, body, C["copper2"], C["copper3"], C["copper1"], d_hi=int(3 * S), d_lo=int(6 * S), spec=C["copper4"])
        arr = np.array(spr)
        hot = PCL(temp)
        if hot > 0:
            ramp = np.clip((np.arange(arr.shape[0])[:, None] - (by - 50 * S)) / (30.0 * S), 0, 1) * 0.04 * hot
            gm = A & (bayer(*A.shape) < ramp)
            arr[gm] = (*C["orange"], 255)
        fr = clamp01(frost)
        for k, (fx, fy) in enumerate(self.frost):
            if k < fr * len(self.frost) and (k % 3):
                x, y = int(cx + fx * S), int(by + fy * S)
                if 0 <= y < A.shape[0] - 1 and 0 <= x < A.shape[1] - 1 and A[y, x]:
                    arr[y, x] = (*C["ice"], 255)
                    if k % 5 == 0 and A[y, x + 1]:
                        arr[y, x + 1] = (*C["snow"], 255)
        spr = Image.fromarray(arr)
        rat = -1 if (sad_rattle and int(t * 30) % 2 == 0) else 0

        def lid(dr): dr.pieslice([P(-28, -118)[0], P(-28, -118)[1] + rat, P(28, -78)[0], P(28, -78)[1] + rat], 180, 360, fill=255)
        part(spr, lid, C["copper3"], C["copper4"], C["copper2"], d_hi=2, d_lo=3)

        def knob(dr): dr.ellipse([P(-6, -130)[0], P(-6, -130)[1] + rat, P(6, -116)[0], P(6, -116)[1] + rat], fill=255)
        part(spr, knob, C["yellow"], C["white"], C["orange"], d_hi=2, d_lo=2)
        if frost > 0.6:
            ImageDraw.Draw(spr).pieslice([P(-24, -117)[0], P(-24, -117)[1] + rat, P(24, -94)[0], P(24, -94)[1] + rat], 195, 345, fill=rgba(C["snow"]))
        from pixel_common import face
        fx_, fy_ = P(0, -55)
        face(spr, int(fx_), int(fy_), expr, closed, gaze, eye_dx=17, eye_r=6, scale=1.2 * S)
        return spr, (cx, by)

    # ---------------------------------------------------------------- scene layers
    def sky(self, kf):
        vt = 0.50 - 0.50 * kf / 4.0
        vb = 1.02 - 0.55 * kf / 4.0
        return K2.sky_gradient(max(0.0, vt), vb, SKY_STOPS)

    def draw_sky_objects(self, img, t, kf):
        d = ImageDraw.Draw(img)
        for (x, y0, per, off) in self.stars:
            y = int(y0 + 0.15 * STEP_Y * kf)
            if 0 <= y < 300 and ((t * 1.0 + off * per) % per) > 0.12 and kf > 0.9:
                big = ((t + off * per) % per) < 0.3
                col = rgba(C["white"] if y < 160 else C["ice"])
                d.point((x, y), col)
                if big and y < 220:
                    d.point([(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)], col)
        my = int(-250 + 0.4 * STEP_Y * kf)
        if -30 < my < 600 and kf > 1.5:
            mx = 62
            d.ellipse([mx - 24, my - 24, mx + 24, my + 24], fill=rgba(C["cream"]), outline=rgba(C["ink"]))
            d.ellipse([mx - 16, my - 26, mx + 34, my + 26], fill=rgba(C["night1"]))
            for cx_, cy_, r_ in ((mx - 8, my - 6, 4), (mx - 14, my + 8, 3)):
                d.ellipse([cx_ - r_, cy_ - r_, cx_ + r_, cy_ + r_], fill=rgba(C["sand2"]))
        sy = int(300 + 0.3 * STEP_Y * kf)
        if sy < 700 and kf < 2.2:
            sx = 270
            for r, col in ((46, C["sea4"]), (34, C["cream"])):
                for yy in range(sy - r, sy + r):
                    pass
            m = Image.new("L", (W, H), 0)
            ImageDraw.Draw(m).ellipse([sx - 44, sy - 44, sx + 44, sy + 44], fill=255)
            a = np.array(img); mm = (np.array(m) > 0) & (bayer(H, W) < 0.35)
            a[mm] = (*C["cream"], 255); img.paste(Image.fromarray(a), (0, 0))
            d.ellipse([sx - 24, sy - 24, sx + 24, sy + 24], fill=rgba(C["yellow"]), outline=rgba(C["copper4"]))

    def cloud(self, d, x, y, w, col, shade):
        h = max(6, w // 5)
        for dx, dy, rx, ry in ((0, 0, w // 2, h), (-w // 4, h // 3, w // 3, h * 2 // 3), (w // 4, h // 3, w // 3, h * 2 // 3), (0, h // 2, w // 2 + 6, h // 2)):
            d.ellipse([x + dx - rx, y + dy - ry, x + dx + rx, y + dy + ry], fill=rgba(col))
        d.rectangle([x - w // 2 - 4, y + h // 2 + 1, x + w // 2 + 4, y + h], fill=rgba(shade))

    def clouds_layer(self, t, kf, depth):
        img = new(); d = ImageDraw.Draw(img)
        for (x, y0, w, fac, drift) in self.clouds:
            if (depth == 0) != (fac < 0.55):
                continue
            y = int(y0 + (0.55 + fac * 0.5) * STEP_Y * kf)
            xx = int((x + drift * t) % (W + 160)) - 80
            if -40 < y < 560:
                self.cloud(d, xx, y, w, C["rock4"] if depth == 0 else C["snow"], C["rock3"] if depth == 0 else C["rock4"])
        return img

    def sea(self, img, t, cam):
        hy = 1335 - cam[1]
        if hy > H:
            return
        d = ImageDraw.Draw(img)
        d.rectangle([0, hy, W, H], fill=rgba(C["sea2"]))
        for k in range(0, 80, 8):
            yy = hy + 2 + k
            if yy > H:
                break
            col = C["sea3"] if (k // 8) % 2 == 0 else C["sea1"]
            d.line([(0, yy), (W, yy)], fill=rgba(col))
        for i in range(34):
            r = np.random.default_rng(300 + i)
            yy = int(hy + 4 + r.random() * 70); xx = (r.random() * W + t * (6 + r.random() * 10)) % (W + 20) - 10
            if (int(t * 3 + i) % 3) != 0:
                d.line([(xx, yy), (xx + 5 + r.random() * 6, yy)], fill=rgba(C["sea4"]))
        d.line([(0, hy), (W, hy)], fill=rgba(C["sea4"]))

    def snow(self, img, t, kf):
        n = int(max(0, kf - 1.2) * 22)
        d = ImageDraw.Draw(img)
        rng = np.random.default_rng(3)
        px = rng.random(max(n, 1) * 2) * W; py = rng.random(max(n, 1) * 2) * H; sp = rng.random(max(n, 1) * 2) * 1.2 + 0.8; ph = rng.random(max(n, 1) * 2) * 6.28
        f30 = t * 30
        for i in range(n):
            x = (px[i] - f30 * 0.6 * sp[i] + math.sin(f30 * 0.05 + ph[i]) * 6) % W
            y = (py[i] + f30 * 1.2 * sp[i]) % 440
            col = rgba(C["white"] if sp[i] > 1.4 else C["ice"])
            d.point((int(x), int(y)), col)
            if sp[i] > 1.7:
                d.point((int(x) + 1, int(y)), col)

    def steam(self, img, t, cam):
        d = ImageDraw.Draw(img)
        for (t0, sd, wx, wy) in self.puffs:
            age = t - t0
            if age < 0 or age > 1.3:
                continue
            r = np.random.default_rng(sd)
            vx = -(0.35 + r.random() * 0.4) * 30
            x = wx - cam[0] + vx * age + math.sin(age * 7.5 + r.random() * 6) * 3
            y = wy - cam[1] - 51 * age + 11 * age * age
            rad = 3 + age * 4.2
            col = C["white"] if age < 0.7 else (C["ice"] if age < 1.05 else C["rock3"])
            x, y = int(x), int(y)
            if age < 1.1:
                d.ellipse([x - rad, y - rad, x + rad, y + rad], fill=rgba(col))
                d.arc([x - rad, y - rad, x + rad, y + rad], 200, 300, fill=rgba(C["snow"]))
            else:
                for k in range(5):
                    d.point((int(x + math.cos(k * 1.3) * rad), int(y + math.sin(k * 2.1) * rad)), rgba(col))

    # ---------------------------------------------------------------- readout
    def readout(self, img, t, age):
        x, y, w, h = 30, 446, 260, 62
        K2.panel(img, x, y, w, h, C["yellow"])
        d = ImageDraw.Draw(img)
        temp, alt = self.temp_at(t), self.alt_at(t)
        tcol = C["orange"] if temp >= 95 else (C["yellow"] if temp >= 88 else (C["ice"] if temp >= 78 else C["ice2"]))
        if abs(alt - round(alt)) < 0.05 and alt < 8:
            a_s = f"{int(round(alt))}KM"
        else:
            a_s = f"{alt:.1f}KM"
        K2.icon(img, K2.ICON_MOUNTAIN, x + 10, y + 14, C["ice"], 2, C["white"])
        spr = new(96, 24); text(spr, a_s, 0, 2, 3, C["white"], outline=C["ink"])
        sp = K2.pop(spr, age)
        paste(img, sp, x + 36, y + 10 - (sp.size[1] - 24) // 2)
        d.line([(x + 128, y + 7), (x + 128, y + 37)], fill=rgba(C["night2"]))
        K2.icon(img, K2.ICON_THERMO, x + 138, y + 9, tcol, 2, C["white"])
        spr = new(96, 24); text(spr, f"{int(round(temp))}°C", 0, 2, 3, tcol, outline=C["ink"])
        sp = K2.pop(spr, age)
        paste(img, sp, x + 158, y + 10 - (sp.size[1] - 24) // 2)
        bx0, bx1, by = x + 12, x + w - 12, y + 46
        d.rectangle([bx0, by, bx1, by + 6], fill=rgba(C["ink"]), outline=rgba(C["rock2"]))
        frac = clamp01((temp - 60) / 40.0)
        fx = bx0 + 1 + int((bx1 - bx0 - 2) * frac)
        d.rectangle([bx0 + 1, by + 1, fx, by + 5], fill=rgba(tcol))
        sh = int((t * 46) % max(8, (fx - bx0))) + bx0
        d.line([(sh, by + 2), (min(fx, sh + 7), by + 2)], fill=rgba(C["white"]))     # a travelling glint: the readout is never still
        for k in range(1, 4):
            d.point((bx0 + (bx1 - bx0) * k // 4, by - 1), rgba(C["rock3"]))

    # ---------------------------------------------------------------- scenes
    def world_scene(self, i, t):
        cam = self.cam[i]
        kf = (1060 - cam[1]) / STEP_Y
        img = self.sky(max(0.0, kf))
        self.draw_sky_objects(img, t, kf)
        paste(img, self.far, int(-60 - cam[0] * 0.06), int(0.28 * STEP_Y * kf) - 120)
        paste(img, self.clouds_layer(t, kf, 0), 0, 0)
        paste(img, self.mid, int(-300 - cam[0] * 0.12), int(0.52 * STEP_Y * kf) - 90)
        paste(img, self.clouds_layer(t, kf, 1), 0, 0)
        self.sea(img, t, cam)
        d = ImageDraw.Draw(img)
        if kf < 0.7:                                                   # gulls over the water
            for (t0, y, sp) in self.birds:
                bx = (t0 * 40 + t * sp) % (W + 60) - 30
                fl = int(t * 5 + t0) % 2
                d.line([(bx - 5, y + (3 if fl else -2)), (bx, y), (bx + 5, y + (3 if fl else -2))], fill=rgba(C["white"]))
        cx, cy = int(round(cam[0])), int(round(cam[1]))
        paste(img, self.world.crop((cx, cy, cx + W, cy + H)), 0, 0)
        # summit flag
        px, py = stand(4)[0] - 85 - cx, ly(4) - cy
        if -40 < px < 400 and -100 < py < 700:
            d.line([(px, py), (px, py - 70)], fill=rgba(C["rock4"]), width=2)
            d.line([(px - 1, py), (px - 1, py - 70)], fill=rgba(C["ink"]))
            for s in range(0, 22, 2):
                fl = int(math.sin(t * 9 + s * 0.35) * 3)
                d.line([(px + s, py - 68 + fl), (px + s, py - 54 + fl + s // 6)], fill=rgba(C["red"] if (s // 6) % 2 == 0 else C["yellow"]))
        h = self.hero[i]
        sx_, sy_ = h["x"] - cam[0], h["y"] - cam[1]
        if not h["air"]:
            sw = 100
            d.ellipse([sx_ - sw // 2, sy_ - 2, sx_ + sw // 2, sy_ + 3], fill=rgba(C["earth0"]))
        else:       # shadow on the ledge below the jump, shrinking with height
            lvl = int(min(4, max(0, round(self.level_at_y(h["y"])))))
        bi = K2.beat_at(self.beats, t)
        b = self.beats[bi]
        temp = self.temp_at(t)
        frost = clamp01((self.level_at_y(h["y"]) - 1.7) / 2.3)
        expr = b["expr"]
        if h["air"]:
            expr = "shocked" if t > 27 else "determined"
        spr, piv = self.kettle_sprite(1.0, expr, self.blink.closed(t), self.gaze.at(t), t, temp, frost, sad_rattle=temp >= 74)
        spr2, xy = K2.transform_hero(spr, (sx_, sy_), piv, h["sx"], h["sy"], h["tilt"])
        paste(img, spr2, *xy)
        self.steam(img, t, cam)
        self.snow(img, t, kf)
        return img

    def payoff_scene(self, t):
        age = t - 22.5
        kf = 3.4
        img = self.sky(kf)
        self.draw_sky_objects(img, t, kf)
        paste(img, self.far, -60, int(0.28 * STEP_Y * kf) - 150)
        paste(img, self.mid, -300, int(0.52 * STEP_Y * kf) - 130)
        d = ImageDraw.Draw(img)
        # bokeh
        a = np.array(img)
        for (bx, by, br) in ((60, 220, 34), (300, 250, 26), (210, 190, 18), (110, 300, 22)):
            yy, xx = np.ogrid[:H, :W]
            m = ((xx - bx) ** 2 + (yy - by) ** 2 < br * br) & (bayer(H, W) < 0.28)
            a[m] = (*C["night2"], 255)
        img.paste(Image.fromarray(a), (0, 0))
        d = ImageDraw.Draw(img)
        # the rock table
        d.polygon([(-10, 408), (370, 408), (370, 650), (-10, 650)], fill=rgba(C["rock1"]), outline=rgba(C["ink"]))
        d.polygon([(-10, 408), (370, 408), (370, 428), (-10, 428)], fill=rgba(C["rock3"]), outline=rgba(C["ink"]))
        d.line([(0, 410), (360, 410)], fill=rgba(C["rock4"]))
        for (x1, y1, x2, y2) in ((20, 450, 60, 480), (130, 470, 150, 520), (240, 440, 300, 470), (300, 500, 340, 560), (60, 540, 110, 580)):
            d.line([(x1, y1), (x2, y2)], fill=rgba(C["rock0"]), width=2)
        for (bx, by, r) in ((40, 600, 16), (150, 585, 12), (290, 610, 18), (330, 470, 9)):
            boulder(d, bx, by, r)
        shrub(d, 20, 540, 9, False)
        crystal(d, 330, 440, 20)
        pickaxe(d, 250, 575); rope_pegs(d, 40, 480, 4); plank_sign(d, 190, 620); crystal(d, 300, 590, 18); cairn(d, 330, 640)
        # kettle, mirrored, pouring
        h = dict(x=78, y=408, sx=1.0, sy=1.0, tilt=16 + 2 * math.sin(age * 2), air=False)
        spr, piv = self.kettle_sprite(1.3, "sad", self.blink.closed(t), self.gaze.at(t), t, 70, 0.9)
        spr2, xy = K2.transform_hero(spr, (h["x"], h["y"]), piv, 1.0, 1.0, h["tilt"], flip=True)
        paste(img, spr2, *xy)
        tip = self.spout_tip(dict(x=h["x"], y=h["y"], sx=1.3, sy=1.3, tilt=h["tilt"]), 1.0, flip=True)
        tipx, tipy = tip[0], tip[1]
        # stream into the cup: dashes flowing along an arc
        cupx, cuptop = 222, 366
        for k in range(14):
            s = ((k / 14.0) + age * 1.8) % 1.0
            sx = tipx + (cupx - tipx) * s
            sy = tipy + (cuptop - tipy) * (s * s) + 8 * math.sin(s * 3.14) * 0
            d.rectangle([sx - 1, sy, sx + 1, sy + 4], fill=rgba(C["sea4"]))
        # cup with pale tea
        cup = new(90, 80); cd = ImageDraw.Draw(cup)
        part(cup, lambda dr: dr.polygon([(12, 22), (74, 22), (66, 70), (20, 70)], fill=255), C["white"], C["snow"], C["rock3"])
        part(cup, lambda dr: dr.arc([62, 28, 86, 58], -90, 90, fill=255, width=5), C["white"], C["snow"], C["rock3"], outline=True)
        cd.ellipse([12, 16, 74, 30], fill=rgba(C["sand3"]), outline=rgba(C["ink"]))
        rip = int((age * 8) % 4)
        cd.arc([30 - rip, 19, 56 + rip, 27], 0, 360, fill=rgba(C["cream"]))
        cd.line([(70, 24), (82, 10)], fill=rgba(C["rock4"]))      # tea bag string
        cd.rectangle([80, 6, 88, 14], fill=rgba(C["sand2"]), outline=rgba(C["ink"]))
        paste(img, cup, cupx - 43, 408 - 70 + 0)
        # two thin wisps only: weak steam
        for k in range(2):
            ph = (age * 0.8 + k * 0.5) % 1.0
            wx = cupx - 8 + k * 18 + math.sin(ph * 9 + k) * 2
            wy = 346 - ph * 24
            if ph < 0.9:
                d.point([(wx, wy), (wx, wy - 1)], rgba(C["rock4"]))
        # cut-open boiled egg in an egg cup, runny yolk
        ex, ey = 292, 408
        d.polygon([(ex - 14, ey), (ex + 14, ey), (ex + 10, ey - 18), (ex - 10, ey - 18)], fill=rgba(C["yellow"]), outline=rgba(C["ink"]))
        d.line([(ex - 11, ey - 14), (ex + 11, ey - 14)], fill=rgba(C["orange"]))
        d.ellipse([ex - 17, ey - 46, ex + 17, ey - 12], fill=rgba(C["white"]), outline=rgba(C["ink"]))
        d.chord([ex - 14, ey - 44, ex + 4, ey - 24], 190, 290, fill=rgba(C["snow"]))
        d.ellipse([ex - 15, ey - 52, ex + 15, ey - 38], fill=rgba(C["white"]), outline=rgba(C["ink"]))     # the cut face
        d.ellipse([ex - 10, ey - 50, ex + 10, ey - 41], fill=rgba(C["orange"]), outline=rgba(C["copper1"]))
        d.ellipse([ex - 6, ey - 49, ex - 1, ey - 46], fill=rgba(C["yellow"]))
        ph = (age % 3.0) / 3.0
        drip = 3 + int(14 * min(1, ph * 1.4))
        d.rectangle([ex + 5, ey - 43, ex + 8, ey - 43 + drip], fill=rgba(C["orange"]))
        d.ellipse([ex + 4, ey - 43 + drip - 1, ex + 9, ey - 43 + drip + 3], fill=rgba(C["orange"]))
        if ph > 0.75:
            fy = ey - 30 + (ph - 0.75) * 120
            d.ellipse([ex + 5, fy, ex + 8, fy + 3], fill=rgba(C["yellow"]))
        self.snow(img, t, 3.0)
        return img

    # ---------------------------------------------------------------- frame
    def frame(self, i):
        t = i / FPS
        if 22.5 <= t < 27.0:
            img = self.payoff_scene(t)
        else:
            img = self.world_scene(i, t)
        self.specks.draw(img, t)
        bi = K2.beat_at(self.beats, t)
        b = self.beats[bi]
        age = t - b["event"]
        K2.caption_band(img)
        # before a climb lands the old caption is already gone: blank between the beat start and the event
        nxt = self.beats[bi + 1] if bi + 1 < len(self.beats) else None
        blank = nxt is not None and t >= nxt["t"] and t < nxt["event"]
        if not blank:
            K2.caption(img, b["caption"], age if bi > 0 else 99)
        self.readout(img, t, age if bi > 0 else 99)
        if b["big"] and bi > 0:
            K2.soft_flash(img, age)
        return img

    # ---------------------------------------------------------------- sound cues
    def cues(self):
        c = []
        for b in self.beats:
            if b["event"] > 0:
                c.append((b["event"], "tick", {}))
            c.append((b["event"], "blip", {}))
        for k in range(1, 5):
            tb = self.beats[k]["t"]
            c += [(tb + 0.05, "creak", {}), (tb + 0.30, "whoosh", {"d": 0.7}), (tb + 1.05, "thump", {"f": 120}), (tb + 1.05, "tinkle", {})]
        for j in range(4):
            t0 = 27.0 + j * 0.8
            c += [(t0 + 0.14, "whoosh", {"d": 0.4}), (t0 + 0.59, "thump", {"f": 140 - 10 * j})]
        c += [(22.5, "hit", {}), (22.5, "crash", {}), (22.95, "wah", {})]
        for k in range(8):
            c.append((23.3 + k * 0.5, "pour", {}))
        c += [(0.1, "whistle", {"f": 1750, "d": 0.5})]
        for k in range(1, 5):
            c.append((self.beats[k]["event"] + 0.2, "whistle", {"f": 1000 + (self.beats[k]["temp"] - 60) * 18, "d": 0.35}))
        c += [(31.0, "ask", {})]
        for t in np.arange(0.0, 22.5, 0.11):
            temp = self.temp_at(t)
            if np.random.default_rng(int(t * 100)).random() < (temp - 60) / 55:
                c.append((float(t), "bubble", {"s": int(t * 10) % 9}))
        return c


def PCL(temp):
    return clamp01((temp - 88) / 12.0)
