"""beach2d.py - the 2D beach for options L1, L2 (and the layered backdrop of L4), drawn at the NATIVE grid (no downscaling).
Layout is given as fractions of the frame; every sprite, stroke width, blade width, shell and face is sized in whole art pixels for the
grid (profile.u scales the sizes, profile.detail the counts).

Craft (research 06, section 3): depth by palette (far = lighter, less saturated, toward the sky hue), thick near grass / tiny far
clusters, sand with irregular s/c strokes and RANDOM dither only on sand, two-frame water, colour-shift motion for the slow things
(grass sway by sub-pixel coverage -> tone, breathing in the hero shading, water shimmer), rim light and a soft contact shadow."""
import math
import numpy as np
from PIL import Image, ImageDraw
from palette2 import P
from pixel_engine import bayer
import hero2d

BAY = None


def col(n):
    return np.array(P[n], np.uint8)


class Profile:
    def __init__(self, name, W, H, R, u, detail, M=0):
        self.name, self.W, self.H, self.R, self.u, self.detail, self.M = name, W, H, R, u, detail, M


L1 = Profile("L1", 216, 384, 27, 1.0, 1)
L2 = Profile("L2", 180, 320, 22, 180 / 216, 0)


def sprite_outline(img):
    a = np.array(img)
    A = a[..., 3] > 0
    ring = hero2d.dil4(A) & ~A
    a[ring] = (*P["ink"], 255)
    return Image.fromarray(a)


class Beach:
    def __init__(self, prof, seed=7):
        self.p = prof
        self.W, self.H, self.M = prof.W, prof.H, prof.M
        self.Wc = prof.W + 2 * prof.M
        self.rng = np.random.default_rng(seed)
        u = prof.u
        self.u = u
        W, H = self.W, self.H
        self.yH = int(round(0.30 * H))
        self.yS0 = int(round(0.42 * H))
        self.yWet0 = int(round(0.50 * H))
        self.S = (self.X(0.26), int(round(0.78 * H)))             # hero start (feet)
        self.E = (self.X(0.69), int(round(0.665 * H)))            # hero landing (feet), on the rock top
        self.Yg, self.Xg = np.mgrid[0:H, 0:self.Wc]
        self.noise = np.random.default_rng(seed + 1).random((H, self.Wc))
        self.noise2 = np.random.default_rng(seed + 2).random((H, self.Wc))
        self.build_sky()
        self.build_ground()
        self.build_obj()
        self.build_rock()
        self.build_grass_defs()

    def X(self, f):
        return self.M + int(round(f * self.W))

    def Yf(self, f):
        return int(round(f * self.H))

    # ------------------------------------------------------------------ sky
    def build_sky(self):
        H, Wc, u = self.H, self.Wc, self.u
        stops = ["sky0", "sky1", "sky2", "sky3", "sky4", "skyw"]
        lut = np.array([P[s] for s in stops], np.uint8)
        v = (np.arange(H)[:, None] / float(self.yH)) ** 1.05
        v = np.clip(v, 0, 1)
        B = bayer(H, Wc)
        idx = np.clip(np.floor(v * (len(stops) - 1) + B - 0.25).astype(int), 0, len(stops) - 1)
        img = lut[idx].astype(np.uint8)
        self.sky = img
        # sun with a dithered glow
        sx, sy = self.X(0.78), self.Yf(0.14)
        r = max(5, int(round(8 * u)))
        d = np.hypot(self.Xg - sx, self.Yg - sy)
        glow = (d < r * 2.1) & (B < 0.30 * (1 - (d - r) / (r * 1.2)).clip(0, 1) + 0.05) & (d >= r)
        self.sky[glow] = col("skyw")
        self.sky[d < r] = col("cream")
        self.sky[d < r * 0.62] = col("white")
        self.sun = (sx, sy)
        # clouds
        specs = [(0.30, 0.075, 62, False), (0.72, 0.17, 46, False), (0.08, 0.21, 28, False), (0.50, 0.255, 26, True), (0.93, 0.255, 20, True)]
        for fx, fy, w, far in specs:
            self.cloud(self.X(fx), self.Yf(fy), int(round(w * u)), far)
        # far headland and a boat on the horizon
        yH = self.yH
        x0, x1 = self.X(0.03), self.X(0.42)
        xs = np.arange(x0, x1)
        prof = (np.sin((xs - x0) / (x1 - x0) * math.pi) ** 0.8) * (7 * u) + (np.random.default_rng(3).random(len(xs)) * 2.2 * u) * np.sin((xs - x0) / (x1 - x0) * math.pi)
        prof = np.round(prof).astype(int)
        for x, h in zip(xs, prof):
            if h > 0:
                self.sky[yH - h:yH, x] = col("haze1")
                self.sky[yH - h, x] = col("haze2")
        x0, x1 = self.X(0.80), self.X(0.97)
        xs = np.arange(x0, x1)
        prof = np.round(np.sin((xs - x0) / (x1 - x0) * math.pi) * 3.2 * u).astype(int)
        for x, h in zip(xs, prof):
            if h > 0:
                self.sky[yH - h:yH, x] = col("haze2")
        self.boat = (self.X(0.60), yH + max(3, int(4 * u)))

    def cloud(self, cx, cy, w, far):
        H, Wc = self.H, self.Wc
        m = Image.new("L", (Wc, H), 0)
        dr = ImageDraw.Draw(m)
        for dx, dy, r in ((-0.30, 0.00, 0.19), (-0.10, -0.09, 0.25), (0.14, -0.05, 0.21), (0.34, 0.01, 0.15), (0.0, 0.02, 0.26)):
            dr.ellipse([cx + dx * w - r * w, cy + dy * w - r * w, cx + dx * w + r * w, cy + dy * w + r * w], fill=255)
        bottom = cy + 0.15 * w
        A = np.array(m) > 0
        A[int(bottom):, :] = False
        top, low = ("haze2", "haze1") if far else ("white", "sky4")
        ys, xs = np.nonzero(A)
        if len(ys) == 0:
            return
        y0 = ys.min(); y1 = ys.max()
        shade = A & (self.Yg > y0 + (y1 - y0) * 0.55)
        self.sky[A] = col(top)
        self.sky[shade] = col(low)
        # a lighter rim on the sun-facing top-right
        up = A & ~np.roll(A, 1, axis=0)
        self.sky[up & (self.Xg > cx)] = col("white")

    # ------------------------------------------------------------------ ground (sea, foam, wet sand, dry sand)
    def build_ground(self):
        H, Wc, u, yH = self.H, self.Wc, self.u, self.yH
        B = bayer(H, Wc)
        # sea: far pale -> deep -> shallow turquoise, banded with ordered dither (the water has structure; only sand gets random dither)
        stops = ["seaf0", "seaf1", "seaf2", "seam", "seam", "seashal", "seashal2"]
        lut = np.array([P[s] for s in stops], np.uint8)
        rows = np.arange(H)[:, None]
        v = np.clip((rows - yH) / float(self.yS0 + 4 * u - yH), 0, 1)
        idx = np.clip(np.floor(v * (len(stops) - 1) + B - 0.3).astype(int), 0, len(stops) - 1)
        self.sea_rows = lut[idx]
        self.sea_rows[yH, :] = col("haze2")                        # the horizon line
        # dry sand with RANDOM dither: light far, warmer near, sparse dark at the very bottom
        top = self.yWet0 - 4
        t = np.clip((self.Yg - top) / float(H - top), 0, 1.2)
        val = t * 1.1 + (self.noise - 0.5) * 0.7
        sand = np.where(val < 0.10, 0, np.where(val < 0.62, 1, np.where(val < 1.15, 2, 3)))
        lut = np.array([P["cream"], P["sand3"], P["sand2"], P["sand1"]], np.uint8)
        self.sand = lut[sand]
        # irregular s / c strokes
        rng = np.random.default_rng(11)
        tpl = [[(0, 0), (1, 0), (2, 0), (3, -1), (4, -1)], [(0, 0), (1, -1), (2, -1), (3, 0), (4, 0), (5, 1)], [(0, 0), (1, 0), (2, 1), (3, 1)],
               [(0, 0), (1, 1), (1, 2), (2, 3)], [(0, 0), (1, -1), (2, -1), (2, 0), (3, 1), (4, 1)]]
        n = int((90 if self.p.detail == 0 else 150))
        for _ in range(n):
            y = int(rng.uniform(self.yWet0 + 2, H - 2))
            x = int(rng.uniform(2, self.Wc - 8))
            near = (y - self.yWet0) / float(H - self.yWet0)
            f = 1 + int(near * 1.6)
            t_ = tpl[int(rng.integers(0, len(tpl)))]
            dark = rng.random() < 0.58
            c = col("sand2") if dark else col("cream")
            c = col("sand2") if (dark and near < 0.4) else c
            for (dx, dy) in t_:
                for k in range(f):
                    xx, yy = x + dx * f + k, y + dy
                    if 0 <= yy < H and 0 <= xx < self.Wc:
                        self.sand[yy, xx] = c
        # a few darker sand pits (shadow side to the left)
        self.yWet = (self.yWet0 + np.round(3 * u * np.sin(np.arange(self.Wc) * 2 * math.pi / (0.7 * self.W) + 1.0)) + np.round((np.random.default_rng(5).random(self.Wc) - 0.5) * 2)).astype(int)
        # wave crests (two moving lines) shapes
        self.crest = [(np.random.default_rng(40 + k).random(10), np.random.default_rng(50 + k).random(10)) for k in range(2)]
        # glints: two alternating sets
        self.glints = [self.make_glints(100 + k) for k in range(2)]

    def make_glints(self, seed):
        rng = np.random.default_rng(seed)
        out = []
        y = self.yH + 3
        while y < self.yS0 - 2:
            depth = (y - self.yH) / float(self.yS0 - self.yH)
            n = 1 + int(depth * 3)
            for _ in range(n):
                ln = max(2, int(round((2 + depth * 7) * self.u)))
                x = int(rng.uniform(0, self.Wc))
                sun = abs(x - self.sun[0]) < 14 * self.u
                out.append((y, x, ln, sun))
            y += max(2, int(round((3 + depth * 6) * self.u)))
        return out

    def shore_y(self, t):
        tq = math.floor(t * 12) / 12.0
        tide = 3.2 * self.u * math.sin(2 * math.pi * tq / 4.2)
        xs = np.arange(self.Wc)
        wob = 2.4 * self.u * np.sin(xs * 2 * math.pi / (0.9 * self.W) + 0.8 + tq * 0.5) + 1.2 * self.u * np.sin(xs * 2 * math.pi / (0.31 * self.W) + 2.0)
        return (self.yS0 + tide + wob).round().astype(int)

    def ground(self, t):
        H, Wc, u = self.H, self.Wc, self.u
        Y = self.Yg
        yS = self.shore_y(t)[None, :]
        out = self.sand.copy()
        # wet sand between the waterline and yWet: dark at the water, paler (sky reflection streaks) away from it, random-dither fade to dry
        d = Y - yS
        wet = (d > 0) & (Y <= self.yWet[None, :])
        fade = np.clip((self.yWet[None, :] - Y) / (7.0 * u), 0, 1)
        wetcol = np.where((d <= 1)[..., None], col("wet0"), np.where((d <= int(4 * u) + 1)[..., None], col("wet1"), col("wet2")))
        refl = wet & (d > 3) & (d < 22 * u) & (self.noise2 < 0.06) & (np.roll(self.noise2, 3, axis=1) < 0.45)
        wetcol = np.where(refl[..., None], col("wetref"), wetcol)
        use_wet = wet & (self.noise < fade + 0.05)
        out[use_wet] = wetcol[use_wet]
        # sea
        sea = (Y >= self.yH) & (Y <= yS)
        out[sea] = self.sea_rows[sea]
        tq = math.floor(t * 2) / 2.0
        gs = self.glints[int(tq * 2) % 2]
        for (y, x, ln, sun) in gs:
            yy = y
            if yy < self.yH or yy > self.yS0 - 3 * u:
                continue
            c = col("white") if sun else col("seaf0") if yy < self.yH + 0.45 * (self.yS0 - self.yH) else col("sky4")
            if sun or self.noise[yy, min(x, Wc - 1)] < 0.55:
                out[yy, x:x + ln] = c
        # wave crests: two slow lines creeping toward the shore, stepped
        tqc = math.floor(t * 12) / 12.0
        for k in range(2):
            ph = (tqc * 0.11 + 0.5 * k) % 1.0
            ycr = int(self.yH + 6 * u + ph * (self.yS0 - self.yH - 14 * u))
            xs0, ln = self.crest[k]
            for j in range(10):
                x = int((xs0[j] * 1.1 - 0.05) * Wc + ph * 6) % Wc
                L = int((5 + ln[j] * 10) * u * (0.5 + ph))
                yy = ycr + int(round(1.4 * math.sin(j * 2.1 + k)))
                if self.yH < yy < self.yS0 - 8:
                    out[yy, x:x + L] = col("sky4")
                    out[yy + 1, x + 1:x + L] = col("seaf1") if ph < 0.5 else col("seashal")
        # foam: bright leading edge, broken dither behind it, a thin wet-dark line just under
        fw = (3 * u + 2 * self.noise2[0] * 0)  # kept simple
        edge = (Y == yS)
        out[edge] = col("white")
        band = (Y < yS) & (Y >= yS - int(round(4 * u)))
        foam = band & (self.noise < 0.72 - 0.15 * (yS - Y) / max(1, u))
        out[foam] = col("white")
        band2 = (Y < yS - int(round(3 * u))) & (Y >= yS - int(round(9 * u)))
        out[band2 & (self.noise2 < 0.22) & sea] = col("sky4")
        below = (Y == yS + 1) & (self.noise2 < 0.7)
        out[below] = col("wet0")
        # the shimmer of the tide edge: a few foam dots left behind on the wet sand
        dots = wet & (d > 2) & (d < 12 * u) & (self.noise < 0.012)
        out[dots] = col("white")
        return out

    # ------------------------------------------------------------------ objects on the sand (static RGBA)
    def new_layer(self):
        return np.zeros((self.H, self.Wc, 4), np.uint8)

    def stamp(self, lay, spr, cx, by, shadow=True):
        """paste RGBA PIL sprite with its bottom-centre at (cx, by); optional 1-2 px ground shadow to the left"""
        a = np.array(spr)
        h, w = a.shape[:2]
        x0, y0 = int(cx - w // 2), int(by - h)
        if shadow:
            sw = max(3, int(w * 0.9))
            for k in range(sw):
                xx = x0 - 1 + k - int(w * 0.15)
                yy = int(by)
                if 0 <= yy < self.H and 0 <= xx < self.Wc:
                    lay[yy, xx] = (*P["sand1"], 255)
        for j in range(h):
            for i in range(w):
                if a[j, i, 3] and 0 <= y0 + j < self.H and 0 <= x0 + i < self.Wc:
                    lay[y0 + j, x0 + i] = a[j, i]

    def scallop(self, w):
        h = max(4, int(w * 0.72))
        s = Image.new("RGBA", (w + 2, h + 2), (0, 0, 0, 0))
        d = ImageDraw.Draw(s)
        d.pieslice([1, 1, w, 2 * h - 1], 180, 360, fill=(*P["pink"], 255))
        d.pieslice([1, 1 + h // 3, w, 2 * h - 1], 180, 360, fill=(*P["cream"], 255))
        for k in range(1, 4):
            xx = 1 + int(k * w / 4)
            d.line([(w // 2 + 1, h), (xx, 2)], fill=(*P["coral1"], 255))
        d.rectangle([w // 2 - 1, h, w // 2 + 2, h + 1], fill=(*P["coral0"], 255))
        return sprite_outline(s.crop((0, 0, w + 2, h + 2)).resize((w + 2, h + 2)))

    def spiral(self, w):
        s = Image.new("RGBA", (w + 2, w + 2), (0, 0, 0, 0))
        d = ImageDraw.Draw(s)
        d.ellipse([1, 1, w, w], fill=(*P["cream"], 255))
        d.arc([2, 2, w - 1, w - 1], 40, 300, fill=(*P["sand2"], 255))
        d.point([(w // 2 + 1, w // 2 + 1)], fill=(*P["coral1"], 255))
        d.point([(w - 1, 2)], fill=(*P["white"], 255))
        return sprite_outline(s)

    def pebble(self, w, h, c, hi):
        s = Image.new("RGBA", (w + 2, h + 2), (0, 0, 0, 0))
        d = ImageDraw.Draw(s)
        d.ellipse([1, 1, w, h], fill=(*P[c], 255))
        d.point([(2, 2)], fill=(*P[hi], 255))
        if w >= 4:
            d.point([(3, 2)], fill=(*P[hi], 255))
        return sprite_outline(s)

    def starfish(self, r):
        s = Image.new("RGBA", (2 * r + 3, 2 * r + 3), (0, 0, 0, 0))
        d = ImageDraw.Draw(s)
        cx = cy = r + 1
        pts = []
        for k in range(10):
            a = -math.pi / 2 + k * math.pi / 5
            rr = r if k % 2 == 0 else r * 0.42
            pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
        d.polygon(pts, fill=(*P["orange"], 255))
        d.point([(cx, cy), (cx - 1, cy - 2), (cx + 1, cy - 2)], fill=(*P["yellow"], 255))
        return sprite_outline(s)

    def build_obj(self):
        u, H, W = self.u, self.H, self.W
        lay = self.new_layer()
        near = lambda y: 0.75 + 0.7 * (y - self.yWet0) / float(H - self.yWet0)
        S = lambda w, y: max(3, int(round(w * u * near(y))))
        P_ = lambda fx, fy: (self.X(fx), self.Yf(fy))
        for (fx, fy, w) in ((0.11, 0.62, 10), (0.50, 0.835, 12), (0.88, 0.57, 8), (0.60, 0.585, 8)):
            x, y = P_(fx, fy); self.stamp(lay, self.scallop(S(w, y)), x, y)
        for (fx, fy, w) in ((0.37, 0.70, 6), (0.92, 0.80, 7), (0.20, 0.55, 5)):
            x, y = P_(fx, fy); self.stamp(lay, self.spiral(S(w, y)), x, y)
        x, y = P_(0.32, 0.605); self.stamp(lay, self.starfish(S(6, y)), x, y)
        rng = np.random.default_rng(21)
        for (fx, fy, n) in ((0.46, 0.655, 5), (0.12, 0.79, 6), (0.80, 0.70, 4), (0.62, 0.89, 4)):
            for _ in range(n):
                x = self.X(fx) + int(rng.integers(-9, 10)); y = self.Yf(fy) + int(rng.integers(-5, 6))
                w = S(int(rng.integers(3, 6)), y)
                self.stamp(lay, self.pebble(w, max(2, int(w * 0.65)), ["st2", "st3", "st1", "rock3"][int(rng.integers(0, 4))], "st4"), x, y)
        # driftwood
        x0, y0 = self.X(0.06), self.Yf(0.715)
        L = int(34 * u)
        for k in range(L):
            yy = y0 + int(k * 0.10)
            lay[yy, x0 + k] = (*P["earth3"], 255); lay[yy - 1, x0 + k] = (*P["earth4"], 255); lay[yy + 1, x0 + k] = (*P["earth1"], 255)
        for k in (0, L - 1):
            lay[y0 + int(k * 0.1) - 1:y0 + int(k * 0.1) + 2, x0 + k] = (*P["ink"], 255)
        lay[y0 + 3:y0 + 4, x0 + 3:x0 + L - 4] = (*P["sand1"], 255)
        # seaweed on the wet sand
        for (fx, fy) in ((0.57, 0.468), (0.22, 0.475)):
            x, y = self.X(fx), self.Yf(fy)
            for k in range(int(7 * u)):
                lay[y + (k % 2), x + k] = (*P["green0"], 255)
                if k % 2 == 0:
                    lay[y - 1, x + k] = (*P["green1"], 255)
        # dune mound on the left with sage grass tufts (small and hazy: far)
        dx0, dx1 = self.M, self.X(0.24)
        top = self.Yf(0.552)
        for x in range(dx0, dx1):
            f = (x - dx0) / float(dx1 - dx0)
            h = int(round((1 - f) ** 0.7 * 15 * u))
            for yy in range(top - h, top + 3):
                lay[yy, x] = (*P["sand3"], 255) if yy < top - h + 2 else ((*P["sand2"], 255) if yy < top + 1 else (*P["sand1"], 255))
            lay[top - h - 1, x] = (*P["ink"], 255) if h > 0 else lay[top - h - 1, x]
        for k in range(7 if self.p.detail else 5):
            x = dx0 + int(rng.integers(2, max(4, dx1 - dx0 - 8))); f = (x - dx0) / float(dx1 - dx0)
            base = top - int(round((1 - f) ** 0.7 * 15 * u))
            for b in range(3):
                bh = int(rng.integers(3, 6) * u) + 1
                lean = int(rng.integers(-1, 2))
                for j in range(bh):
                    xx = x + b * 2 + (lean * j // 2)
                    c = P["sg2"] if j > bh * 0.6 else P["sg1"]
                    lay[base - j, xx] = (*c, 255)
        self.obj = lay

    # ------------------------------------------------------------------ the rock the kettle lands on
    def build_rock(self):
        u, H, W = self.u, self.H, self.W
        lay = self.new_layer()
        F = lambda fx, fy: (self.X(0.705 + (fx - 0.705) * 1.32), self.Yf(fy))
        top_pts = [F(0.575, 0.640), F(0.635, 0.612), F(0.735, 0.604), F(0.815, 0.622), F(0.84, 0.655), F(0.78, 0.688), F(0.66, 0.694), F(0.585, 0.675)]
        front_pts = [F(0.585, 0.675), F(0.66, 0.694), F(0.78, 0.688), F(0.84, 0.655), F(0.855, 0.715), F(0.83, 0.755), F(0.70, 0.768), F(0.60, 0.756), F(0.565, 0.71)]
        mt = Image.new("L", (self.Wc, H), 0); ImageDraw.Draw(mt).polygon(top_pts, fill=255)
        mf = Image.new("L", (self.Wc, H), 0); ImageDraw.Draw(mf).polygon(front_pts, fill=255)
        At, Af = np.array(mt) > 0, np.array(mf) > 0
        Af &= ~At
        rng = np.random.default_rng(31)
        n = self.noise
        # cast shadow on the sand, to the left and below the rock (sun is on the right)
        sh = Image.new("L", (self.Wc, H), 0)
        sx0, sy0 = F(0.50, 0.745)
        ImageDraw.Draw(sh).ellipse([sx0 - 20 * u, sy0 - 5 * u, sx0 + 62 * u, sy0 + 12 * u], fill=255)
        SH = (np.array(sh) > 0) & ~(At | Af)
        core = SH & (n < 0.82)
        lay[core] = (*P["sand1"], 255)
        lay[SH & ~core] = (*P["sand2"], 255)
        # stone: top is lit; front is banded left (shadow) -> right (lit) with random dither between bands
        xmin = np.nonzero(Af.any(axis=0))[0].min(); xmax = np.nonzero(Af.any(axis=0))[0].max()
        fx_ = (self.Xg - xmin) / float(xmax - xmin)
        v = fx_ * 1.3 + (n - 0.5) * 0.55 - 0.1 * ((self.Yg - self.Yf(0.69)) / float(self.Yf(0.07)))
        idx = np.where(v < 0.42, 1, np.where(v < 0.95, 2, 3))
        lutf = np.array([P["st0"], P["st1"], P["st2"], P["st3"]], np.uint8)
        lay[Af, :3] = lutf[idx[Af]]; lay[Af, 3] = 255
        # wet dark base + barnacles
        base = Af & (self.Yg > self.Yf(0.745) - 1 + (n * 3).astype(int))
        lay[base, :3] = np.array(P["st0"], np.uint8)
        for _ in range(14 if self.p.detail else 9):
            ys, xs = np.nonzero(base)
            k = int(rng.integers(0, len(ys)))
            lay[ys[k], xs[k], :3] = np.array(P["cream"], np.uint8)
        # right-edge rim light on the front face (sun side)
        right = Af & ~np.roll(Af, -2, axis=1)
        lay[right, :3] = np.array(P["st4"], np.uint8)
        # top: light with random dither, a moss patch on the left
        vt = 0.55 + (n - 0.5) * 0.9 + 0.35 * ((self.Xg - xmin) / float(xmax - xmin))
        lut_t = np.array([P["st2"], P["st3"], P["st4"]], np.uint8)
        it = np.where(vt < 0.55, 0, np.where(vt < 0.95, 1, 2))
        lay[At, :3] = lut_t[it[At]]; lay[At, 3] = 255
        mc = F(0.64, 0.640)
        moss = At & (np.hypot((self.Xg - mc[0]) / 11.0 / u, (self.Yg - mc[1]) / 4.0 / u) < 1 + (n - 0.5) * 0.9)
        lay[moss, :3] = np.array(P["green1"], np.uint8)
        lay[moss & (n > 0.65), :3] = np.array(P["green2"], np.uint8)
        # cracks
        for _ in range(6 if self.p.detail else 4):
            x = int(rng.uniform(xmin + 4, xmax - 4)); y = int(rng.uniform(self.Yf(0.70), self.Yf(0.74)))
            for k in range(int(rng.integers(4, 9))):
                if Af[y, x]:
                    lay[y, x, :3] = np.array(P["st0"], np.uint8)
                x += int(rng.integers(-1, 2)); y += 1
        # outline around the whole rock
        A = At | Af
        ring = hero2d.dil4(A) & ~A
        lay[ring] = (*P["ink"], 255)
        # a sparkle line on the top edge, light side
        topedge = At & ~np.roll(At, 1, axis=0) & (self.Xg > (xmin + xmax) // 2)
        lay[topedge, :3] = np.array(P["white"], np.uint8)
        self.rock = lay
        self.rock_mask_top = At

    # ------------------------------------------------------------------ near grass: sub-pixel sway rendered as tone (colour shift)
    def build_grass_defs(self):
        rng = np.random.default_rng(61)
        u, H = self.u, self.H
        self.blades = []
        for gx, n, sign in ((0.035, 8, 1), (0.955, 8, -1), (0.13, 3, 1), (0.88, 3, -1)):
            for _ in range(n):
                x = self.X(gx) + float(rng.uniform(-9, 9)) * u
                hgt = float(rng.uniform(0.07, 0.20)) * H * (0.6 if gx in (0.13, 0.88) else 1.0)
                lean = float(rng.uniform(-14, 14)) * u * (1 if sign > 0 else 1)
                lean += sign * 5 * u
                w0 = float(rng.uniform(3.6, 5.6)) * u
                tone = int(rng.integers(0, 3))
                self.blades.append((x, hgt, lean, w0, tone, float(rng.uniform(0, 6.28)), float(rng.uniform(0.6, 1.3))))

    def grass(self, t):
        lay = self.new_layer()
        H, Wc = self.H, self.Wc
        for (x0, hgt, lean, w0, tone, ph, spd) in self.blades:
            n = int(hgt)
            sway = 1.6 * math.sin(t * 1.7 * spd + ph)
            for j in range(n):
                f = j / float(n)
                y = H - 1 - j
                c = x0 + lean * f * f + sway * f
                w = max(0.7, w0 * (1 - f) ** 0.8)
                xs = np.arange(int(math.floor(c - w)) - 1, int(math.ceil(c + w)) + 2)
                cov = np.clip(np.minimum(xs + 1, c + w) - np.maximum(xs, c - w), 0, 1)
                for xi, cv in zip(xs, cov):
                    if cv <= 0.15 or xi < 0 or xi >= Wc:
                        continue
                    if cv > 0.6:
                        base = ("green1", "green0", "green1")[tone] if f < 0.35 else ("green2", "green1", "green2")[tone]
                        if f > 0.8:
                            base = "lime"
                        cc = P[base]
                        lit = xi >= c + w - 1.6 and w > 1.8
                        if lit:
                            cc = P["green2"] if f < 0.7 else P["lime"]
                    else:
                        cc = P["green0"]                                  # partial coverage -> the dark tone: colour-shift, not a moving pixel
                    lay[y, xi] = (*cc, 255)
        a = lay[..., 3] > 0
        ring = hero2d.dil4(a) & ~a
        lay[ring] = (*P["ink"], 255)
        return lay

    # ------------------------------------------------------------------ hero position and compose
    def hero_pos(self, st):
        p = st["p"]
        x = self.S[0] + (self.E[0] - self.S[0]) * p
        y = self.S[1] + (self.E[1] - self.S[1]) * p - st["arc"] * self.p.R
        return x, y

    def shadow(self, img, st):
        R = self.p.R
        if st["p"] < 0.55:
            gx = self.S[0] + (self.E[0] - self.S[0]) * (st["p"] / 0.55) * 0.45
            gy = self.S[1] + (self.E[1] - self.S[1]) * (st["p"] / 0.55) * 0.18
            on = "sand"
        else:
            q = (st["p"] - 0.55) / 0.45
            gx = self.E[0] - (self.E[0] - self.S[0]) * 0.0 - (1 - q) * R * 1.2
            gy = self.E[1]
            on = "rock"
        h = st["arc"]
        sc = 1.0 / (1.0 + 0.22 * h) * (0.9 + 0.1 * st["sy"])
        if st["p"] > 0.99 or st["p"] < 0.01:
            gx, gy = (self.E if st["p"] > 0.99 else self.S)
            on = "rock" if st["p"] > 0.99 else "sand"
        rx, ry = R * 0.95 * sc, R * 0.26 * sc
        gx -= R * 0.18
        Hh, Ww, _ = img.shape
        y0, y1 = int(gy - ry - 2), int(gy + ry + 2)
        x0, x1 = int(gx - rx - 2), int(gx + rx + 2)
        Y, X = np.mgrid[max(0, y0):min(Hh, y1), max(0, x0):min(Ww, x1)]
        d = ((X - gx) / rx) ** 2 + ((Y - gy) / ry) ** 2
        core = d < 0.55
        pen = (d >= 0.55) & (d < 1.0) & (((X + Y) & 1) == 0)
        c1, c2 = (P["sand1"], P["sand2"]) if on == "sand" else (P["st1"], P["st2"])
        sub = img[max(0, y0):min(Hh, y1), max(0, x0):min(Ww, x1)]
        sub[pen] = c2
        sub[core] = c1
        if on == "rock":                                                  # keep it on the rock's top face only
            m = self.rock_mask_top[max(0, y0):min(Hh, y1), max(0, x0):min(Ww, x1)]
            return (core | pen) & ~m, (max(0, y0), min(Hh, y1), max(0, x0), min(Ww, x1))
        return None

    def render(self, t, st, hero=True):
        """-> RGB image (H, Wc, 3) with everything composited (L1/L2)"""
        img = self.sky.copy()
        self.boat_draw(img, t)
        g = self.ground(t)
        img[self.yH:] = g[self.yH:]
        def over(lay):
            m = lay[..., 3] > 0
            img[m] = lay[..., :3][m]
        over(self.obj)
        # the rock, then the hero shadow clipped to the rock's top
        rock_before = img.copy()
        over(self.rock)
        if hero:
            res = self.shadow(img, st)
            if res is not None:
                bad, (y0, y1, x0, x1) = res
                sub = img[y0:y1, x0:x1]; src = rock_before[y0:y1, x0:x1]
                sub[bad] = src[bad]
            R = self.p.R
            x, y = self.hero_pos(st)
            sx = st["sx"]; sy = st["sy"]
            if st["smear"]:
                sx, sy = 0.80, 1.38
            hero2d.draw_hero(img, x, y, R, sx, sy, st["tilt"], st["breath"], st["turn"], st["gx"], st["gy"], st["expr"], st["closed"], st["half"], smear=st["smear"])
        over(self.grass(t))
        return img

    def boat_draw(self, img, t):
        bx, by = self.boat
        u = self.u
        w = max(5, int(7 * u))
        bob = int(round(0.6 * math.sin(t * 2.0)))
        by += bob
        img[by, bx:bx + w] = col("st1")
        img[by - 1, bx + 1:bx + w - 1] = col("st2")
        for k in range(max(4, int(6 * u))):
            img[by - 2 - k, bx + w // 2 - 1: bx + w // 2 + 1 - (k * 2) // max(4, int(6 * u))] = col("white")
