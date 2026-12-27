"""kettle3.py - the hero for M1 and M2, drawn analytically at the NATIVE art grid (every pixel evaluated in the kettle's own (u, v) space,
so squash, stretch and tilt are exact). Redrawn so it reads as a kettle: a round body with a shoulder, a flat lid sitting in the rim with a
dark lid line and a knob, a goose-neck spout that ends in a dark opening, and a big loop handle with a see-through hole.
Light (one key, a low warm sun from the upper right, slightly behind the viewer's shoulder): flat tone bands (no dither), a warm rim on the lit edge,
a cool violet fill on the side away from the sun, a warm bounce under the belly, a copper specular cluster. The outline is on the OUTER silhouette only
and is the darker twin of the tone next to it (a deep plum on the shadow side, a warm brown on the lit side); parts inside are separated by one dark line."""
import math
import numpy as np
from palette3 import P
import face3

L = np.array([0.80, 0.44, 0.40]); L = L / np.linalg.norm(L)
RANK = {"k0": 1, "kfill": 2, "k1": 3, "k2": 4, "k3": 5, "k4": 6, "krim": 7, "kspec": 8}


def dil4(A):
    B = A.copy()
    B[1:, :] |= A[:-1, :]; B[:-1, :] |= A[1:, :]; B[:, 1:] |= A[:, :-1]; B[:, :-1] |= A[:, 1:]
    return B


def tones(d, nx, ny, nz, breath, flat=False):
    """-> palette-name index array: 0 k0, 1 kfill, 2 k1, 3 k2, 4 k3, 5 k4, 6 krim, 7 kspec"""
    b = 0.025 * breath
    idx = np.full(d.shape, 3, int)
    idx[d > 0.70 + b] = 4
    idx[d > 0.92 + b] = 5
    idx[d < 0.32 + b] = 2
    idx[d < 0.14 + b] = 1
    idx[d < -0.45 + b] = 0
    idx[(ny < -0.55) & (idx <= 1)] = 2                                    # warm bounce from the sand under the belly
    idx[(nz < 0.38) & (nx < -0.45) & (idx <= 2)] = 1                       # cool sky fill on the shadow edge
    idx[(nz < 0.40) & ((nx * 0.80 + ny * 0.60) > 0.55) & (d > -0.05)] = 6  # warm rim on the lit edge
    idx[d > 0.985] = 7
    return idx


NAMES = ["k0", "kfill", "k1", "k2", "k3", "k4", "krim", "kspec"]
COLS = np.array([P[n] for n in NAMES], np.uint8)
RK = np.array([RANK[n] for n in NAMES])


class Canvas:
    def __init__(self, shape):
        self.rgb = np.zeros(shape + (3,), np.uint8)
        self.rank = np.zeros(shape, int)
        self.mask = np.zeros(shape, bool)

    def paint(self, m, idx, sep_line=True):
        if sep_line and self.mask.any():
            ring = dil4(m) & ~m & self.mask
            self.rgb[ring] = P["k0"]; self.rank[ring] = 1
        self.rgb[m] = COLS[idx[m]]
        self.rank[m] = RK[idx[m]]
        self.mask |= m


def draw_hero(img, fx, fy, a, sx, sy, tilt, breath, turn, gx, expr, closed, half, size, smear=False):
    """draws into img (H, W, 3); returns dict(mask=(y0,y1,x0,x1,bool box), face=(cx, cy, sprite), ...)"""
    Hh, Ww, _ = img.shape
    reach = int(a * 3.6)
    x0, x1 = max(0, int(fx - reach)), min(Ww, int(fx + reach))
    y0, y1 = max(0, int(fy - reach * 1.3)), min(Hh, int(fy + a * 0.7))
    Xi, Yi = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
    dx = Xi + 0.5 - fx
    dy = fy - (Yi + 0.5)
    th = math.radians(tilt)
    u0 = dx * math.cos(th) - dy * math.sin(th)
    v0 = dx * math.sin(th) + dy * math.cos(th)
    u, v = u0 / sx, v0 / sy
    K = Canvas(u.shape)

    # ---- turn: the body yaws, so the spout and the handle swing (their sideways reach shrinks with cos(yaw)); the face does NOT slide
    tc = math.cos(math.radians(turn * 55.0))
    # ---- bail handle: an arch over the lid from shoulder to shoulder (a kettle, not a teapot), drawn first (behind)
    hw_, hh_, hcv = 0.80 * a * tc, 1.0 * a, 1.38 * a
    qh = np.sqrt((u / hw_) ** 2 + ((v - hcv) / hh_) ** 2)
    ht = 0.085
    mh = (np.abs(qh - 1.0) <= ht) & (v >= hcv - 0.02 * a)
    s_ = np.clip((qh - 1.0) / ht, -1, 1)
    nzh = np.sqrt(1 - s_ * s_)
    ang = np.arctan2((v - hcv) / hh_, u / hw_)
    nxh, nyh = np.cos(ang) * s_, np.sin(ang) * s_
    K.paint(mh, tones(nxh * L[0] + nyh * L[1] + nzh * L[2], nxh, nyh, nzh, breath), sep_line=False)

    # ---- spout: a goose-neck from the lower left of the body up and out, ending in a dark opening
    pts = np.array([(-0.72 * tc, 0.42), (-1.12 * tc, 0.72), (-1.38 * tc, 1.22), (-1.52 * tc, 1.78)]) * a
    wid = np.array([0.40, 0.28, 0.20, 0.15]) * a
    best = np.full(u.shape, 1e9); bs = np.zeros(u.shape); bpx = np.zeros(u.shape); bpy = np.zeros(u.shape); bt = np.zeros(u.shape)
    for i in range(len(pts) - 1):
        p0, p1 = pts[i], pts[i + 1]
        seg = p1 - p0; ln2 = float((seg ** 2).sum())
        t = np.clip(((u - p0[0]) * seg[0] + (v - p0[1]) * seg[1]) / ln2, 0, 1)
        qx, qy = p0[0] + t * seg[0], p0[1] + t * seg[1]
        dd = np.hypot(u - qx, v - qy)
        w = wid[i] + t * (wid[i + 1] - wid[i])
        sign = np.sign((u - qx) * (-seg[1]) + (v - qy) * seg[0] + 1e-9)
        better = dd / w < best
        best = np.where(better, dd / w, best)
        bs = np.where(better, sign * np.minimum(dd / w, 1), bs)
        bt = np.where(better, i + t, bt)
        sl = math.sqrt(ln2)
        bpx = np.where(better, -seg[1] / sl, bpx); bpy = np.where(better, seg[0] / sl, bpy)
    msp = (best <= 1.0) & (bt < 2.93)
    nzs = np.sqrt(np.maximum(0, 1 - bs * bs))
    nxs, nys = bpx * bs, bpy * bs
    K.paint(msp, tones(nxs * L[0] + nys * L[1] + nzs * L[2], nxs, nys, nzs, breath), sep_line=False)
    # the opening: a dark ellipse across the end of the spout, perpendicular to its direction
    tip = pts[-1]
    dirv = (pts[-1] - pts[-2]); dirv = dirv / np.linalg.norm(dirv)
    perp = np.array([-dirv[1], dirv[0]])
    ra = (u - tip[0]) * dirv[0] + (v - tip[1]) * dirv[1]
    rp = (u - tip[0]) * perp[0] + (v - tip[1]) * perp[1]
    mo = ((ra / (0.12 * a)) ** 2 + (rp / (0.165 * a)) ** 2 <= 1.0)
    K.rgb[mo] = P["k0"]; K.mask |= mo; K.rank[mo] = 1
    lip = ((ra / (0.20 * a)) ** 2 + (rp / (0.215 * a)) ** 2 <= 1.0) & ~mo & (ra > -0.02 * a) & msp
    K.rgb[lip] = P["krim"]; K.rank[lip] = 7

    # ---- body: a round belly with a shoulder (superellipse), wide and sitting on a flat base
    cvv = 0.78 * a
    nx, ny = u / a, (v - cvv) / (0.78 * a)
    sp = np.abs(nx) ** 2.5 + np.abs(ny) ** 2.5
    mb = (sp <= 1.0) & (v >= 0)
    r2 = np.minimum(1.0, nx * nx + ny * ny)
    nz = np.sqrt(1 - r2)
    d = nx * L[0] + ny * L[1] + nz * L[2]
    ib = tones(d, nx, ny, nz, breath)
    K.paint(mb, ib)
    foot = mb & (v < 0.09 * a) & (ib >= 2)                                  # the base band: one tone darker so it sits on its foot
    K.rgb[foot] = COLS[np.clip(ib[foot] - 1, 0, 7)]; K.rank[foot] = RK[np.clip(ib[foot] - 1, 0, 7)]

    # ---- lid: a collar ring sitting in the rim, a shallow dome on it, a knob
    lcv = 1.50 * a
    cx_, cy_ = u / (0.66 * a), (v - lcv) / (0.12 * a)
    mc = (cx_ ** 2 + cy_ ** 2 <= 1)
    dcol = np.where(u > 0.1 * a, 3, np.where(u > -0.28 * a, 2, 1)) + np.where(cy_ > 0.2, 1, 0)
    K.paint(mc, np.clip(dcol, 0, 7))
    dx_, dy_ = u / (0.54 * a), (v - (lcv + 0.02 * a)) / (0.34 * a)
    ml = (dx_ ** 2 + dy_ ** 2 <= 1) & (v >= lcv + 0.02 * a)
    nzl = np.sqrt(np.maximum(0, 1 - dx_ ** 2 - dy_ ** 2))
    dl = dx_ * L[0] + dy_ * L[1] + nzl * L[2] + 0.04
    K.paint(ml, tones(dl, dx_, dy_, nzl, breath))
    kc = (0.0, lcv + 0.40 * a); kr = max(2.0, 0.15 * a)
    kd = np.hypot(u - kc[0], v - kc[1])
    mk = kd <= kr
    nxk, nyk = (u - kc[0]) / kr, (v - kc[1]) / kr
    nzk = np.sqrt(np.maximum(0, 1 - nxk ** 2 - nyk ** 2))
    dk = nxk * L[0] + nyk * L[1] + nzk * L[2]
    K.paint(mk, np.where(dk > 0.55, 5, np.where(dk > 0.0, 4, 3)))

    # ---- outer silhouette outline: the darker twin of the tone next to it
    m = K.mask
    ring = dil4(m) & ~m
    nb = np.zeros(m.shape, int)
    for sh in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        r = np.roll(K.rank, sh, axis=(0, 1))
        nb = np.maximum(nb, r)
    # np.roll wraps; the box is padded enough that the wrap row/col is empty
    lit = nb >= 4
    K.rgb[ring & lit] = P["kout2"]; K.rgb[ring & ~lit] = P["kout"]
    outline = ring
    full = m | ring

    if smear:                                                                # speed lines under the kettle
        for k in range(-2, 3):
            xx = int(round(fx + k * a * 0.32 - x0))
            for j in range(int(a * 0.5)):
                yy = int(round(fy + a * 0.15 - y0)) + j + abs(k) * 2
                if 0 <= yy < K.rgb.shape[0] and 0 <= xx < K.rgb.shape[1] and (j % 3) != 2 and not full[yy, xx]:
                    K.rgb[yy, xx] = P["d0"]; full[yy, xx] = True

    # ---- face: re-placed against the body every frame, whole art pixels, symmetric about its own centre column
    fu, fv = 0.0, 0.92 * a
    fxs, fys = fu * sx, fv * sy
    sxp = fxs * math.cos(th) + fys * math.sin(th)
    syp = -fxs * math.sin(th) + fys * math.cos(th)
    cx, cy = int(round(fx + sxp)), int(round(fy - syp))
    shrink = 1 if abs(turn) >= 0.5 else 0
    spr = face3.sprite(size, expr, closed, half, gx if expr not in ("impact",) else 0, shrink)
    # keep the whole face on the body: nudge the face centre toward the body's middle column if an outer eye pixel would leave the body
    bm = (mb | mc | ml)
    for _ in range(4):
        bad = 0
        for (dxp, dyp, c, l) in spr["px"]:
            if l in ("eyeL", "eyeR"):
                xx, yy = cx + dxp - x0, cy + dyp - y0
                if 0 <= yy < bm.shape[0] and 0 <= xx < bm.shape[1] and not bm[yy, xx]:
                    bad += 1
        if not bad:
            break
        cx += -1 if cx > fx else 1
    for (dxp, dyp, c, l) in spr["px"]:
        xx, yy = cx + dxp - x0, cy + dyp - y0
        if 0 <= yy < K.rgb.shape[0] and 0 <= xx < K.rgb.shape[1]:
            K.rgb[yy, xx] = P[c]
            full[yy, xx] = True
    sub = img[y0:y1, x0:x1]
    sub[full] = K.rgb[full]
    gap = 99
    for (dxp, dyp, c, l) in spr["px"]:
        if l in ("eyeL", "eyeR"):
            xx, yy = cx + dxp - x0, cy + dyp - y0
            if 0 <= yy < mb.shape[0]:
                row = mb[yy]
                l_ = 0
                while xx - l_ - 1 >= 0 and row[xx - l_ - 1]:
                    l_ += 1
                r_ = 0
                while xx + r_ + 1 < row.shape[0] and row[xx + r_ + 1]:
                    r_ += 1
                gap = min(gap, l_ if (xx - l_ - 1) >= 0 else 99, r_ if (xx + r_ + 1) < row.shape[0] else 99)
    return dict(gap=gap, box=(y0, y1, x0, x1), mask=full, face=(cx, cy, spr), body_mask=mb | mc | ml | mh | msp)
