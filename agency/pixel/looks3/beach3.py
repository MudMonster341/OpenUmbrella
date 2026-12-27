"""beach3.py - the 2D beach of look test 3 (M1 270x480 at 4x, M2 180x320 at 6x), drawn at the NATIVE grid, redrawn for each grid (sprite, stroke and
cluster sizes are in whole art pixels from profile.u), not downscaled. Built on look test 2's layout (beach2d.Beach: sky, clouds, horizon, tide, glints)
with the six accounts' light rules applied:
  one key light (low warm sun, right, behind) -> every cast shadow goes left and a little toward the viewer (fx3.cast), hard-edged, in the surface's own
  cooler, deeper twin colour; a contact (AO) shadow where anything touches; flat sand CLUSTERS (smoothed-noise thresholds) and ripple strokes, never
  per-pixel noise; hue-shifted tones (lit warm, shade cool); far sand paler and cooler; a dark coloured grass frame in the foreground with a warm rim."""
import math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks2"))
from palette3 import P, SH
import beach2d as B2
import fx3, kettle3

PAL_KEYS = None


def col(n):
    return np.array(P[n], np.uint8)


def unif(shape, sigma, seed):
    """smooth noise rank-transformed to a uniform (0,1) field: thresholds on it give flat clusters of a known share"""
    r = np.random.default_rng(seed).random(shape)
    g = gaussian_filter(r, sigma, mode="wrap") if sigma > 0 else r
    o = np.argsort(g.ravel()); out = np.empty(g.size); out[o] = (np.arange(g.size) + 0.5) / g.size
    return out.reshape(shape)


class Profile(B2.Profile):
    pass


M1 = Profile("M1", 270, 480, 34, 270 / 216.0, 1)
M2 = Profile("M2", 180, 320, 23, 180 / 216.0, 0)


def ring_of(A):
    return kettle3.dil4(A) & ~A


class Beach3(B2.Beach):
    def __init__(self, prof, seed=7):
        self.size = prof.name
        self.calm = prof.name == "M2"
        self.dusk = prof.name.startswith("M3")
        self.static_sh = None
        super().__init__(prof, seed)
        self.S = (self.X(0.34), self.S[1])                          # the start is framed fully inside (the spout was clipped at the left edge)
        self.build_shadows()
        Hh, Ww = self.H, self.Wc
        wav = np.sin(self.Xg * 2 * math.pi / (0.37 * Ww) + 1.0)
        ground = self.Yg > self.yWet0 + 6
        side = ((self.Xg < 0.07 * Ww + 3 * wav) | (self.Xg > 0.93 * Ww + 3 * wav)) & (self.Yg > 0.58 * Hh)
        self.dark1 = ground & (self.Yg > Hh * (0.875 + 0.012 * wav))
        self.dark2 = ground & (self.Yg > Hh * (0.955 + 0.008 * wav))
        self.fx_motes = fx3.Motes(self.W, self.H, self.u, lambda t: self.shore_y(t))
        self.fx_puffs = []

    def cloud(self, cx, cy, w, far):
        if not self.dusk:
            return B2.Beach.cloud(self, cx, cy, w, far)
        H, Wc = self.H, self.Wc
        m = Image.new("L", (Wc, H), 0); dr = ImageDraw.Draw(m)
        for dx, dy, r in ((-0.30, 0.00, 0.19), (-0.10, -0.09, 0.25), (0.14, -0.05, 0.21), (0.34, 0.01, 0.15), (0.0, 0.02, 0.26)):
            dr.ellipse([cx + dx * w - r * w, cy + dy * w - r * w, cx + dx * w + r * w, cy + dy * w + r * w], fill=255)
        A = np.array(m) > 0; A[int(cy + 0.15 * w):, :] = False
        cols = A.sum(0)                                                  # fix6: trim a 1 px column at either tip (a spike the critic read as a stray brown column)
        nz = np.nonzero(cols)[0]
        if len(nz) > 4:
            for end, step in ((nz[-1], -1), (nz[0], 1)):
                x_ = end
                while 0 <= x_ + step < Wc and cols[x_] < 0.55 * cols[x_ + step]:
                    A[:, x_] = False; x_ += step
        ys, xs = np.nonzero(A)
        if len(ys) == 0:
            return
        top, low = ("dch0", "dch1") if far else ("dcl0", "dcl1")
        y0, y1 = ys.min(), ys.max()
        self.sky[A] = col(top); self.sky[A & (self.Yg > y0 + (y1 - y0) * 0.55)] = col(low)
        self.sky[A & ~np.roll(A, 1, axis=0) & (self.Xg < cx)] = col("dsun0")      # fix6: the sun is at the upper left, so the lit rim is the left half

    def build_sky(self):
        """look test 2's sky without the sun disc: the key light is a low warm sun off to the right, outside the frame (its glitter path stays on the sea)"""
        H, Wc, u = self.H, self.Wc, self.u
        stops = ["dsk0", "dsk1", "dsk2", "dsk3", "dsk4", "dsk5"] if self.dusk else ["sky0", "sky1", "sky2", "sky3", "sky4", "skyw"]
        lut = np.array([P[s_] for s_ in stops], np.uint8)
        yh_ = self.yH
        v = np.clip((np.arange(H)[:, None] / float(self.yH)) ** 1.05, 0, 1)
        # fix6: NO ordered dither in the sky (the critic: a checker screen-door on a phone). Flat bands; each band edge is a hand-placed stair of 1-row steps with irregular run lengths
        # (>= 5 px), never a regular 1 px dot grid. The sun is at the upper LEFT (the key light of the kettle and the cast shadows come from there).
        rg_ = np.random.default_rng(11)
        def wobble(n_, lo=5, hi=14):
            o, cur, x = np.zeros(n_), 0, 0
            while x < n_:
                ln = int(rg_.integers(lo, hi)); o[x:x + ln] = cur; x += ln; cur = int(np.clip(cur + rg_.choice([-1, 1]), -1, 1))
            return o
        SX = 0.16
        gl = np.clip(1 - np.hypot((self.Xg - self.X(SX)) / (0.60 * Wc), (self.Yg - yh_) / (0.34 * H)), 0, 1)       # low warm sun glow at the left horizon
        val = np.clip(v + 0.38 * gl ** 1.3, 0, 1) * (len(stops) - 1)
        idx = np.zeros((H, Wc), int)
        for b_ in range(1, len(stops)):
            idx += (val + wobble(Wc)[None, :] * 0.03 >= b_ - 0.5)
        idx = np.clip(idx, 0, len(stops) - 1)
        self.sky = lut[idx].astype(np.uint8)
        self.sun = (self.X(SX), self.yH - 2)
        if self.dusk:                                        # the low sun, half set behind the horizon, with a flat glow ring (no dither)
            sx, sy = self.sun; r = int(round(10 * u))
            d = np.hypot(self.Xg - sx, self.Yg - sy)
            ring = (d < r * 1.5) & (d >= r)
            self.sky[ring] = col("dsun1"); self.sky[d < r] = col("dsun1"); self.sky[d < r * 0.62] = col("dsun0")
        specs = [(0.30, 0.075, 62, False), (0.72, 0.17, 46, False), (0.08, 0.21, 28, False), (0.50, 0.255, 26, True), (0.93, 0.255, 20, True)]
        for fx, fy, w, far in specs:
            self.cloud(self.X(fx), self.Yf(fy), int(round(w * u)), far)
        yH = self.yH
        x0, x1 = self.X(0.50), self.X(0.93)       # fix6: the far hill moved to the right (the sun is at the left now)
        xs = np.arange(x0, x1)
        prof = (np.sin((xs - x0) / (x1 - x0) * math.pi) ** 0.8) * (7 * u) + (np.random.default_rng(3).random(len(xs)) * 2.2 * u) * np.sin((xs - x0) / (x1 - x0) * math.pi)
        for x, h in zip(xs, np.round(prof).astype(int)):
            if h > 0:
                self.sky[yH - h:yH, x] = col("dhz1" if self.dusk else "haze1"); self.sky[yH - h, x] = col("dhz2" if self.dusk else "haze2")
        x0, x1 = self.X(0.30), self.X(0.45)
        xs = np.arange(x0, x1)
        for x, h in zip(xs, np.round(np.sin((xs - x0) / (x1 - x0) * math.pi) * 3.2 * u).astype(int)):
            if h > 0:
                self.sky[yH - h:yH, x] = col("dhz2" if self.dusk else "haze2")
        self.boat = (self.X(0.60), yH + max(3, int(4 * u)))

    # ------------------------------------------------------------------ ground: flat sand clusters, ripples, wet sand
    def build_ground(self):
        H, Wc, u, yH = self.H, self.Wc, self.u, self.yH
        B = B2.bayer(H, Wc)
        stops = ["seaf0", "seaf1", "seaf2", "seam", "seam", "seashal", "seashal2"]
        lut = np.array([P[s] for s in stops], np.uint8)
        rows = np.arange(H)[:, None]
        v = np.clip((rows - yH) / float(self.yS0 + 4 * u - yH), 0, 1)
        idx = np.clip(np.floor(v * (len(stops) - 1) + B - 0.3).astype(int), 0, len(stops) - 1)
        self.sea_rows = lut[idx]
        self.sea_rows[yH, :] = col("haze2")
        # ---- dry sand: smoothed-noise thresholds (flat clusters), depth and sun-side gradients, hue-shifted tones
        top = self.yWet0 - 4
        t = np.clip((self.Yg - top) / float(H - top), 0, 1.0)
        xr = self.Xg / float(Wc)
        n1 = unif((H, Wc), 5.5 * u, 101)                        # big clusters
        n2 = unif((H, Wc), 2.2 * u, 102)                        # small clusters
        pool = np.exp(-(((self.Xg - 0.70 * Wc) / (0.30 * Wc)) ** 2 + ((self.Yg - 0.66 * H) / (0.16 * H)) ** 2))      # warm light pool on the sand around the kettle
        field = 0.70 * n1 + 0.30 * n2 + 0.22 * (xr - 0.5) + 0.30 * pool
        wavy = 0.045 * np.sin(self.Xg * 2 * math.pi / (0.5 * self.W) + 1.3)
        near = (t + wavy) > 0.26                                # far sand is paler and cooler: a smooth boundary, not noise
        fore = np.clip((t - 0.40) / 0.60, 0, 1)                 # value falls off toward the viewer: the near foreground sinks into shade
        sand = np.zeros((H, Wc, 3), np.uint8)
        nm_near = ["sa3", "sa2", "sa1", "sa0"]
        nm_far = ["fs2", "fs2", "fs1", "fs0"]
        f2 = field - 0.75 * fore
        if self.calm:                                           # M2: sparse flat clusters, quieter than look test 2
            f2 = 0.55 * n1 + 0.1 * n2 + 0.45 - 0.55 * fore + 0.30 * pool + 0.1 * (xr - 0.5)
            lv = np.where(f2 < 0.12, 1, np.where(f2 < 0.80, 2, 3))
            lv = np.where(f2 < -0.20, 0, lv)
        else:
            lv = np.where(f2 < 0.18, 1, np.where(f2 < 0.80, 2, 3))
            lv = np.where(f2 < -0.05, 0, lv)
        for k in range(4):
            sand[near & (lv == k)] = col(nm_near[k])
            sand[~near & (lv == k)] = col(nm_far[k])
        # ripples: long thin strokes, a light crest row over a shade row, lit from the right
        rng = np.random.default_rng(11)
        order = {"sa3": 0, "sa2": 1, "sa1": 2, "sa0": 3, "fs2": 0, "fs1": 2, "fs0": 3}
        light = {"sa3": "sa2", "sa2": "sa1", "sa1": "sa0", "sa0": "sa0", "fs2": "fs1", "fs1": "fs0", "fs0": "fs0"}
        dark = {"sa0": "sa1", "sa1": "sa2", "sa2": "sa3", "sa3": "sa3", "fs0": "fs1", "fs1": "fs2", "fs2": "fs2"}
        keymap = {tuple(P[k]): k for k in order}
        n_r = int((60 if self.calm else 130) * (H * Wc) / (480 * 270.0))
        for _ in range(n_r):
            y = int(rng.uniform(self.yWet0 + 3, H - 3)); x = int(rng.uniform(0, Wc))
            tt = (y - top) / float(H - top)
            L_ = int(rng.uniform(12, 34) * u * (0.7 + 0.7 * tt))
            amp = rng.uniform(0.6, 1.8) * u; ph = rng.uniform(0, 6.28)
            thick = 1 + int(tt * 1.4 * (u > 1))
            for i in range(L_):
                xx = x + i
                if xx >= Wc:
                    break
                yy = y + int(round(amp * math.sin(i / max(4.0, L_ / 2.2) + ph)))
                if i < 2 or i > L_ - 3 or not (1 <= yy < H - 2):
                    continue
                base = keymap.get(tuple(sand[yy, xx]))
                if base is None:
                    continue
                for j in range(thick):
                    if yy - 1 - j >= 0:
                        b2 = keymap.get(tuple(sand[yy - 1 - j, xx]))
                        if b2:
                            sand[yy - 1 - j, xx] = col(light[b2])
                b3 = keymap.get(tuple(sand[yy + 1, xx]))
                if b3 and 2 <= i <= L_ - 3:
                    sand[yy + 1, xx] = col(dark[b3])
        # a few small pits and pebble specks, in flat 2-3 px clusters
        for _ in range(int((8 if self.calm else 34) * (H * Wc) / (480 * 270.0))):
            y = int(rng.uniform(self.yWet0 + 6, H - 6)); x = int(rng.uniform(2, Wc - 6))
            w_ = int(rng.integers(2, 4)); c = "sa3" if rng.random() < 0.6 else "sa0"
            sand[y, x:x + w_] = col(c)
            if w_ > 2:
                sand[y + 1, x + 1:x + w_] = col("sa3")
        self.sand = sand
        # wet sand rows, with a cluster fade to dry
        self.yWet = (self.yWet0 + np.round(3 * u * np.sin(np.arange(Wc) * 2 * math.pi / (0.7 * self.W) + 1.0)) + np.round((unif((1, Wc), 1.0, 5)[0] - 0.5) * 3)).astype(int)
        self.nw = unif((H, Wc), 1.6 * u, 103)
        self.noise = np.random.default_rng(self.rng.integers(0, 10 ** 6)).random((H, Wc))
        self.noise2 = np.random.default_rng(self.rng.integers(0, 10 ** 6)).random((H, Wc))
        self.crest = [(np.random.default_rng(40 + k).random(10), np.random.default_rng(50 + k).random(10)) for k in range(2)]
        self.glints = [self.make_glints(100 + k) for k in range(2)]

    def ground(self, t):
        H, Wc, u = self.H, self.Wc, self.u
        Y = self.Yg
        yS = self.shore_y(t)[None, :]
        out = self.sand.copy()
        d = Y - yS
        wet = (d > 0) & (Y <= self.yWet[None, :])
        fade = np.clip((self.yWet[None, :] - Y) / (7.0 * u), 0, 1)
        wetcol = np.where((d <= 1)[..., None], col("wet0"), np.where((d <= int(4 * u) + 1)[..., None], col("wet1"), col("wet2")))
        refl = wet & (d > 4 * u) & (d < 20 * u) & (self.nw > 0.93) & (np.roll(self.nw, 1, axis=1) > 0.9)
        wetcol = np.where(refl[..., None], col("wetref"), wetcol)
        damp = wet & (Y > self.yWet[None, :] - max(1, int(2 * u) // 2))        # a damp edge row where wet meets dry
        wetcol = np.where(damp[..., None], col("sa2"), wetcol)
        out[wet] = wetcol[wet]
        sea = (Y >= self.yH) & (Y <= yS)
        out[sea] = self.sea_rows[sea]
        tq = math.floor(t * 2) / 2.0
        gs = self.glints[int(tq * 2) % 2]
        for (y, x, ln, sun) in gs:
            if y < self.yH or y > self.yS0 - 3 * u:
                continue
            c = col("white") if sun else col("seaf0") if y < self.yH + 0.45 * (self.yS0 - self.yH) else col("sky4")
            if sun or self.noise[y, min(x, Wc - 1)] < 0.55:
                out[y, x:x + ln] = c
        tqc = math.floor(t * 12) / 12.0
        for k in range(2):
            ph = (tqc * 0.11 + 0.5 * k) % 1.0
            ycr = int(self.yH + 6 * u + ph * (self.yS0 - self.yH - 14 * u))
            xs0, ln = self.crest[k]
            for j in range(10):
                x = int((xs0[j] * 1.1 - 0.05) * Wc + ph * 6) % Wc
                L_ = int((5 + ln[j] * 10) * u * (0.5 + ph))
                yy = ycr + int(round(1.4 * math.sin(j * 2.1 + k)))
                if self.yH < yy < self.yS0 - 8:
                    out[yy, x:x + L_] = col("sky4")
                    out[yy + 1, x + 1:x + L_] = col("seaf1") if ph < 0.5 else col("seashal")
        out[(Y == yS)] = col("white")
        band = (Y < yS) & (Y >= yS - int(round(4 * u)))
        out[band & (self.noise < 0.72 - 0.15 * (yS - Y) / max(1, u))] = col("white")
        band2 = (Y < yS - int(round(3 * u))) & (Y >= yS - int(round(9 * u)))
        out[band2 & (self.noise2 < 0.22) & sea] = col("sky4")
        out[(Y == yS + 1) & (self.noise2 < 0.7)] = col("wet0")
        out[wet & (d > 2) & (d < 12 * u) & (self.noise < 0.010)] = col("white")
        return out

    # ------------------------------------------------------------------ small objects, shaded, no black outline on organic ones
    def mask_of(self, spr):
        return np.array(spr)[..., 3] > 0

    def scallop(self, w):
        h = max(4, int(w * 0.72))
        s = Image.new("RGBA", (w + 2, h + 2), (0, 0, 0, 0))
        d = ImageDraw.Draw(s)
        d.pieslice([1, 1, w, 2 * h - 1], 180, 360, fill=(*P["coral1"], 255))
        a = np.array(s)
        m = a[..., 3] > 0
        ys, xs = np.nonzero(m)
        xmid = (xs.min() + xs.max()) / 2.0
        a[m & (np.arange(a.shape[1])[None, :] < xs.min() + (xs.max() - xs.min()) * 0.38)] = (*P["coral0"], 255)          # shade side (left)
        a[m & (np.arange(a.shape[1])[None, :] > xs.min() + (xs.max() - xs.min()) * 0.72)] = (*P["pink"], 255)            # lit side (right)
        rimr = m & ~np.roll(m, -1, axis=1)
        a[rimr] = (*P["cream"], 255)
        top = m & ~np.roll(m, 1, axis=0) & (np.arange(a.shape[1])[None, :] > xmid)
        a[top] = (*P["cream"], 255)
        for k in range(1, 4):                                                      # ribs: lighter strokes fanning from the hinge
            xx = int(xs.min() + k * (xs.max() - xs.min()) / 4)
            for j in range(h - 1):
                x_ = int(round(xmid + (xx - xmid) * j / float(max(1, h - 1)))); y_ = h - j
                if 0 <= y_ < a.shape[0] and m[y_, min(x_, a.shape[1] - 1)]:
                    a[y_, x_] = (*P["coral0"], 255) if x_ < xmid else (*P["coral1"], 255)
        a[ys.max(), int(xmid) - 1:int(xmid) + 2] = (*P["coral0"], 255)
        return Image.fromarray(a)

    def spiral(self, w):
        s = Image.new("RGBA", (w + 2, w + 2), (0, 0, 0, 0))
        d = ImageDraw.Draw(s)
        d.ellipse([1, 1, w, w], fill=(*P["cream"], 255))
        a = np.array(s); m = a[..., 3] > 0
        ys, xs = np.nonzero(m)
        a[m & (np.arange(a.shape[1])[None, :] < xs.min() + (xs.max() - xs.min()) * 0.36)] = (*P["sand2"], 255)
        a[m & ~np.roll(m, -1, axis=1)] = (*P["white"], 255)
        s = Image.fromarray(a)
        d = ImageDraw.Draw(s)
        d.arc([2, 2, w - 1, w - 1], 40, 300, fill=(*P["sand1"], 255))
        d.point([(w // 2 + 1, w // 2 + 1)], fill=(*P["coral1"], 255))
        return s

    def pebble(self, w, h, hi):
        s = Image.new("RGBA", (w + 2, h + 2), (0, 0, 0, 0))
        d = ImageDraw.Draw(s)
        d.ellipse([1, 1, w, h], fill=(*P["st2"], 255))
        a = np.array(s); m = a[..., 3] > 0
        ys, xs = np.nonzero(m)
        a[m & (np.arange(a.shape[1])[None, :] <= xs.min() + (xs.max() - xs.min()) * 0.34)] = (*P["st1"], 255)
        a[m & (np.arange(a.shape[0])[:, None] >= ys.min() + (ys.max() - ys.min()) * 0.72)] = (*P["st1"], 255)
        a[m & (np.arange(a.shape[1])[None, :] >= xs.min() + (xs.max() - xs.min()) * 0.70) & (np.arange(a.shape[0])[:, None] <= ys.min() + (ys.max() - ys.min()) * 0.55)] = (*P["st3"], 255)
        a[ys.min(), xs.max() - 1 if xs.max() - 1 >= xs.min() else xs.max()] = (*P[hi], 255)
        m2 = a[..., 3] > 0
        ring = ring_of(m2)
        a[ring] = (*P["r0"], 255)
        return Image.fromarray(a)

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
        a = np.array(s); m = a[..., 3] > 0
        a[m & (np.arange(a.shape[1])[None, :] < cx - 0.35 * r)] = (*P["coral1"], 255)                   # shade side
        a[m & (np.arange(a.shape[1])[None, :] > cx + 0.45 * r)] = (*P["yellow"], 255)
        for (dx, dy) in ((0, 0), (-1, -2), (1, -2), (0, -3), (-2, -1), (2, -1)):
            if 0 <= cy + dy < a.shape[0]:
                a[cy + dy, cx + dx] = (*P["yellow"], 255)
        return Image.fromarray(a)

    def put(self, lay, spr, cx, by, casts):
        a = np.array(spr)
        h, w = a.shape[:2]
        x0, y0 = int(cx - w // 2), int(by - h)
        m = np.zeros((self.H, self.Wc), bool)
        for j in range(h):
            for i in range(w):
                if a[j, i, 3] and 0 <= y0 + j < self.H and 0 <= x0 + i < self.Wc:
                    lay[y0 + j, x0 + i] = a[j, i]; m[y0 + j, x0 + i] = True
        casts.append((m, int(by) - 1, 1.0))

    def build_obj(self):
        u, H, W = self.u, self.H, self.W
        lay = self.new_layer()
        self.casts = []
        near = lambda y: 0.75 + 0.7 * (y - self.yWet0) / float(H - self.yWet0)
        S = lambda w, y: max(3, int(round(w * u * near(y))))
        P_ = lambda fx, fy: (self.X(fx), self.Yf(fy))
        for (fx, fy, w) in ((0.11, 0.62, 10), (0.50, 0.835, 12), (0.88, 0.57, 8), (0.60, 0.585, 8)):
            x, y = P_(fx, fy); self.put(lay, self.scallop(S(w, y)), x, y, self.casts)
        for (fx, fy, w) in ((0.37, 0.70, 6), (0.92, 0.80, 7), (0.20, 0.55, 5)):
            x, y = P_(fx, fy); self.put(lay, self.spiral(S(w, y)), x, y, self.casts)
        x, y = P_(0.32, 0.605); self.put(lay, self.starfish(S(6, y)), x, y, self.casts)
        rng = np.random.default_rng(21)
        for (fx, fy, n) in ((0.46, 0.655, 5), (0.12, 0.79, 6), (0.80, 0.70, 4), (0.62, 0.89, 4)):
            for _ in range(n):
                x = self.X(fx) + int(rng.integers(-9, 10)); y = self.Yf(fy) + int(rng.integers(-5, 6))
                w = S(int(rng.integers(3, 6)), y)
                self.put(lay, self.pebble(w, max(3, int(w * 0.65)), "st4"), x, y, self.casts)
        # driftwood: a lit top edge, a shade underside, dark ends, one long cast shadow
        x0, y0 = self.X(0.06), self.Yf(0.715)
        L_ = int(34 * u)
        m = np.zeros((H, self.Wc), bool)
        for k in range(L_):
            yy = y0 + int(k * 0.10)
            th = max(2, int(2 * u))
            for j in range(th):
                c = "earth4" if j == 0 else ("earth3" if j < th - 1 else "earth1")
                lay[yy - th // 2 + j, x0 + k] = (*P[c], 255); m[yy - th // 2 + j, x0 + k] = True
        for k in (0, L_ - 1):
            lay[y0 + int(k * 0.1) - 1:y0 + int(k * 0.1) + 2, x0 + k] = (*P["earth0"], 255)
        self.casts.append((m, y0 + int(L_ * 0.1) // 2 + 1, 1.0))
        # seaweed on the wet sand
        for (fx, fy) in ((0.57, 0.468), (0.22, 0.475)):
            x, y = self.X(fx), self.Yf(fy)
            for k in range(int(7 * u)):
                lay[y + (k % 2), x + k] = (*P["green0"], 255)
                if k % 2 == 0:
                    lay[y - 1, x + k] = (*P["green1"], 255)
        # far dune on the left, pale and cool, with small sage tufts
        dx0, dx1 = self.M, self.X(0.24)
        top = self.Yf(0.552)
        for x in range(dx0, dx1):
            f = (x - dx0) / float(dx1 - dx0)
            h = int(round((1 - f) ** 0.7 * 15 * u))
            for yy in range(top - h, top + 3):
                lay[yy, x] = (*P["fs0"], 255) if yy < top - h + 2 else ((*P["fs1"], 255) if yy < top + 1 else (*P["fs2"], 255))
        for k in range(7 if self.p.detail else 5):
            x = dx0 + int(rng.integers(2, max(4, dx1 - dx0 - 8))); f = (x - dx0) / float(dx1 - dx0)
            base = top - int(round((1 - f) ** 0.7 * 15 * u))
            for b in range(3):
                bh = int(rng.integers(3, 6) * u) + 1
                lean = int(rng.integers(-1, 2))
                for j in range(bh):
                    xx = x + b * 2 + (lean * j // 2)
                    lay[base - j, xx] = (*(P["sg2"] if j > bh * 0.6 else P["sg1"]), 255)
        self.obj = lay

    # ------------------------------------------------------------------ the rock: facets, lit top, rim, cool fill, ink-free coloured outline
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
        ns = unif((H, self.Wc), 1.5 * u, 104)
        xs_ = np.nonzero(Af.any(axis=0))[0]; xmin, xmax = xs_.min(), xs_.max()
        ys_ = np.nonzero(Af.any(axis=1))[0]; ymax = ys_.max(); ymin_f = ys_.min()
        # front face: three planes (left dark/cool, middle, right lit), tones as flat bands with cluster edges, darker toward the base
        fx_ = (self.Xg - xmin) / float(xmax - xmin)
        plane = np.where(fx_ < 0.30, 0, np.where(fx_ < 0.72, 1, 2))
        vv = fx_ * 1.15 + (ns - 0.5) * 0.45 - 0.9 * ((self.Yg - ymin_f) / float(ymax - ymin_f)) * 0.25
        idx = np.where(plane == 0, np.where(vv < 0.10, 0, 1), np.where(plane == 1, np.where(vv < 0.55, 1, 2), np.where(vv < 0.95, 2, 3)))
        lutf = np.array([P["r0"], P["r1"], P["r2"], P["r3"]], np.uint8)
        lay[Af, :3] = lutf[idx[Af]]; lay[Af, 3] = 255
        # cool sky fill along the left edge, warm rim on the right edge of the front face
        left = Af & ~np.roll(Af, 2, axis=1)
        lay[left, :3] = np.array(P["rfill"], np.uint8)
        right = Af & ~np.roll(Af, -2, axis=1)
        lay[right, :3] = np.array(P["rrim"], np.uint8)
        # wet dark base + a few barnacles
        base = Af & (self.Yg > ymax - 5 * u + (ns * 3).astype(int))
        lay[base, :3] = np.array(P["r0"], np.uint8)
        for _ in range(12 if self.p.detail else 8):
            ys, xs = np.nonzero(base)
            k = int(rng.integers(0, len(ys)))
            lay[ys[k], xs[k], :3] = np.array(P["cream"], np.uint8)
        # top face: lit, mottled in flat clusters, a moss patch on the left, a warm rim along the top-right edge
        vt = 0.62 + (ns - 0.5) * 0.45 + 0.38 * ((self.Xg - xmin) / float(xmax - xmin))
        lut_t = np.array([P["r1"], P["r2"], P["r3"], P["r4"]], np.uint8)
        it = np.where(vt < 0.62, 0, np.where(vt < 0.98, 1, np.where(vt < 1.22, 2, 3)))
        lay[At, :3] = lut_t[it[At]]; lay[At, 3] = 255
        mc = F(0.64, 0.640)
        moss = At & (np.hypot((self.Xg - mc[0]) / 11.0 / u, (self.Yg - mc[1]) / 4.0 / u) < 1 + (ns - 0.5) * 0.9)
        lay[moss, :3] = np.array(P["green1"], np.uint8)
        lay[moss & (ns > 0.62), :3] = np.array(P["green2"], np.uint8)
        for _ in range(5 if self.p.detail else 3):
            x = int(rng.uniform(xmin + 4, xmax - 4)); y = int(rng.uniform(ymin_f + 4, ymax - 6))
            for k in range(int(rng.integers(4, 8))):
                if Af[y, x]:
                    lay[y, x, :3] = np.array(P["r0"], np.uint8)
                x += int(rng.integers(-1, 2)); y += 1
        # outline: the rock's outer silhouette only, in the deep cool tone (not black)
        A = At | Af
        ring = ring_of(A)
        lay[ring] = (*P["r0"], 255)
        edge_in = At & (~np.roll(At, 1, axis=0) | ~np.roll(At, -1, axis=1))                 # a continuous 1 px lit edge along the upper right of the top face
        topedge = edge_in & (self.Xg > (xmin + xmax) // 2 - 6)
        lay[topedge, :3] = np.array(P["rrim"], np.uint8)
        lip = At & np.roll(Af, 1, axis=0)                                           # lit lip where the top face meets the front face
        lay[lip, :3] = np.array(P["r4"], np.uint8)
        under = Af & np.roll(At, -1, axis=0)                                        # the face just under the lip is in its own shade
        lay[under, :3] = np.array(P["r0"], np.uint8)
        self.rock = lay
        self.rock_mask_top = At
        self.rock_mask = A | ring
        self.rock_base = int(ymax)
        self.rock_xmin, self.rock_xmax = int(xmin), int(xmax)

    # ------------------------------------------------------------------ grass: a dark foreground frame with a warm rim, coloured (not black) outline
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
                        cc = P["gr1"] if f < 0.45 else P["gr2"]
                        if tone == 0 and f < 0.6:
                            cc = P["gr1"]
                        lit = xi >= c + w - 1.8 and w > 1.8
                        if lit:
                            cc = P["gr3"] if f < 0.7 else P["grrim"]
                    else:
                        cc = P["gr0"]
                    lay[y, xi] = (*cc, 255)
        a = lay[..., 3] > 0
        ring = ring_of(a)
        lay[ring] = (*P["gr0"], 255)
        return lay

    def build_grass_defs(self):
        super().build_grass_defs()

    # ------------------------------------------------------------------ cast shadows that never move
    def build_shadows(self):
        H, Wc = self.H, self.Wc
        sh = np.zeros((H, Wc), bool)
        ao = np.zeros((H, Wc), bool)
        self.shadow_parts = {}
        for i, (m, by, sc) in enumerate(self.casts):
            c = fx3.close_holes(fx3.cast_round(m, by, (H, Wc), k=0.33))
            sh |= c
            ys, xs = np.nonzero(m)
            ao[by + 1, xs.min():xs.max() + 1] = True
            self.shadow_parts[f"obj{i}"] = (c, m)
        # the rock casts a big shadow; its base row is the contact line
        c = fx3.close_holes(fx3.cast_round(self.rock_mask, self.rock_base, (H, Wc), k=0.30))
        sh |= c
        self.shadow_parts["rock"] = (c, self.rock_mask)
        rm = self.rock_mask
        for x in range(self.rock_xmin, self.rock_xmax + 1):
            col_ = np.nonzero(rm[:, x])[0]
            if len(col_):
                ao[col_.max() + 1:col_.max() + 3, x] = True
        self.rock_ao_row = self.rock_base
        # the near grass casts onto the sand to its left (its roots are pretend-planted a little above the frame bottom)
        root = H - 1 - int(6 * self.u)
        gm = self.grass(0.0)[..., 3] > 0
        gm[root + 1:, :] = False
        c = fx3.close_holes(fx3.cast_round(gm, root, (H, Wc), k=0.12))
        sh |= c & ~gm
        self.shadow_parts["grass"] = (c, gm)
        occupied = (self.obj[..., 3] > 0) | self.rock_mask
        self.static_sh = sh & ~occupied
        self.static_ao = ao & ~occupied

    # ------------------------------------------------------------------ the hero and its shadow
    def ground_track(self, st):
        """(ground_x, ground_y, on_rock, elevation_px) of the hero for the shadow"""
        R = self.p.R
        x, y = self.hero_pos(st)
        p = st["p"]
        tx = np.nonzero(self.rock_mask_top.any(axis=0))[0].min()
        if x >= tx + 8 and p > 0.3:
            gy = self.E[1]; on = True
        else:
            q = min(1.0, p / 0.6)
            gy = self.S[1] + (self.rock_base - 3 - self.S[1]) * q; on = False
        feet = y
        return x, gy, on, max(0.0, gy - feet)

    def render(self, t, st, f, hero=True):
        img = self.sky.copy()
        self.boat_draw(img, t)
        g = self.ground(t)
        img[self.yH:] = g[self.yH:]
        fx3.apply_lut(img, self.static_sh, fx3.LUT_S)
        fx3.apply_lut(img, self.static_ao, fx3.LUT_SS)
        def over(lay):
            m = lay[..., 3] > 0
            img[m] = lay[..., :3][m]
        over(self.obj)
        over(self.rock)
        fx3.apply_lut(img, self.dark1, fx3.LUT_S); fx3.apply_lut(img, self.dark2, fx3.LUT_SS)       # the dark foreground frame: a band across the whole bottom and sides
        for pf in self.fx_puffs:                                                                      # dust is drawn BEFORE the kettle: behind and beside the feet, never over the body
            pf.draw(img, f)
        info = {}
        R = self.p.R
        if hero:
            x, y = self.hero_pos(st)
            sx, sy = st["sx"], st["sy"]
            if st["smear"]:
                sx, sy = 0.80, 1.38
            tmp = img.copy()
            hr = kettle3.draw_hero(tmp, x, y, R, sx, sy, st["tilt"], st["breath"], st["turn"], st["gx"], st["expr"], st["closed"], st["half"], self.size, smear=st["smear"])
            y0, y1, x0, x1 = hr["box"]
            full = np.zeros(img.shape[:2], bool)
            full[y0:y1, x0:x1] = hr["mask"]
            gx, gy, on, e = self.ground_track(st)
            arc = st["arc"]
            sc = 1.0 / (1.0 + 0.10 * arc)
            hmask = full.copy()
            sh = fx3.close_holes(fx3.cast_round(hmask, y, img.shape[:2], k=0.27, scale=sc, lift=0.10 * e, cx=x))      # heights measured from the kettle's own feet ...
            es = int(round(e))
            if es > 0:                                                                                       # ... then dropped onto the ground under it
                sh = np.concatenate([np.zeros((es, sh.shape[1]), bool), sh[:-es]], axis=0)
            free = sh.copy()
            sh &= ~hmask
            if on:
                sh &= self.rock_mask_top
            else:
                sh &= ~self.rock_mask
            lut = fx3.LUT_S if e < 1.6 * R else fx3.LUT_M
            fx3.apply_lut(img, sh, lut)
            # contact shadow: a tight dark ellipse under the feet, only while the kettle is on the ground
            ao = np.zeros(img.shape[:2], bool)
            if e < 2.5 and not st["air"]:
                rx, ry = R * 0.95 * sx, max(2.0, 0.10 * R)
                Y, X = np.mgrid[0:img.shape[0], 0:img.shape[1]]
                ao = (((X - (gx - 0.06 * R)) / rx) ** 2 + ((Y - (gy + 0.8)) / ry) ** 2 <= 1.0) & ~hmask
                ao &= self.rock_mask_top if on else ~self.rock_mask
                fx3.apply_lut(img, ao, fx3.LUT_SS)
            img[full] = tmp[full]
            info = dict(gap=hr["gap"], face=hr["face"], hero_mask=full, shadow=sh, shadow_free=free, ao=ao, ground=(gx, gy, on, e))
        # dust, drifting motes, near grass
        keep = None
        if hero:                                                                # the face is protected: no dust or mote is ever drawn over it
            cx, cy, spr = info["face"]
            xs = [p[0] for p in spr["px"]]; ys = [p[1] for p in spr["px"]]
            keep = (max(0, cy + min(ys) - 1), cy + max(ys) + 2, max(0, cx + min(xs) - 1), cx + max(xs) + 2)
            saved = img[keep[0]:keep[1], keep[2]:keep[3]].copy()
        self.fx_motes.draw(img, f)
        if keep:
            img[keep[0]:keep[1], keep[2]:keep[3]] = saved
        over(self.grass(t))
        return img, info

    def setup_dust(self, takeoff_f, contact_f):
        u, R = self.u, self.p.R
        # take-off: a ring of sand-coloured puffs at the feet; landing: stone-dust puffs along the rock top and a few toward the camera
        self.fx_puffs = [fx3.Puffs(takeoff_f, self.S[0], self.S[1], u, 9, 15, 3, 3, ("d0", "d1", "d2"), life=30, rs=0.55),
                         fx3.Puffs(contact_f, self.E[0], self.E[1] + 1, u, 11, 20, 3, 4, ("d0", "w0", "w1"), life=32, rs=0.55)]
