"""bake3.py - the WORLD textures of M3: the sand as palette indices on the ground plane (1 texel = 1 art pixel at the hero's depth = 1/32 world unit),
palette lookup texture (lit / shadow / half-shadow / deep twin), the object layout and the face sprites. Everything palette-locked, nearest, no mipmaps."""
import math, sys, base64
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks2"))
import palette3 as PA
import face3, facekit

TEX_W, TEX_H, X0, Z0, TXL = 1080, 1200, -9.0, -10.0, 60.0      # 60 texels per world unit = 1 texel per art pixel at the hero's depth (camera at 10 units)
KS = TXL / 32.0     # texels, texels, world x0, z0, texels per unit

LAYOUT = dict(
    shells=[[-1.6, 1.9, 0.30, 0.9], [0.6, 2.5, 0.34, 2.2], [2.0, -1.3, 0.26, 4.0], [1.7, 0.9, 0.24, 5.1]],
    spirals=[[-0.9, 0.7, 0.17], [2.3, 1.6, 0.19], [-2.3, -0.4, 0.14]],
    starfish=[-1.5, -0.9], driftwood=[-2.4, 0.9],
    pebbles=[],
)
_r = np.random.default_rng(21)
for (cx, cz, n) in ((-0.3, -1.6, 5), (-2.0, 2.0, 5), (1.9, 0.6, 4), (0.3, 3.0, 4)):
    for _ in range(n):
        LAYOUT["pebbles"].append([round(float(cx + (_r.random() - 0.5) * 1.2), 3), round(float(cz + (_r.random() - 0.5) * 0.8), 3), round(float(0.08 + _r.random() * 0.10), 3)])
ROCK = (0.8, -0.4, 1.55)


def unif(shape, sigma, seed):
    r = np.random.default_rng(seed).random(shape)
    g = gaussian_filter(r, sigma, mode="wrap")
    o = np.argsort(g.ravel()); out = np.empty(g.size); out[o] = (np.arange(g.size) + 0.5) / g.size
    return out.reshape(shape)


def bake_sand():
    H, W = TEX_H, TEX_W
    r, c = np.mgrid[0:H, 0:W]
    Z = Z0 + (r + 0.5) / TXL
    X = X0 + (c + 0.5) / TXL
    t = np.clip((Z + 8.0) / 16.0, 0, 1)
    import os
    n1 = unif((H, W), float(os.environ.get('M3_S1', '26.0')), 201); n2 = unif((H, W), float(os.environ.get('M3_S2', '11.0')), 202)
    pool = np.exp(-(((X - 0.4) / 3.4) ** 2 + ((Z + 0.1) / 2.4) ** 2))      # the warm pool of light on the sand around the kettle (low sun from the right)
    field = 0.55 * n1 + 0.25 * n2 + 0.15 * ((X - X0) / 18.0 - 0.5) + 0.62 * pool - 0.10
    near = (t + 0.045 * np.sin(2 * math.pi * X / 14.0 + 1.3)) > 0.26
    fore = np.clip((t - 0.45) / 0.55, 0, 1)
    f2 = field - 0.60 * fore
    f2 = np.where(near, f2, 0.70 * n1 + 0.15 + 0.40 * pool + 0.1 * ((X - X0) / 18.0 - 0.5))       # far sand: big flat clusters only (smaller ones are sub-pixel and would crawl)
    lv = np.where(f2 < 0.02, 0, np.where(f2 < 0.34, 1, np.where(f2 < 0.74, 2, 3)))
    NN = {True: ["sa3", "sa2", "sa1", "sa0"], False: ["fs2", "fs2", "fs1", "fs0"]}
    idx = np.zeros((H, W), np.int32)
    for k in range(4):
        idx[near & (lv == k)] = PA.INDEX[NN[True][k]]
        idx[~near & (lv == k)] = PA.INDEX[NN[False][k]]
    # ripples (only where the ground is closer than z = -6: farther they would be sub-pixel and shimmer)
    rng = np.random.default_rng(11)
    names = {PA.INDEX[n]: n for n in ("sa0", "sa1", "sa2", "sa3", "fs0", "fs1", "fs2")}
    light = {"sa3": "sa2", "sa2": "sa1", "sa1": "sa0", "sa0": "sa0", "fs2": "fs1", "fs1": "fs0", "fs0": "fs0"}
    dark = {"sa0": "sa1", "sa1": "sa2", "sa2": "sa3", "sa3": "sa3", "fs0": "fs1", "fs1": "fs2", "fs2": "fs2"}
    import os
    for _ in range(int(os.environ.get('M3_RIPPLES', '70'))):
        y = int(rng.uniform((float(os.environ.get('M3_RZ', '-2.0')) - Z0) * TXL, (4.5 - Z0) * TXL)); x = int(rng.uniform(0, W))
        tt = float(t[y, x])
        L_ = int(rng.uniform(12, 34) * 1.25 * KS * (0.7 + 0.7 * tt))
        amp = rng.uniform(0.6, 1.8) * 1.25 * KS; ph = rng.uniform(0, 6.28)
        thick = int(os.environ.get('M3_RT', '5')) + int(tt * 1.4)
        for i in range(L_):
            xx = x + i
            if xx >= W or i < 2 or i > L_ - 3:
                continue
            yy = y + int(round(amp * math.sin(i / max(4.0, L_ / 2.2) + ph)))
            if not (2 <= yy < H - 3):
                continue
            for j in range(thick):
                b2 = names.get(int(idx[yy - 1 - j, xx]))
                if b2:
                    idx[yy - 1 - j, xx] = PA.INDEX[light[b2]]
            for j in range(thick):
                b3 = names.get(int(idx[yy + 1 + j, xx]))
                if b3:
                    idx[yy + 1 + j, xx] = PA.INDEX[dark[b3]]
    # pits
    for _ in range(260):
        y = int(rng.uniform((-1.0 - Z0) * TXL, H - 8)); x = int(rng.uniform(2, W - 12))
        w_ = int(rng.integers(3, 7)); idx[y:y + 2, x:x + w_] = PA.INDEX["sa3" if rng.random() < 0.6 else "sa0"]
    # contact shadows (AO) baked as the deep twin, a 3 texel ring around the footprint of every object that touches the ground
    def ring(cx, cz, rad, width):
        d = np.hypot(X - cx, (Z - cz) * 1.0) / rad
        m = (d >= 1.0) & (d <= 1.0 + width / (rad * TXL)) & (np.hypot(X - cx, Z - cz) >= rad)
        return m
    deep = {}
    for n in ("sa0", "sa1", "sa2", "sa3", "fs0", "fs1", "fs2"):
        deep[PA.INDEX[n]] = PA.INDEX.get(n + "_ss", PA.INDEX[n + "_s"] if n + "_s" in PA.INDEX else PA.INDEX[n])
    lut = np.arange(256)
    for k, v in deep.items():
        lut[k] = v
    objs = [(ROCK[0], ROCK[1], ROCK[2], 5.0)]
    objs += [(x, z, s * 0.9, 3.0) for (x, z, s, _) in LAYOUT["shells"]] + [(x, z, s * 0.8, 3.0) for (x, z, s) in LAYOUT["spirals"]] + [(x, z, s * 1.2, 3.0) for (x, z, s) in LAYOUT["pebbles"]]
    objs.append((LAYOUT["starfish"][0], LAYOUT["starfish"][1], 0.4, 3.0))
    m = np.zeros((H, W), bool)
    for (cx, cz, rad, w) in objs:
        d = np.hypot(X - cx, Z - cz)
        m |= (d > rad * 0.98) & (d <= rad + w / TXL)
    idx[m] = lut[idx[m]]
    return idx.astype(np.uint8)


def palette_tex():
    n = len(PA.NAMES)
    tex = np.zeros((4, 256, 4), np.uint8)
    for i, nm in enumerate(PA.NAMES):
        c = PA.P[nm]
        s = PA.P.get(nm + "_s", c)
        m = PA.P.get(nm + "_m", s)
        d = PA.P.get(nm + "_ss", s)
        for row, col in enumerate((c, s, m, d)):
            tex[row, i] = (*col, 255)
    return tex


FBOX = ('eyeL', 'eyeR', 'browL', 'browR', 'mouth')      # eyes + brows + mouth: the box the body highlight must keep clear of


def face_variants(timeline):
    out = {}
    for st in timeline:
        gx = 0 if st["expr"] == "impact" else st["gx"]
        for shrink in range(0, 4):
            key = f"{st['expr']}|{int(st['closed'])}|{int(st['half'])}|{gx}|{shrink}"
            if key in out:
                continue
            spr = facekit.for_state(st["expr"], bool(st["closed"]), bool(st["half"]), gx, shrink)
            out[key] = dict(px=[[x, y, PA.INDEX[c]] for (x, y, c, l) in spr["px"]], eyes=[[x, y] for (x, y, c, l) in spr["px"] if l in ("eyeL", "eyeR")],
                         box=[min(x for (x, y, c, l) in spr["px"] if l in FBOX), max(x for (x, y, c, l) in spr["px"] if l in FBOX), min(y for (x, y, c, l) in spr["px"] if l in FBOX), max(y for (x, y, c, l) in spr["px"] if l in FBOX)])
    return out


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
