"""fx3.py - shared 2D effects of look test 3: hard-edged cast shadows (one light direction for everything), the shadow colour table,
dust puffs on take-off and landing, and the 1-2 px drifting motes and sea spray.

ONE LIGHT: a low warm sun behind the scene on the right. In the picture every cast shadow is the object's silhouette sheared along
   (-LX, +LY) per art pixel of height: to the LEFT and a little toward the viewer. cast() is the only shadow function."""
import math
import numpy as np
from palette3 import P, SH

LX, LY = 0.55, -0.09        # sun: right, high, slightly in front -> shadows go left and a little away (up-screen); S = (0.80, 0.44, 0.40)          # shadow offset per art px of height (left, down)


def keyof(rgb):
    return (rgb[..., 0].astype(np.int32) << 16) | (rgb[..., 1].astype(np.int32) << 8) | rgb[..., 2].astype(np.int32)


def _mk_lut(twin):
    src, dst = [], []
    for n, t in twin.items():
        c = P[n]
        src.append((c[0] << 16) | (c[1] << 8) | c[2]); dst.append(P[t])
    o = np.argsort(src)
    return np.array(src, np.int32)[o], np.array(dst, np.uint8)[o]


LUT_S = _mk_lut(SH)                                           # lit -> shadow twin
LUT_SS = _mk_lut({**{n + "_s": n + "_ss" for n in ("sa0", "sa1", "sa2", "sa3", "fs0", "fs1", "fs2", "wet0", "wet1", "wet2", "st1", "st2", "st3", "st4", "cream", "sand3", "sand2", "sand1") if n + "_ss" in P},
                  **{n: n + "_ss" for n in ("sa0", "sa1", "sa2", "sa3", "fs0", "fs1", "fs2", "wet0", "wet1", "wet2", "st1", "st2", "st3", "st4", "cream", "sand3", "sand2", "sand1") if n + "_ss" in P}})
LUT_M = _mk_lut({n: n + "_m" for n in ("sa0", "sa1", "sa2", "sa3", "fs0", "fs1", "fs2", "wet0", "wet1", "wet2", "st1", "st2", "st3", "st4", "cream", "sand3", "sand2", "sand1") if n + "_m" in P})


def apply_lut(img, mask, lut):
    """map every colour under mask through lut (colours not in the table stay)"""
    if not mask.any():
        return
    sub = img[mask]
    k = keyof(sub)
    src, dst = lut
    i = np.clip(np.searchsorted(src, k), 0, len(src) - 1)
    ok = src[i] == k
    sub[ok] = dst[i[ok]]
    img[mask] = sub


def cast(A, by, shape, scale=1.0, lift=0.0, cx=None, lx=LX, ly=LY):
    """shadow mask of silhouette A (bool, any box) cast onto the ground whose contact row is `by`.
    h = height above the contact row (art px). scale: shadow shrinks around cx (the hero lifting off the ground), lift: extra height."""
    H, W = shape
    ys, xs = np.nonzero(A)
    out = np.zeros(shape, bool)
    if len(ys) == 0:
        return out
    h = np.maximum(0.0, by - ys) * scale + lift
    if cx is None:
        cx = xs.mean()
    sx = np.round(cx + (xs - cx) * scale - lx * h).astype(int)
    sy = np.round(by + ly * h).astype(int)
    ok = (sx >= 0) & (sx < W) & (sy >= 0) & (sy < H)
    out[sy[ok], sx[ok]] = True
    return out


def cast_round(A, by, shape, k=0.28, scale=1.0, lift=0.0, cx=None, lx=None, ly=None):
    """shadow of a body of revolution (kettle, rock, shell): each silhouette row is a horizontal cross-section whose ground shadow is an ellipse
    (width = the row's width, depth = k * width, because the camera looks down ~20 deg); heights are measured from the contact row `by`,
    the cross-section for height h is shifted left by LX*h and by LY*h in y. The footprint ellipse sits just BEHIND the contact row."""
    lx = LX if lx is None else lx
    ly = LY if ly is None else ly
    H, W = shape
    out = np.zeros(shape, bool)
    ys, xs = np.nonzero(A)
    if len(ys) == 0:
        return out
    if cx is None:
        cx = xs.mean()
    for y in np.unique(ys):
        row = xs[ys == y]
        h = max(0.0, by - y) * scale + lift
        # runs
        row = np.sort(row)
        cuts = np.nonzero(np.diff(row) > 2)[0]
        starts = np.r_[row[0], row[cuts + 1]]
        ends = np.r_[row[cuts], row[-1]]
        for xa, xb in zip(starts, ends):
            hw = (xb - xa + 1) / 2.0 * scale
            c = cx + ((xa + xb) / 2.0 - cx) * scale - lx * h
            ry = max(0.8, k * hw)
            yc = by - ry + ly * h
            y0, y1 = int(max(0, np.floor(yc - ry))), int(min(H, np.ceil(yc + ry) + 1))
            x0, x1 = int(max(0, np.floor(c - hw))), int(min(W, np.ceil(c + hw) + 1))
            if y1 <= y0 or x1 <= x0:
                continue
            Y, X = np.mgrid[y0:y1, x0:x1]
            out[y0:y1, x0:x1] |= ((X + 0.5 - c) / max(hw, 0.6)) ** 2 + ((Y + 0.5 - yc) / ry) ** 2 <= 1.0
    return out


def close_holes(m):
    """fill 1 px holes in x and y (so a sheared silhouette is one flat shape)"""
    a = m.copy()
    a[:, 1:-1] |= m[:, :-2] & m[:, 2:]
    a[1:-1, :] |= m[:-2, :] & m[2:, :]
    return a


# ------------------------------------------------------------------ dust
def disc(shape, cx, cy, r):
    H, W = shape
    y0, y1 = max(0, int(cy - r - 1)), min(H, int(cy + r + 2))
    x0, x1 = max(0, int(cx - r - 1)), min(W, int(cx + r + 2))
    if y1 <= y0 or x1 <= x0:
        return None
    Y, X = np.mgrid[y0:y1, x0:x1]
    return (y0, y1, x0, x1), ((X + 0.5 - cx) ** 2 + (Y + 0.5 - cy) ** 2 <= r * r)


class Puffs:
    """a ring of flat two-tone puffs that grow, drift out along the ground, rise a little, shrink away. Deterministic."""
    def __init__(self, spawn, x0, y0, u, n, spread, rise, seed, tones, life=28, up_bias=0.0, side=0, rs=1.0):
        rng = np.random.default_rng(seed)
        self.spawn, self.life, self.tones = spawn, life, tones
        self.p = []
        for i in range(n):
            sg = side if side else (-1 if i % 2 == 0 else 1)
            dxf = sg * rng.uniform(0.35, 1.0) * spread * u
            self.p.append(dict(x0=x0 + rng.uniform(-2, 2) * u, y0=y0 + rng.uniform(-1, 1.5) * u, dx=dxf, rise=rise * u * rng.uniform(0.5, 1.2) + up_bias * u * rng.uniform(0, 1),
                               r0=rng.uniform(1.4, 2.4) * u * rs, r1=rng.uniform(3.0, 5.2) * u * rs, delay=int(rng.integers(0, 6)), life=life + int(rng.integers(-4, 6))))

    def draw(self, img, f, off=(0.0, 0.0)):
        for q in self.p:
            a = f - self.spawn - q["delay"]
            if a < 0 or a >= q["life"]:
                continue
            k = a / q["life"]
            e = 1 - (1 - k) ** 2
            x = q["x0"] + q["dx"] * e + off[0]
            y = q["y0"] + off[1] - q["rise"] * math.sin(min(1.0, k * 1.4) * math.pi / 2) + 0.6 * q["rise"] * max(0, k - 0.5)
            r = q["r0"] + (q["r1"] - q["r0"]) * min(1.0, k * 1.5)
            if k > 0.7:
                r *= max(0.0, 1 - (k - 0.7) / 0.3)
            if r < 1.0:
                continue
            t0, t1, t2 = self.tones
            base = disc(img.shape[:2], x, y, r)
            if base is None:
                continue
            (ya, yb, xa, xb), m = base
            sub = img[ya:yb, xa:xb]
            sub[m] = P[t1 if k < 0.65 else t2]
            lit = disc(img.shape[:2], x + 0.26 * r, y - 0.26 * r, r * 0.70)
            if lit is not None and k < 0.8:
                (ya2, yb2, xa2, xb2), m2 = lit
                s2 = img[ya2:yb2, xa2:xb2]
                s2[m2 & (img[ya2:yb2, xa2:xb2] == np.array(P[t1 if k < 0.65 else t2])).all(axis=2)] = P[t0]


# ------------------------------------------------------------------ drifting motes and sea spray
class Motes:
    def __init__(self, W, H, u, shore_fn, seed=5, n_mote=26, n_spray=16):
        rng = np.random.default_rng(seed)
        self.W, self.H, self.u, self.shore_fn = W, H, u, shore_fn
        self.m = [dict(x=rng.uniform(0, W), y=rng.uniform(0.34 * H, 0.95 * H), vx=-rng.uniform(0.10, 0.34) * u, wob=rng.uniform(1.0, 2.4), ph=rng.uniform(0, 6.28), sp=rng.uniform(0.02, 0.05),
                       c=("white" if rng.random() < 0.5 else "d0" if rng.random() < 0.6 else "skyw"), big=(i % 9 == 0), tw=int(rng.integers(0, 40))) for i in range(n_mote)]
        self.s = [dict(per=int(rng.integers(46, 80)), off=int(rng.integers(0, 80)), x=rng.uniform(0, W), vx=rng.uniform(-0.45, 0.25), vy=rng.uniform(0.9, 1.5), g=rng.uniform(0.020, 0.032)) for _ in range(n_spray)]

    def draw(self, img, f):
        H, W = self.H, self.W
        for q in self.m:
            x = (q["x"] + q["vx"] * f) % W
            y = q["y"] + q["wob"] * math.sin(f * q["sp"] + q["ph"])
            xi, yi = int(round(x)), int(round(y))
            if not (0 <= xi < W and 0 <= yi < H):
                continue
            c = P[q["c"]]
            img[yi, xi] = c
            if q["big"] and ((f + q["tw"]) // 6) % 3 == 0:                       # a twinkle: a 3 px plus, only on a few motes
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    if 0 <= xi + dx < W and 0 <= yi + dy < H:
                        img[yi + dy, xi + dx] = P["d0"]
        shore = self.shore_fn(f / 60.0)
        for q in self.s:
            a = (f + q["off"]) % q["per"]
            x = int(round((q["x"] + 37 * ((f + q["off"]) // q["per"])) % W + q["vx"] * a))
            y0 = int(shore[int(x) % len(shore)]) - 1
            y = int(round(y0 - (q["vy"] * a - q["g"] * a * a * 0.5 * 12)))
            if 0 <= x < W and 0 <= y < H and a < q["per"] - 8 and y <= y0:
                img[y, x] = P["white"] if a < q["per"] * 0.6 else P["sky4"]
