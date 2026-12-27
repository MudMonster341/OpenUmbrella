"""hero2d.py - the kettle drawn analytically at the native art grid (no resampling): every pixel is evaluated in the kettle's own
(u, v) space, so squash/stretch and tilt are exact and the shading is a stepped Lambert (3-4 bands, a specular pixel and a rim light on
the sun-facing edge). The face is a crisp 2D sprite layer in whole art pixels, shifted/squashed by `turn`."""
import math
import numpy as np
from palette2 import P

L = np.array([0.55, 0.62, 0.56])           # light from upper right, in front (sun is on the right of the frame)
INK = P["ink"]


def dil4(A):
    B = A.copy()
    B[1:, :] |= A[:-1, :]; B[:-1, :] |= A[1:, :]; B[:, 1:] |= A[:, :-1]; B[:, :-1] |= A[:, 1:]
    return B


def _bands(d, nz, nx, ny, ramp, breath, X, Y, bounce=True, rim=True):
    """d: lambert array. ramp: [dark, shade, mid, hi, spec]. returns colour index array 0..4 per pixel"""
    b = 0.03 * breath
    idx = np.ones(d.shape, int)                                   # shade
    idx[d > 0.28 + b] = 2
    hi = d > 0.76 + b
    chk = ((X + Y) & 1) == 0
    near = np.abs(d - (0.76 + b)) < 0.07
    idx[hi] = 3
    idx[near & ~chk & hi] = 2                                      # a dither seam at the hi/mid boundary
    idx[d < -0.30 - b] = 0
    if bounce:
        idx[(ny < -0.62) & (idx == 0)] = 1                          # warm bounce from the sand underneath
    idx[d > 0.965] = 4
    if rim:
        idx[(nz < 0.30) & ((nx * 0.75 + ny * 0.66) > 0.50) & (d > -0.1)] = 4
    return idx


def _paint(canvas, mask, colours, idx):
    ring = dil4(mask) & ~mask
    canvas[ring] = INK
    cols = np.array(colours, np.uint8)
    canvas[mask] = cols[idx[mask]]


def face_params(a):
    ew = max(3, int(round(a * 0.19)))
    eh = max(4, int(round(a * 0.27)))
    return dict(ew=ew, eh=eh, pw=max(2, int(round(ew * 0.62))), ph=max(2, int(round(eh * 0.5))), mw=max(4, int(round(a * 0.24))))


def draw_face(cv, cx, cy, a, turn, gx, gy, expr, closed, half, ox, oy):
    """draw into canvas cv (bbox array); cx, cy centre of the face in screen px; ox, oy bbox origin"""
    fp = face_params(a)
    ew, eh = fp["ew"], fp["eh"]
    sep = a * 0.40
    col_w, col_i = P["white"], INK

    def px(x, y, c):
        x, y = int(x) - ox, int(y) - oy
        if 0 <= y < cv.shape[0] and 0 <= x < cv.shape[1]:
            cv[y, x] = c

    def rect(x0, y0, w, h, c):
        for j in range(h):
            for i in range(w):
                px(x0 + i, y0 + j, c)

    eyes = []
    for side in (-1, 1):
        far = (side == -1 and turn > 0) or (side == 1 and turn < 0)
        w = max(2, int(round(ew * (1 - 0.40 * abs(turn))))) if far else ew
        ex = int(round(cx + side * sep * (1 - 0.18 * abs(turn))))
        eyes.append((side, ex, w))
    ey = int(round(cy - a * 0.10))
    hh = eh + (2 if expr == "shocked" else 0)
    for side, ex, w in eyes:
        x0, y0 = ex - w // 2, ey - hh // 2
        if expr == "impact":                                            # > < eyes
            for k in range(-2, 3):
                xx = ex - 1 + (2 - abs(k)) if side == -1 else ex + 1 - (2 - abs(k))
                px(xx, ey + k, col_i); px(xx + (-1 if side == -1 else 1), ey + k, col_i)
            continue
        if closed:
            for i in range(-1, w + 1):
                px(x0 + i, ey, col_i)
            px(x0 - 1, ey - 1, col_i); px(x0 + w, ey - 1, col_i)
            continue
        h2 = hh
        yy0 = y0
        if half:
            h2 = max(2, hh // 2); yy0 = y0 + (hh - h2)
        rect(x0 - 1, yy0 - 1, w + 2, h2 + 2, col_i)
        rect(x0, yy0, w, h2, col_w)
        if w >= 3 and h2 >= 4:                                         # rounded corners
            for (cxx, cyy) in ((x0 - 1, yy0 - 1), (x0 + w, yy0 - 1), (x0 - 1, yy0 + h2), (x0 + w, yy0 + h2)):
                pass
        pw = min(fp["pw"], w); ph = min(fp["ph"] + (0 if expr != "shocked" else -1), h2)
        pxl = x0 + int(round((w - pw) * (0.5 + 0.5 * gx * (1 if far is False else 0.6))))
        pyl = yy0 + int(round((h2 - ph) * (0.5 + 0.35 * gy)))
        if expr == "shocked":
            pw, ph = max(2, pw - 1), max(2, ph - 1)
            pxl = x0 + (w - pw) // 2 + int(gx > 0) * (1 if w - pw > 1 else 0)
            pyl = yy0 + (h2 - ph) // 2
        rect(pxl, pyl, pw, ph, col_i)
        if pw >= 2 and ph >= 3:
            px(pxl, pyl, col_w)                                        # glint
    # brows
    by = ey - hh // 2 - 3
    for side, ex, w in eyes:
        if closed or expr == "impact":
            continue
        if expr == "determined":
            for i in range(w + 1):
                px(ex - w // 2 - 1 + i, by + ((i * 2) // max(1, w) if side == -1 else ((w - i) * 2) // max(1, w)), col_i)
        elif expr == "shocked":
            for i in range(w + 1):
                px(ex - w // 2 - 1 + i, by - 1, col_i)
    # cheeks + mouth
    my = int(round(cy + a * 0.38))
    mw = fp["mw"]
    mx = int(round(cx))
    if expr in ("happy",):
        for i in range(-mw // 2, mw // 2 + 1):
            yy = my + (0 if abs(i) >= mw // 2 else 1)
            px(mx + i, yy, col_i)
        px(mx - mw // 2, my - 1, col_i); px(mx + mw // 2, my - 1, col_i)
        cw = max(2, int(a // 9))
        for side in (-1, 1):
            far = (side == -1 and turn > 0) or (side == 1 and turn < 0)
            if far and abs(turn) > 0.5:
                continue
            rect(int(round(cx + side * (sep + ew * 1.1))) - cw // 2, ey + hh // 2 + 2, cw, 2, P["pink"])
    elif expr == "shocked" or expr == "impact":
        r = max(2, mw // 3)
        rect(mx - r, my - 1, 2 * r, 2 * r + 1, col_i)
        rect(mx - r + 1, my, 2 * r - 2, 2 * r - 1, P["oct0"])
    else:                                                             # determined: a small set line
        for i in range(-mw // 3, mw // 3 + 1):
            px(mx + i, my + 1, col_i)


def draw_hero(img, fx, fy, a, sx, sy, tilt, breath, turn, gx, gy, expr, closed, half, smear=False, ox_off=0, ramps=None):
    """draw the kettle with its feet-bottom-centre at (fx, fy) into img (H, W, 3 uint8). a = body radius in px."""
    Hh, Ww, _ = img.shape
    reach = int(a * 3.4)
    x0, x1 = max(0, int(fx - reach)), min(Ww, int(fx + reach))
    y0, y1 = max(0, int(fy - reach * 1.35)), min(Hh, int(fy + a * 0.6))
    if x1 <= x0 or y1 <= y0:
        return
    Xi, Yi = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
    dx = Xi + 0.5 - fx
    dy = fy - (Yi + 0.5)
    th = math.radians(tilt)
    u0 = dx * math.cos(th) - dy * math.sin(th)
    v0 = dx * math.sin(th) + dy * math.cos(th)
    u, v = u0 / sx, v0 / sy
    cv = img[y0:y1, x0:x1].copy()
    cop = [P[f"copper{i}"] for i in range(5)]
    cop_h = [P["copper0"], P["copper0"], P["copper1"], P["copper2"], P["copper3"]]      # handle: a darker ramp
    lid_r = [P["copper1"], P["copper2"], P["copper3"], P["copper4"], P["white"]]
    knob_r = [P["orange"], P["orange"], P["yellow"], P["white"], P["white"]]

    # handle (behind)
    hc = (0.80 * a, 0.95 * a); rm, ht = 0.62 * a, 0.13 * a
    du, dv = u - hc[0], v - hc[1]
    dist = np.hypot(du, dv)
    mh = (np.abs(dist - rm) <= ht) & (du > -0.05 * a) & (v >= 0)
    s = np.clip((dist - rm) / ht, -1, 1)
    nzh = np.sqrt(1 - s * s)
    nxh, nyh = du / np.maximum(dist, 1e-6) * s, dv / np.maximum(dist, 1e-6) * s
    dh = nxh * L[0] + nyh * L[1] + nzh * L[2]
    _paint(cv, mh, cop_h, _bands(dh, nzh, nxh, nyh, cop_h, breath, Xi, Yi, bounce=False))

    # spout
    pts = np.array([(-0.70, 0.38), (-1.05, 0.62), (-1.40, 1.02), (-1.62, 1.42)]) * a
    wid = np.array([0.36, 0.30, 0.22, 0.15]) * a
    best = np.full(u.shape, 1e9); bw = np.zeros(u.shape); bs = np.zeros(u.shape); bpx = np.zeros(u.shape); bpy = np.zeros(u.shape)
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
        sl = math.sqrt(ln2)
        bpx = np.where(better, -seg[1] / sl, bpx); bpy = np.where(better, seg[0] / sl, bpy)
    msp = best <= 1.0
    nzs = np.sqrt(np.maximum(0, 1 - bs * bs))
    nxs, nys = bpx * bs, bpy * bs
    ds = nxs * L[0] + nys * L[1] + nzs * L[2]
    _paint(cv, msp, cop, _bands(ds, nzs, nxs, nys, cop, breath, Xi, Yi, bounce=False))
    tip = (pts[-1][0] - 0.02 * a, pts[-1][1] + 0.10 * a)
    tr = max(1.0, 0.11 * a)
    mt = np.hypot(u - tip[0], (v - tip[1]) * 1.6) < tr
    cv[mt & msp] = INK

    # body
    cvv = 0.95 * a
    nx, ny = u / a, (v - cvv) / (0.95 * a)
    sp = np.abs(nx) ** 2.4 + np.abs(ny) ** 2.4
    mb = (sp <= 1.0) & (v >= 0)
    r2 = np.minimum(1.0, nx * nx + ny * ny)
    nz = np.sqrt(1 - r2)
    d = nx * L[0] + ny * L[1] + nz * L[2]
    ib = _bands(d, nz, nx, ny, cop, breath, Xi, Yi)
    _paint(cv, mb, cop, ib)
    # a darker foot band so the kettle sits on its base
    foot = mb & (v < 0.10 * a)
    cv[foot] = np.array(cop, np.uint8)[np.clip(ib[foot] - 1, 0, 4)]

    # lid
    lcv = 1.80 * a
    lx_, ly_ = u / (0.58 * a), (v - lcv) / (0.38 * a)
    ml = (lx_ ** 2 + ly_ ** 2 <= 1) & (v >= lcv - 0.04 * a)
    r2l = np.minimum(1.0, lx_ ** 2 + ly_ ** 2); nzl = np.sqrt(1 - r2l)
    dl = lx_ * L[0] + ly_ * L[1] + nzl * L[2]
    _paint(cv, ml, lid_r, _bands(dl, nzl, lx_, ly_, lid_r, breath, Xi, Yi, bounce=False))
    # knob
    kc = (0.0, 2.20 * a); kr = max(1.6, 0.15 * a)
    kd = np.hypot(u - kc[0], v - kc[1])
    mk = kd <= kr
    nxk, nyk = (u - kc[0]) / kr, (v - kc[1]) / kr
    nzk = np.sqrt(np.maximum(0, 1 - nxk ** 2 - nyk ** 2))
    dk = nxk * L[0] + nyk * L[1] + nzk * L[2]
    _paint(cv, mk, knob_r, np.where(dk > 0.5, 3, np.where(dk > -0.1, 2, 1)))

    # smear: speed lines under the kettle
    if smear:
        for k in range(-2, 3):
            xx = int(fx + k * a * 0.32 - x0)
            for j in range(int(a * 0.5)):
                yy = int(fy + a * 0.15 - y0) + j + abs(k) * 2
                if 0 <= yy < cv.shape[0] and 0 <= xx < cv.shape[1] and (j % 3) != 2:
                    cv[yy, xx] = P["cream"]

    # face: forward-map the local face centre to screen
    fu, fv = turn * 0.42 * a, 0.98 * a
    fxs = fu * sx; fys = fv * sy
    sxp = fxs * math.cos(th) + fys * math.sin(th)
    syp = -fxs * math.sin(th) + fys * math.cos(th)
    draw_face(cv, fx + sxp, fy - syp, a * (0.5 + 0.5 * sy), turn, gx, gy, expr, closed, half, x0, y0)
    img[y0:y1, x0:x1] = cv
