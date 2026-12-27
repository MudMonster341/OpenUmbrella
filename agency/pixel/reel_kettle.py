"""reel_kettle.py - 'Kettle on a mountain' in the pixel_mascot style. Hero role: the kettle (a copper kettle with a face)."""
import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from pixel_engine import *
import pixel_common as PC
from pixel_common import MOTION, FPS

HERE = Path(__file__).resolve().parent
LEVEL_Y, STEP_X, STEP_Y = 1410, 220, 260       # world geometry: ledge k sits at y = 1410 - 260 k, starts at x = 70 + 220 k
WWD, WHD = 1240, 1700
HERO_X, LEDGE_Y = 180, 350


def build_world():
    """the mountain: a staircase of ledges, rock strata dithered through three ramps (earth -> rock -> ice), grass to snow caps"""
    ys, xs = np.mgrid[0:WHD, 0:WWD]
    warp = (vnoise(8, WHD, 10, 3)[:, 0] * 2 - 1) * 5
    xw = xs + warp[:, None]
    ledge_x = [70 + STEP_X * k for k in range(5)] + [1170]
    ledge_y = [LEVEL_Y - STEP_Y * k for k in range(6)]
    surf = np.full((WHD, WWD), 1670.0)
    for k in range(6):
        surf = np.where(xw >= ledge_x[k], ledge_y[k], surf)
    surf = surf + (vnoise(WWD, 1, 12, 5)[0] - 0.5)[None, :] * 7
    rock = ys >= surf
    d = ys - surf
    zv = np.clip((LEVEL_Y - ys) / STEP_Y, -0.5, 4.6)
    n1, n2, n3 = vnoise(WWD, WHD, 4, 11), vnoise(WWD, WHD, 14, 12), vnoise(WWD, WHD, 3, 13)
    strata = 0.5 + 0.5 * np.sin(ys * 0.13 + n2 * 7)
    val = 0.30 * n1 + 0.22 * n2 + 0.48 * strata - np.clip(d / 500, 0, 0.2)
    B = bayer(WHD, WWD)
    idx = np.clip(np.floor(val * 3.4 + (B - 0.5) * 0.9 + 0.75), 1, 4).astype(int)
    crack = (np.abs(n3 - 0.5) < 0.013) & (n2 > 0.4)
    idx = np.where(crack, 0, idx)
    zz = zv + (B - 0.5) * 1.1
    rid = (zz > 1.4).astype(int) + (zz > 2.8).astype(int)
    lut = np.array([RAMP_EARTH, RAMP_ROCK, RAMP_ICE], np.uint8)
    rgb = lut[rid, idx]
    out = np.zeros((WHD, WWD, 4), np.uint8)
    out[..., :3] = rgb
    # surface cap: grass low, patchy snow mid, snow high
    t = 5 + n1 * 6
    cap = rock & (d < t)
    grass = np.array([C["green0"], C["green1"], C["green2"]], np.uint8)
    snow = np.array([C["ice2"], C["ice"], C["snow"]], np.uint8)
    ci = np.where(d < 2, 2, np.where(d < t - 2, 1, 0))
    gcol, scol = grass[ci], snow[ci]
    snowy = (zz + (n2 - 0.5) * 1.2) > 2.0
    capcol = np.where(snowy[..., None], scol, gcol)
    out[..., :3] = np.where(cap[..., None], capcol, out[..., :3])
    # tufts / drifts above the surface
    colh = (np.random.default_rng(21).random(WWD) * 4).astype(int)
    air_t = (~rock) & (d > -4) & (d < 0) & ((-d) <= colh[None, :]) & (np.random.default_rng(22).random(WWD)[None, :] < 0.5)
    tuft_col = np.where(snowy[..., None], np.array(C["snow"], np.uint8), np.array(C["green2"], np.uint8))
    out[..., :3] = np.where(air_t[..., None], tuft_col, out[..., :3])
    solid = rock | air_t
    # rim light on top and left faces, ink outline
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
    # boulders and pebbles on each ledge, pines on the low ledges, flowers on the lowest
    for k in range(5):
        x0, x1 = ledge_x[k], ledge_x[k + 1] if k < 4 else ledge_x[5]
        sy = ledge_y[k]
        for _ in range(7):
            bx = int(rng.integers(x0 + 6, min(x1, WWD) - 8)); bw = int(rng.integers(5, 14)); bh = int(bw * 0.7)
            col = [C["rock2"], C["rock1"], C["rock3"]][int(rng.integers(0, 3))]
            dr.ellipse([bx - bw, sy - bh + 3, bx + bw, sy + 4], fill=rgba(col), outline=rgba(C["ink"]))
            dr.line([(bx - bw + 3, sy - bh + 6), (bx - 2, sy - bh + 4)], fill=rgba(C["rock4"]))
        if k <= 1:
            for _ in range(16):
                fx = int(rng.integers(x0 + 4, min(x1, WWD) - 4)); fy = sy + int(rng.integers(-2, 1))
                dr.point([(fx, fy - 2), (fx, fy - 3), (fx + 1, fy - 2), (fx - 1, fy - 2)], rgba([C["pink"], C["yellow"], C["white"]][int(rng.integers(0, 3))]))
        if k <= 2:
            for px in (x0 + 205, x0 + 178, x0 + 235):
                if px < x1 + 10:
                    _pine(dr, px, sy, 52 - 10 * k + int(rng.integers(-4, 5)), snowy=k == 2)
    return world


def _pine(dr, x, y, h, snowy=False):
    dr.rectangle([x - 2, y - 8, x + 2, y + 2], fill=rgba(C["earth1"]), outline=rgba(C["ink"]))
    tiers = 3
    for t in range(tiers):
        ty = y - 6 - t * (h // 3.2)
        w = int((h * 0.36) * (1 - t * 0.27))
        hh = int(h // 2.6)
        dr.polygon([(x - w, ty), (x + w, ty), (x, ty - hh)], fill=rgba(C["green0"] if t % 2 else C["green1"]), outline=rgba(C["ink"]))
        dr.line([(x - w + 2, ty - 2), (x - 1, ty - hh + 3)], fill=rgba(C["green2"]))
        if snowy:
            dr.line([(x - w // 2, ty - hh // 2), (x + w // 2, ty - hh // 2)], fill=rgba(C["snow"]))


def build_ridge(width, seed, base, amp, colors, snow_line=None, cell=14):
    """a mountain ridge silhouette with dithered shading, RGBA (width x 520)"""
    rng = np.random.default_rng(seed)
    h = 520
    prof = vnoise(width, 1, cell, seed)[0] * 0.6 + vnoise(width, 1, cell // 3 + 2, seed + 1)[0] * 0.4
    top = (base - prof * amp).astype(int)
    ys, xs = np.mgrid[0:h, 0:width]
    m = ys >= top[None, :]
    depth = (ys - top[None, :])
    n = vnoise(width, h, 5, seed + 2)
    # light from the left: slope facing left lighter
    slope = np.gradient(top.astype(float))
    lit = (slope[None, :] < -0.3).astype(float) * 0.5
    v = 0.5 * n + lit * 0.5 + 0.25 - np.clip(depth / 300, 0, 0.35)
    idx = np.clip(np.floor(v * 3.2 + (bayer(h, width) - 0.5) * 0.9), 0, len(colors) - 1).astype(int)
    lut = np.array(colors, np.uint8)
    out = np.zeros((h, width, 4), np.uint8)
    out[..., :3] = lut[idx]
    if snow_line is not None:
        sn = m & (depth < snow_line * (0.5 + 0.6 * n)) & (top[None, :] < base - amp * 0.35)
        out[..., :3] = np.where(sn[..., None], np.array(C["snow"], np.uint8), out[..., :3])
    out[..., 3] = np.where(m, 255, 0)
    ring = dilate4(m) & ~m
    out[ring] = (*C["ink"], 255)
    return Image.fromarray(out)


class Kettle:
    def __init__(self, beats_path=None):
        import time
        self.cfg = PC.load_beats(beats_path or HERE / "beats" / "kettle.json")
        self.beats = self.cfg["beats"]
        self.dur = self.cfg["dur"]
        self.nf = int(round(self.dur * FPS))
        t0 = time.time()
        self.world = build_world()
        self.far = build_ridge(1000, 31, 400, 105, [C["night1"], C["night2"], C["dusk"], C["mauve"]], snow_line=12, cell=34)
        self.mid = build_ridge(1000, 47, 450, 110, [C["rock0"], C["rock1"], C["rock2"], C["rock3"]], snow_line=9, cell=22)
        rng = np.random.default_rng(9)
        self.stars = [(int(rng.integers(0, W)), int(rng.integers(-300, 330)), int(rng.integers(20, 70)), int(rng.integers(0, 70))) for _ in range(110)]
        self.clouds = [(int(rng.integers(-60, 380)), int(rng.integers(-900, 400)), int(rng.integers(40, 90)), float(rng.random() * 0.5 + 0.3), float(rng.random() * 0.12 + 0.03)) for _ in range(14)]
        self.blink = PC.Blinker(4, self.nf)
        self.gaze = PC.Gaze(5, self.nf)
        self.specks = PC.Specks(11, 120, box=(0, 0, W, 420), cols=[C["white"], C["yellow"], C["ice"]])
        self.frost = [(int(rng.integers(60, 240)), int(rng.integers(90, 205))) for _ in range(90)]
        self.build_time = time.time() - t0
        # steam schedule from the temperature at each frame
        self.puffs, acc = [], 0.0
        for f in range(self.nf):
            temp = self.temp_at(f / FPS)
            acc += max(0.0, (temp - 62)) / 38.0 / 4.0       # 1 puff / 4 frames at 100 C, 1 / 12 at ~70 C
            if acc >= 1:
                acc -= 1
                self.puffs.append((f, int(rng.integers(0, 1 << 30))))

    # ---- state
    def temp_at(self, t):
        i = PC.beat_index(self.beats, t)
        return self.beats[i]["temp"]

    def kf_at(self, t):
        i = PC.beat_index(self.beats, t)
        b = self.beats[i]
        lp = self.beats[i - 1]["level"] if i > 0 else b["level"]
        bf = (t - b["t"]) * FPS
        u = PC.clamp01(bf / (MOTION["move_frames"] + 6))
        return lp + (b["level"] - lp) * ease(ease(u) * 0.35 + u * 0.65), u, (b["level"] != lp)

    # ---- layers
    def sky(self, f, kf):
        shift_amt = 0.95 - 0.38 * kf / 4
        v0, v1 = 0.0, shift_amt
        stops = [C["ink"], C["night0"], C["night1"], C["night2"], C["dusk"], C["mauve"], C["copper2"], C["copper3"]]
        g = dither_gradient(H, W, stops, 0.0, 1.0, gamma=1.0)
        # compress: sample gradient with the altitude-dependent end
        rows = np.linspace(0, 1, H) ** 1.35 * shift_amt
        n = len(stops)
        idx = np.clip(np.floor(rows[:, None] * (n - 1) + bayer(H, W) - 0.0).astype(int), 0, n - 1)
        a = np.array(stops, np.uint8)[idx]
        img = Image.fromarray(np.dstack([a, np.full((H, W), 255, np.uint8)]), "RGBA")
        d = ImageDraw.Draw(img)
        for (x, y0, per, off) in self.stars:
            y = int(y0 + 0.15 * STEP_Y * kf)
            if 0 <= y < 330 and ((f + off) % per) > 3:
                big = (f + off) % per < 8
                col = rgba(C["white"] if y < 160 else C["ice"])
                d.point((x, y), col)
                if big and y < 220:
                    d.point([(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)], col)
        # moon (comes into view as we climb) and low sun
        my = int(-250 + 0.4 * STEP_Y * kf)
        mx = 62
        if -30 < my < 600:
            d.ellipse([mx - 24, my - 24, mx + 24, my + 24], fill=rgba(C["cream"]), outline=rgba(C["ink"]))
            d.ellipse([mx - 24 + 8, my - 24 - 2, mx + 24 + 10, my + 24 + 2], fill=rgba(C["night1"]))
            for cx_, cy_, r_ in ((mx - 8, my - 6, 4), (mx - 14, my + 8, 3), (mx + 2, my + 10, 3)):
                d.ellipse([cx_ - r_, cy_ - r_, cx_ + r_, cy_ + r_], fill=rgba(C["sand2"]))
        sy = int(340 + 0.3 * STEP_Y * kf)
        if sy < 700 and kf < 2.6:
            d.ellipse([60 - 22, sy - 22, 60 + 22, sy + 22], fill=rgba(C["copper4"]), outline=rgba(C["copper3"]))
        return img

    def cloud(self, d, x, y, w, col, shade):
        h = max(6, w // 5)
        for dx, dy, rx, ry in ((0, 0, w // 2, h), (-w // 4, h // 3, w // 3, h * 2 // 3), (w // 4, h // 3, w // 3, h * 2 // 3), (0, h // 2, w // 2 + 6, h // 2)):
            d.ellipse([x + dx - rx, y + dy - ry, x + dx + rx, y + dy + ry], fill=rgba(col))
        d.rectangle([x - w // 2 - 4, y + h // 2 + 1, x + w // 2 + 4, y + h], fill=rgba(shade))

    def clouds_layer(self, f, kf, depth):
        img = new()
        d = ImageDraw.Draw(img)
        for (x, y0, w, fac, drift) in self.clouds:
            if (depth == 0) != (fac < 0.55):
                continue
            y = int(y0 + (0.55 + fac * 0.5) * STEP_Y * kf)
            xx = int((x + drift * f) % (W + 160)) - 80
            if -40 < y < 560:
                self.cloud(d, xx, y, w, C["rock4"] if depth == 0 else C["snow"], C["rock3"] if depth == 0 else C["rock4"])
        return img

    def snow(self, img, f, kf):
        n = int(max(0, kf - 1.2) * 22)
        if n <= 0:
            return
        d = ImageDraw.Draw(img)
        rng = np.random.default_rng(3)
        px = rng.random(n * 2) * W; py = rng.random(n * 2) * H; sp = rng.random(n * 2) * 1.2 + 0.8; ph = rng.random(n * 2) * 6.28
        for i in range(n):
            x = (px[i] - f * 0.6 * sp[i] + math.sin(f * 0.05 + ph[i]) * 6) % W
            y = (py[i] + f * 1.2 * sp[i]) % 440
            col = rgba(C["white"] if sp[i] > 1.4 else C["ice"])
            d.point((int(x), int(y)), col)
            if sp[i] > 1.7:
                d.point((int(x) + 1, int(y)), col)

    # ---- hero
    def hero(self, f, t, bi, bf, kf, u, moving):
        b = self.beats[bi]
        spr = new(300, 260)
        temp = self.temp_at(t)
        # rattle: stronger when boiling hard
        rat = 0
        per = 2 if temp >= 95 else (3 if temp >= 85 else 6)
        if temp >= 74 and (f // per) % 2 == 0:
            rat = -1
        # parts, back to front
        def spout(dr):
            stroke(dr, [(104, 180), (84, 160), (68, 138), (58, 120)], 12, 6)
        part(spr, spout, C["copper2"], C["copper3"], C["copper1"])
        ImageDraw.Draw(spr).ellipse([53, 114, 63, 121], fill=rgba(C["ink"]))
        def handle(dr):
            dr.arc([135, 112, 225, 188], -90, 90, fill=255, width=9)
        part(spr, handle, C["copper1"], C["copper2"], C["copper0"], d_hi=2, d_lo=3)
        def foot(dr):
            dr.rounded_rectangle([94, 190, 206, 204], 4, fill=255)
        part(spr, foot, C["copper0"], C["copper1"], C["ink"], d_lo=2)
        def body(dr):
            dr.ellipse([93, 100, 207, 197], fill=255)
            dr.polygon([(97, 168), (203, 168), (199, 196), (101, 196)], fill=255)
        A = part(spr, body, C["copper2"], C["copper3"], C["copper1"], d_hi=3, d_lo=6, spec=C["copper4"])
        arr = np.array(spr)
        band = A.copy(); band[:176] = False; band[181:] = False
        arr[band] = (*C["copper1"], 255)
        for rx in range(108, 198, 15):
            arr[178, rx] = (*C["copper4"], 255)
        # heat-glow dither low on the body when hot
        if temp >= 90:
            gl = A.copy(); gl[:150] = False
            ramp = np.clip((np.arange(260)[:, None] - 150) / 50.0, 0, 1) * 0.25
            gm = gl & (bayer(260, 300) < ramp)
            arr[gm] = (*C["orange"], 255)
        # frost creeping in with altitude
        fr = PC.clamp01((kf - 1.7) / 2.3)
        for k, (fx, fy) in enumerate(self.frost):
            if k < fr * len(self.frost):
                x, y = fx + 50, fy + 55
                if 0 <= y < 260 and 0 <= x < 300 and A[y, x] and (k % 3):
                    arr[y, x] = (*C["ice"], 255)
                    if k % 5 == 0 and A[y, x + 1]:
                        arr[y, x + 1] = (*C["snow"], 255)
        spr = Image.fromarray(arr)
        def lid(dr):
            dr.ellipse([108, 88 + rat, 192, 108 + rat], fill=255)
            dr.pieslice([118, 70 + rat, 182, 104 + rat], 180, 360, fill=255)
        part(spr, lid, C["copper3"], C["copper4"], C["copper2"], d_hi=2, d_lo=3)
        def knob(dr):
            dr.ellipse([141, 58 + rat, 159, 76 + rat], fill=255)
        part(spr, knob, C["yellow"], C["white"], C["orange"], d_hi=2, d_lo=3)
        # snow cap on the lid when high
        if kf > 3.2:
            d = ImageDraw.Draw(spr)
            d.pieslice([122, 68 + rat, 178, 94 + rat], 190, 350, fill=rgba(C["snow"]))
        # face
        PC.face(spr, 150, 141, b["expr"], self.blink.closed(f), self.gaze.at(f), eye_dx=17, eye_r=6, scale=1.2)
        return spr

    def steam(self, img, f):
        d = ImageDraw.Draw(img)
        ox, oy = 30 + 56, 146 + 118          # spout tip on screen
        for (f0, sd) in self.puffs:
            age = f - f0
            if age < 0 or age > 40:
                continue
            r = np.random.default_rng(sd)
            vx = -0.35 - r.random() * 0.4
            x = ox + vx * age + math.sin(age * 0.25 + r.random() * 6) * 3
            y = oy - 1.7 * age + 0.012 * age * age
            rad = 3 + age * 0.14
            col = C["white"] if age < 22 else (C["ice"] if age < 32 else C["rock3"])
            x, y = int(x), int(y)
            if age < 34:
                d.ellipse([x - rad, y - rad, x + rad, y + rad], fill=rgba(col))
                d.arc([x - rad, y - rad, x + rad, y + rad], 200, 300, fill=rgba(C["snow"]))
            else:
                for k in range(5):
                    d.point((int(x + math.cos(k * 1.3) * rad), int(y + math.sin(k * 2.1) * rad)), rgba(col))

    def bubble(self, img, bf):
        """payoff prop: a thought bubble with a pale cup of tea and a soft egg (drawn small: the space above the lid is 60 px)"""
        pop = ease_out_back(PC.clamp01(bf / 7.0))
        if pop <= 0.05:
            return
        spr = new(170, 64)
        d = ImageDraw.Draw(spr)
        d.ellipse([2, 2, 167, 61], fill=rgba(C["snow"]), outline=rgba(C["ink"]))
        d.arc([5, 5, 164, 58], 200, 340, fill=rgba(C["white"]))
        # cup with pale tea
        d.polygon([(34, 22), (80, 22), (74, 50), (40, 50)], fill=rgba(C["white"]), outline=rgba(C["ink"]))
        d.ellipse([34, 17, 80, 28], fill=rgba(C["sand3"]), outline=rgba(C["ink"]))
        d.arc([70, 26, 90, 44], -90, 90, fill=rgba(C["ink"]), width=3)
        d.line([(44, 36), (50, 36)], fill=rgba(C["ice"]))
        # soft egg: white, wobbling yolk, a drip
        d.ellipse([96, 20, 150, 50], fill=rgba(C["white"]), outline=rgba(C["ink"]))
        d.ellipse([111, 24, 135, 44], fill=rgba(C["orange"]), outline=rgba(C["ink"]))
        d.rectangle([114, 28, 118, 31], fill=rgba(C["yellow"]))
        d.rectangle([127, 43, 130, 52], fill=rgba(C["orange"]))
        w, h = spr.size
        sp = spr.resize((max(1, int(w * pop)), max(1, int(h * pop))), Image.NEAREST)
        paste(img, sp, 180 - sp.size[0] // 2, 202 - sp.size[1])

    # ---- readout
    def readout(self, img, b, bf, f):
        x, y, w, h = 30, 446, 260, 62
        PC.panel(img, x, y, w, h, border=C["yellow"])
        d = ImageDraw.Draw(img)
        text(img, "ALTITUDE", x + 12, y + 6, 1, C["ice"])
        text(img, b.get("label2", "WATER BOILS AT"), x + 138, y + 6, 1, C["ice"])
        d.line([(x + 128, y + 6), (x + 128, y + 38)], fill=rgba(C["night2"]))
        temp = b["temp"]
        tcol = C["orange"] if temp >= 95 else (C["yellow"] if temp >= 88 else (C["ice"] if temp >= 78 else C["ice2"]))
        alt = f"{b['alt']:,} M"
        spr = new(124, 18)
        text(spr, alt, 0, 2, 2, C["white"], outline=C["ink"])
        sp2 = PC.pop_scaled(spr, bf if b['t'] > 0 else 99)
        paste(img, sp2, x + 12, y + 17 - (sp2.size[1] - 18) // 2)
        spr = new(116, 18)
        text(spr, f"{temp}°C", 0, 2, 2, tcol, outline=C["ink"])
        sp2 = PC.pop_scaled(spr, bf if b['t'] > 0 else 99)
        paste(img, sp2, x + 138, y + 17 - (sp2.size[1] - 18) // 2)
        # thermometer bar, 60..100 C
        bx0, bx1, by = x + 12, x + w - 12, y + 46
        d.rectangle([bx0, by, bx1, by + 6], fill=rgba(C["ink"]), outline=rgba(C["rock2"]))
        frac = PC.clamp01((temp - 60) / 40.0)
        fx = bx0 + 1 + int((bx1 - bx0 - 2) * frac)
        d.rectangle([bx0 + 1, by + 1, fx, by + 5], fill=rgba(tcol))
        d.line([(bx0 + 1, by + 2), (fx, by + 2)], fill=rgba(C["white"]))
        for k in range(1, 4):
            tx = bx0 + (bx1 - bx0) * k // 4
            d.point((tx, by - 1), rgba(C["rock3"]))

    # ---- frame
    def frame(self, f):
        t = f / FPS
        bi, bf = PC.frame_in_beat(self.beats, t)
        b = self.beats[bi]
        kf, u, moving = self.kf_at(t)
        # gentle in-hold sky drift is NOT used: the camera is still between moves
        img = self.sky(f, kf)
        # far ridge, clouds, mid ridge
        fx = -int(30 + 20 * kf * 0.1)
        paste(img, self.far, -60, int(0.28 * STEP_Y * kf) - 120)
        paste(img, self.clouds_layer(f, kf, 0), 0, 0)
        paste(img, self.mid, -300 - int(STEP_X * kf * 0.12), int(0.52 * STEP_Y * kf) - 90)
        paste(img, self.clouds_layer(f, kf, 1), 0, 0)
        # foreground world crop
        camx = STEP_X * kf
        camy = (WHD - 640) - STEP_Y * kf
        crop = self.world.crop((int(round(camx)), int(round(camy)), int(round(camx)) + W, int(round(camy)) + H))
        paste(img, crop, 0, 0)
        # hero hops during a climb
        hop = 0
        if moving and u < 1.0:
            hop = -int(round(abs(math.sin(u * math.pi * 3.0)) * 10))
        bob = 0
        if not moving or u >= 1.0:
            bob = 0   # measured: the reference hero does not bob in quiet holds
        hero = self.hero(f, t, bi, bf, kf, u, moving)
        # shadow
        d = ImageDraw.Draw(img)
        sw = 100 - abs(hop)
        d.ellipse([180 - sw // 2, LEDGE_Y - 2, 180 + sw // 2, LEDGE_Y + 3], fill=rgba(C["earth0"]))
        paste(img, hero, 30, 146 + hop + bob)
        self.steam(img, f)
        self.snow(img, f, kf)
        self.specks.draw(img, f)
        if b.get("payoff") or bi == len(self.beats) - 1:
            self.bubble(img, bf if bi == 5 else bf + 99)
        if b.get("payoff") and 0 <= bf < 3:   # payoff jolt: the whole picture shifts for 3 frames
            dx, dy = [(4, -3), (-3, 3), (2, -1)][bf]
            img = img.transform(img.size, Image.AFFINE, (1, 0, -dx, 0, 1, -dy))
        PC.top_shade(img, 135, 0.75)
        self.hud(img, b, bf, f)
        return img

    def hud(self, img, b, bf, f):
        cd = int(b.get("cap_delay", 0) * FPS)
        if bf >= cd:
            PC.draw_caption(img, b["caption"], bf - cd)
        self.readout(img, b, bf, f)
        if b['t'] > 0:
            PC.flash(img, bf)
