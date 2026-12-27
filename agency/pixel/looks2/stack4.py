"""stack4.py - L4: a sprite-STACKED kettle. Our own implementation: the kettle is a voxel volume sliced into horizontal layers; each frame
every layer is rotated by the camera/hero angle (nearest sampling, plane squashed by sin(elevation)), shaded with a fixed world light
from its rotated normal, and the layers are stacked with a fixed vertical offset per layer. The beach is 2D layers with parallax."""
import math
import numpy as np
from palette2 import P
import hero2d
from hero2d import L as LIGHT, _bands, draw_face, dil4

LV = np.array([LIGHT[0], LIGHT[2], LIGHT[1]])     # world light: x right, y toward camera, z up


def blur3(a):
    for ax in (0, 1, 2):
        a = (np.roll(a, 1, ax) + a + np.roll(a, -1, ax)) / 3.0
    return a


class Stack:
    def __init__(self, a=26):
        self.a = a
        N = int(a * 3.9) | 1
        Z = int(a * 2.45)
        self.N, self.Z = N, Z
        c = N // 2
        zz, yy, xx = np.mgrid[0:Z, 0:N, 0:N]
        x, y, z = (xx - c).astype(float), (yy - c).astype(float), zz + 0.5
        mat = np.full((Z, N, N), -1, int)
        rr = np.hypot(x, y)
        # handle (3)
        hc = (0.80 * a, 0.95 * a); rm, ht = 0.62 * a, 0.13 * a
        ring = np.hypot(np.hypot(x - hc[0], z - hc[1]) - rm, y)
        mat[(ring <= ht + 0.6) & (x - hc[0] > -0.05 * a)] = 3
        # spout (0): a tube along the polyline in the x-z plane
        pts = np.array([(-0.70, 0.38), (-1.05, 0.62), (-1.40, 1.02), (-1.62, 1.42)]) * a
        wid = np.array([0.36, 0.30, 0.22, 0.15]) * a
        for i in range(3):
            p0, p1 = pts[i], pts[i + 1]
            seg = p1 - p0; ln2 = (seg ** 2).sum()
            t = np.clip(((x - p0[0]) * seg[0] + (z - p0[1]) * seg[1]) / ln2, 0, 1)
            dd = np.sqrt((x - (p0[0] + t * seg[0])) ** 2 + (z - (p0[1] + t * seg[1])) ** 2 + y ** 2)
            mat[dd <= wid[i] + t * (wid[i + 1] - wid[i])] = 0
        # body (0)
        sp = (rr / a) ** 2.4 + (np.abs(z - 0.95 * a) / (0.95 * a)) ** 2.4
        mat[sp <= 1.0] = 0
        # lid (1), knob (2)
        lid = (rr / (0.58 * a)) ** 2 + ((z - 1.80 * a) / (0.38 * a)) ** 2
        mat[(lid <= 1) & (z >= 1.76 * a)] = 1
        mat[np.sqrt(rr ** 2 + (z - 2.20 * a) ** 2) <= max(1.8, 0.15 * a)] = 2
        mat[(mat == 0) & (z > 1.66 * a) & (z < 1.78 * a) & (rr > 0.50 * a)] = 4          # the seam under the lid
        self.mat = mat
        occ = (mat >= 0).astype(float)
        b = blur3(blur3(occ))
        gz, gy, gx = np.gradient(b)
        n = -np.stack([gx, gy, gz], 0)
        n /= np.maximum(np.linalg.norm(n, axis=0), 1e-6)
        self.n = n.astype(np.float32)
        self.occ = mat >= 0
        self.ramps = {0: [P[f"copper{i}"] for i in range(5)], 1: [P["copper1"], P["copper2"], P["copper3"], P["copper4"], P["copper4"]], 4: [P["copper0"], P["copper0"], P["copper0"], P["copper1"], P["copper1"]],
                      2: [P["orange"], P["orange"], P["yellow"], P["white"], P["white"]], 3: [P["copper0"], P["copper0"], P["copper1"], P["copper2"], P["copper3"]]}
        self.rampArr = np.array([np.array(self.ramps[k], np.uint8) for k in range(5)])

    def sprite(self, psi_deg, sx, sy, tilt, breath, el_deg=27.0, size=(132, 150), origin=(66, 128)):
        """-> (rgb (H,W,3), mask (H,W)) of the stacked kettle seen at yaw psi, feet-bottom-centre at origin"""
        N, Z, a = self.N, self.Z, self.a
        SW, SH = size
        ox, oy = origin
        el = math.radians(el_deg)
        ky, kz = math.sin(el), math.cos(el) * sy
        th = -math.radians(psi_deg)
        ct, st_ = math.cos(th), math.sin(th)
        py, px = np.mgrid[0:SH, 0:SW]
        rx = (px - ox + 0.5) / sx
        ry = (py - oy + 0.5) / (ky * sx)
        x = rx * ct + ry * st_
        y = -rx * st_ + ry * ct
        ix = np.round(x + N / 2 - 0.5).astype(int); iy = np.round(y + N / 2 - 0.5).astype(int)
        ok = (ix >= 0) & (ix < N) & (iy >= 0) & (iy < N)
        ix = np.clip(ix, 0, N - 1); iy = np.clip(iy, 0, N - 1)
        occ = self.occ[:, iy, ix] & ok[None]
        mat = self.mat[:, iy, ix]
        nv = self.n[:, :, iy, ix]                                      # (3, Z, SH, SW)
        # rotate the normal by the yaw about z (model -> screen frame): x' = nx cos - ny sin, y' = nx sin + ny cos (same mapping as positions)
        nxp = nv[0] * math.cos(-th) - nv[1] * math.sin(-th)
        nyp = nv[0] * math.sin(-th) + nv[1] * math.cos(-th)
        nzp = nv[2]
        d = nxp * LV[0] + nyp * LV[1] + nzp * LV[2] + 0.10
        nzv = nyp * math.cos(el) + nzp * math.sin(el)                  # toward the camera
        rgb = np.zeros((SH, SW, 3), np.uint8)
        alpha = np.zeros((SH, SW), bool)
        shear = math.tan(math.radians(tilt))
        for k in range(Z):
            m = occ[k]
            if not m.any():
                continue
            idx = _bands(d[k], nzv[k], nxp[k], nzp[k], None, breath, px, py, bounce=False)
            cols = self.rampArr[np.clip(mat[k], 0, 4), idx]
            sh = int(round((k + 0.5) * kz))
            sxh = int(round(shear * sh))
            ys0 = sh
            if ys0 >= SH:
                break
            mm = m[ys0:]; cc = cols[ys0:]
            if sxh:
                mm = np.roll(mm, sxh, axis=1); cc = np.roll(cc, sxh, axis=1)
            region = rgb[:SH - ys0]; ra = alpha[:SH - ys0]
            region[mm] = cc[mm]; ra[mm] = True
        return rgb, alpha


def draw_stack_hero(img, stack, fx, fy, psi, sx, sy, tilt, breath, gx, gy, expr, closed, half, turn_eff, smear=False):
    SW, SH, ox, oy = 132, 150, 66, 128
    rgb, al = stack.sprite(psi, sx, sy, tilt, breath, size=(SW, SH), origin=(ox, oy))
    ring = dil4(al) & ~al
    rgb[ring] = P["ink"]
    # face as a 2D sprite on the front of the body
    a = stack.a
    ps = math.radians(psi)
    if math.cos(ps) > 0.22:
        fxs = a * 0.93 * math.sin(ps) * sx
        fys = 0.98 * a * math.cos(math.radians(27)) * sy
        ysq = a * 0.93 * math.cos(ps) * math.sin(math.radians(27)) * sx
        cx, cy = ox + fxs + math.tan(math.radians(tilt)) * fys, oy - fys + ysq - 3
        draw_face(rgb, cx, cy, a * (0.5 + 0.5 * sy), turn_eff, gx, gy, expr, closed, half, 0, 0)
    # blit
    H, W, _ = img.shape
    x0, y0 = int(round(fx - ox)), int(round(fy - oy))
    xs0, ys0 = max(0, x0), max(0, y0)
    xs1, ys1 = min(W, x0 + SW), min(H, y0 + SH)
    if xs1 <= xs0 or ys1 <= ys0:
        return
    m = (al | ring)[ys0 - y0:ys1 - y0, xs0 - x0:xs1 - x0]
    sub = img[ys0:ys1, xs0:xs1]
    sub[m] = rgb[ys0 - y0:ys1 - y0, xs0 - x0:xs1 - x0][m]
