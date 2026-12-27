"""checks3.py - the self-checks of look test 3, on the RENDERED native-grid frames (not on the generators).
 face_check(img, cx, cy, spr)    -> dict: eye shape masks mirror-identical about the face centre column, level, pupils/highlight, drawn == expected
 palette_check(img)              -> number of pixels not in the palette
 shadow_direction(parts)         -> displacement of each cast shadow's centroid from its object's base"""
import numpy as np
from palette3 import P

PALKEYS = np.array(sorted({(c[0] << 16) | (c[1] << 8) | c[2] for c in P.values()}), np.int64)


def palette_misses(img):
    k = (img[..., 0].astype(np.int64) << 16) | (img[..., 1].astype(np.int64) << 8) | img[..., 2].astype(np.int64)
    i = np.clip(np.searchsorted(PALKEYS, k), 0, len(PALKEYS) - 1)
    return int((PALKEYS[i] != k).sum()), int(len(np.unique(k)))


def face_check(img, cx, cy, spr, gx):
    """absolute eye masks from the sprite; verify against the rendered image"""
    H, W, _ = img.shape
    out = dict(shape_diff=0, pupil_diff=0, level=True, occluded=0, img_diff=0)
    lay = {}
    for (dx, dy, c, l) in spr["px"]:
        lay.setdefault(l, []).append((cx + dx, cy + dy, c))
    # drawn == expected: paint the sprite in drawing order, then compare with the rendered frame (no pixel hidden, clipped or overwritten)
    exp = {}
    for (dx, dy, c, l) in spr["px"]:
        exp[(cx + dx, cy + dy)] = c
    for (x, y), c in exp.items():
        if not (0 <= x < W and 0 <= y < H) or tuple(img[y, x]) != tuple(P[c]):
            out["occluded"] += 1
    eL = {(x, y) for (x, y, c) in lay.get("eyeL", [])}
    eR = {(x, y) for (x, y, c) in lay.get("eyeR", [])}
    mir = {(2 * cx - x, y) for (x, y) in eL}
    out["shape_diff"] = len(mir ^ eR)
    if eL:
        out["level"] = (sorted({y for (_, y) in eL}) == sorted({y for (_, y) in eR}))
    pL = {(x, y) for (x, y, c) in lay.get("pupL", [])}
    pR = {(x, y) for (x, y, c) in lay.get("pupR", [])}
    if gx == 0:
        out["pupil_diff"] = len({(2 * cx - x, y) for (x, y) in pL} ^ pR)
    else:
        out["pupil_diff"] = len({(x + 2 * (sprite_sep(spr)), y) for (x, y) in pL} ^ pR) if False else len({(x - min(a for a, b in pL) + 0, y) for (x, y) in pL} ^ {(x - min(a for a, b in pR) + 0, y) for (x, y) in pR})
    # independent, image-based: every pixel of the left eye (outline, sclera, pupil, highlight) is compared in the RENDERED frame with its mirror pixel about the
    # face centre column. With gaze (gx != 0, parallel gaze) the pupil pixels of both eyes are left out, their shape is checked by pupil_diff above.
    if eL:
        pl = {(x, y) for (x, y, c) in lay.get("pupL", [])}
        pr = {(x, y) for (x, y, c) in lay.get("pupR", [])}
        bad = 0
        for (x, y) in eL | pl:
            mx = 2 * cx - x
            if gx != 0 and ((x, y) in pl or (mx, y) in pr):
                continue
            if not (0 <= x < W and 0 <= mx < W and 0 <= y < H):
                bad += 1
            elif tuple(img[y, x]) != tuple(img[y, mx]):
                bad += 1
        out["img_diff"] = bad
    return out


def shadow_dir(shadow, obj):
    """vector from the object's base centre to the shadow's centroid, in art px"""
    ys, xs = np.nonzero(obj)
    by = ys.max()
    base = xs[ys >= by - 1].mean()
    sy, sx = np.nonzero(shadow)
    if len(sy) == 0:
        return None
    return float(sx.mean() - base), float(sy.mean() - by)


# ---------------------------------------------------------------- shimmer per camera step
def _keys(img):
    return (img[..., 0].astype(np.int32) << 16) | (img[..., 1].astype(np.int32) << 8) | img[..., 2].astype(np.int32)


def _keyset(names):
    s = set()
    for n, c in P.items():
        base = n.split("_")[0]
        if base in names:
            s.add((c[0] << 16) | (c[1] << 8) | c[2])
    return np.array(sorted(s), np.int32)


SAND_K = _keyset(("sa0", "sa1", "sa2", "sa3", "cream", "sand1", "sand2", "sand3"))
ROCK_K = _keyset(("r0", "r1", "r2", "r3", "r4", "rfill", "rrim", "st0", "st1", "st2", "st3", "st4"))


def shimmer_pair(prev, cur, region_keys, bs=16, R=18, tol_keys=None, frac=0.9, rows=(0, 10 ** 9)):
    """share of the pixels of PURE region blocks (sand or rock) of `cur` that are not explained by the best integer shift (|dx|,|dy| <= R) of the same block from `prev`"""
    H, W = cur.shape[:2]
    kp, kc = _keys(prev), _keys(cur)
    mask = np.isin(kc, region_keys)
    mask[:rows[0]] = False; mask[rows[1]:] = False
    nby, nbx = H // bs, W // bs
    mb = mask[:nby * bs, :nbx * bs].reshape(nby, bs, nbx, bs).sum((1, 3)) / float(bs * bs)
    pure = mb >= frac
    if not pure.any():
        return None
    best = np.zeros((nby, nbx), np.int32)
    for dy in range(-R, R + 1):
        rp = np.roll(kp, dy, axis=0)
        for dx in range(-R, R + 1):
            sh = np.roll(rp, dx, axis=1)
            eq = (sh == kc)[:nby * bs, :nbx * bs]
            best = np.maximum(best, eq.reshape(nby, bs, nbx, bs).sum((1, 3)))
    tot = pure.sum() * bs * bs
    return float(1.0 - best[pure].sum() / tot), int(pure.sum())


def shimmer_steps(prevs, curs, **kw):
    out = {"sand": [], "rock": []}
    for p, c in zip(prevs, curs):
        for nm, ks in (("sand", SAND_K), ("rock", ROCK_K)):
            r = shimmer_pair(p, c, ks, **kw)
            if r:
                out[nm].append(r[0])
    res = {}
    for nm, v in out.items():
        res[nm] = dict(n=len(v), mean=round(float(np.mean(v)), 4) if v else None, median=round(float(np.median(v)), 4) if v else None, max=round(float(np.max(v)), 4) if v else None, per_step=[round(x, 3) for x in v])
    return res


KET_K = _keyset(("k0", "kfill", "k1", "k2", "k3", "k4", "krim", "kspec", "kout", "kout2"))


def kettle_bbox(img):
    """bounding box of the kettle's colours in a frame: (ymin, ymax, xmin, xmax, height, count)"""
    m = np.isin(_keys(img), KET_K)
    ys, xs = np.nonzero(m)
    if len(ys) == 0:
        return None
    return [int(ys.min()), int(ys.max()), int(xs.min()), int(xs.max()), int(ys.max() - ys.min() + 1), int(m.sum())]
