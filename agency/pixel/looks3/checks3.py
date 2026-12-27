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
    # highlights follow the light: the same offsets (from each eye's own centre) in both eyes, and they are left out of the mirror comparison
    hL = {(x, y) for (x, y, c) in lay.get("hlL", [])}; hR = {(x, y) for (x, y, c) in lay.get("hlR", [])}
    out["hl_diff"] = 0
    if eL and eR:
        cL = (min(x for x, _ in eL) + max(x for x, _ in eL)) / 2.0; cR = (min(x for x, _ in eR) + max(x for x, _ in eR)) / 2.0
        out["hl_diff"] = len({(x - cL, y) for x, y in hL} ^ {(x - cR, y) for x, y in hR})
    # independent, image-based: every pixel of the left eye (outline, sclera, iris) is compared in the RENDERED frame with its mirror pixel about the face centre column.
    # Highlight pixels are skipped; with gaze (gx != 0, parallel gaze) the iris pixels of both eyes are left out too (their shape is checked by pupil_diff above).
    if eL:
        pl = {(x, y) for (x, y, c) in lay.get("pupL", [])}
        pr = {(x, y) for (x, y, c) in lay.get("pupR", [])}
        bad = 0
        for (x, y) in eL | pl:
            mx = 2 * cx - x
            if (x, y) in hL or (x, y) in hR or (mx, y) in hL or (mx, y) in hR:
                continue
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


ROCKISH_K = _keyset(("r0", "r1", "r2", "r3", "r4", "rfill", "rrim", "st0", "st1", "st2", "st3", "st4"))
OUTL_K = _keyset(("kout", "kout2"))


def base_check(img, kb):
    """landed frames, lower silhouette of the kettle (columns whose lowest kettle pixel is within 14 px of the bottom row):
    (outline_fraction: that lowest pixel is an outline colour, support_fraction: the 2-4 px below it are rock/contact-shadow colours, n_columns)"""
    k = _keys(img)
    ket = np.isin(k, KET_K)
    cols = np.nonzero(ket.any(0))[0]
    o = s_ = n = 0
    for x in cols:
        ys = np.nonzero(ket[:, x])[0]
        yb = ys.max()
        if yb < kb[1] - 14:
            continue
        n += 1
        o += int(k[yb, x] in set(OUTL_K.tolist()))
        below = k[yb + 2:yb + 5, x]
        s_ += int(np.isin(below, ROCKISH_K).mean() >= 0.67) if len(below) else 0
    if n == 0:
        return 0.0, 0.0, 0
    return round(o / n, 3), round(s_ / n, 3), n


# ---------------------------------------------------------------- straight tone edges on the body
TONE_NAMES = ("k0x", "kfill", "k1", "k2", "k3", "k4", "krim", "kspec")
_TONE_LUT = {((c[0] << 16) | (c[1] << 8) | c[2]): TONE_NAMES.index(n) for n, c in P.items() if n in TONE_NAMES}   # k0 is the part-overlap line colour, not a tone, so it is left out


def unpack_mask(b64, W=270, H=480):
    import base64
    bits = np.unpackbits(np.frombuffer(base64.b64decode(b64), np.uint8), bitorder="little")
    return bits[:W * H].reshape(H, W).astype(bool)


def _longest_straight(pts, band=1.2, gap=2.5):
    """longest run (in px along the line) of points that lie within +-band of ONE straight line; brute force over angle and offset"""
    best = 0.0
    for a in np.deg2rad(np.arange(0, 180, 3)):
        t = np.array([np.cos(a), np.sin(a)]); n = np.array([-np.sin(a), np.cos(a)])
        d = pts @ n; s = pts @ t
        for d0 in np.arange(d.min(), d.max() + 0.01, 0.6):
            m = np.abs(d - d0) <= band
            if m.sum() < 2:
                continue
            ss = np.sort(s[m]); br = np.nonzero(np.diff(ss) > gap)[0]
            st = 0
            for b in list(br) + [len(ss) - 1]:
                best = max(best, ss[b] - ss[st]); st = b + 1
    return float(best)


def straight_edge(img, body, skip=None, min_pts=12):
    """Every boundary between two tone steps of the kettle BODY (mask `body`) is traced per tone pair; for each boundary the longest straight run (within +-1.2 px of one line) is measured.
    Returns (longest straight run as a fraction of the body width, run in px, body width): a terminator that follows a round form is an arc and stays near 0.2; a ruler line is 0.35+."""
    from scipy import ndimage as ndi
    if body is None or not body.any():
        return 0.0, 0.0, 0
    k = _keys(img)
    lab = np.full(k.shape, -1, np.int8)
    for key, i in _TONE_LUT.items():
        lab[(k == key) & body] = i
    if skip is not None:
        lab[skip[0]:skip[1], skip[2]:skip[3]] = -1
    ys, xs = np.nonzero(body)
    width = int(xs.max() - xs.min() + 1)
    pairs = {}
    for dy, dx in ((0, 1), (1, 0)):
        a = lab[:lab.shape[0] - dy, :lab.shape[1] - dx]; b = lab[dy:, dx:]
        m = (a >= 0) & (b >= 0) & (a != b)
        yy, xx = np.nonzero(m)
        for y, x in zip(yy, xx):
            key = (min(a[y, x], b[y, x]), max(a[y, x], b[y, x]))
            pairs.setdefault(key, []).append((x + 0.5 * dx, y + 0.5 * dy))
    worst = 0.0
    for key, pl in pairs.items():
        pm = np.zeros(lab.shape, bool)
        for x, y in pl:
            pm[int(y), int(x)] = True
        cl, n = ndi.label(pm, np.ones((3, 3)))
        for c in range(1, n + 1):
            yy, xx = np.nonzero(cl == c)
            if len(yy) < min_pts:
                continue
            worst = max(worst, _longest_straight(np.stack([xx, yy], 1).astype(float)))
    return round(worst / width, 3), round(worst, 1), width


# ---------------------------------------------------------------- fix5: highlights and body values
SPEC_K = _keyset(("kspec",))
RIM_K = _keyset(("krim",))
OUTLINE_K = _keyset(("k0", "kout", "kout2", "gr0", "r0"))      # outline colours (a near grass blade in front of the kettle outlines itself in gr0 on kettle pixels)
FACE_LAYERS = ("eyeL", "eyeR", "browL", "browR", "mouth")


def face_box(spr, cx, cy, grow=2):
    """bounding box (y0, y1, x0, x1; end exclusive) of eyes + brows + mouth of the face sprite, grown by `grow` px"""
    pts = [(cx + p[0], cy + p[1]) for p in spr["px"] if p[3] in FACE_LAYERS]
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    return (min(ys) - grow, max(ys) + grow + 1, min(xs) - grow, max(xs) + grow + 1)


def spec_in_face(img, cx, cy, spr):
    """number of specular pixels (kspec) and of rim-cream pixels (krim) inside the grown face box. Must be 0 (kspec)."""
    y0, y1, x0, x1 = face_box(spr, cx, cy)
    k = _keys(img)[max(0, y0):y1, max(0, x0):x1]
    return int(np.isin(k, SPEC_K).sum()), int(np.isin(k, RIM_K).sum())


def highlight_blobs(img):
    """connected blobs (8-neighbour) of specular colour (kspec) that sit ON the kettle (at least half of their one-pixel ring is a kettle colour; sea glints and sparkles are not): list of sizes"""
    from scipy import ndimage as ndi
    k = _keys(img)
    m = np.isin(k, SPEC_K)
    kt = np.isin(k, KET_K) & ~m
    lab, n = ndi.label(m, np.ones((3, 3)))
    out = []
    for i in range(1, n + 1):
        b = lab == i
        ring = ndi.binary_dilation(b, np.ones((3, 3))) & ~b
        if kt[ring].mean() >= 0.5:
            out.append(int(b.sum()))
    return out


def body_values(img, body, box=None):
    """distinct colours on the body mask (outside the grown face box; the part-overlap line and outline colours are not tones): (count, [names])"""
    k = _keys(img)
    m = body.copy()
    if box is not None:
        m[max(0, box[0]):box[1], max(0, box[2]):box[3]] = False
    m &= ~np.isin(k, OUTLINE_K)
    vals = np.unique(k[m])
    inv = {((c[0] << 16) | (c[1] << 8) | c[2]): n for n, c in P.items() if n in ("k1", "k2", "k3", "k4", "kfill", "krim", "kspec", "k2_s", "k3_s", "k0")}
    return int(len(vals)), [inv.get(int(v), hex(int(v))) for v in vals]


def light_checks(img, cx, cy, spr, body):
    sf, rf = spec_in_face(img, cx, cy, spr)
    nv, names = body_values(img, body, face_box(spr, cx, cy))
    bl = highlight_blobs(img)
    # connected regions (>= 6 px) of each tone on the body outside the face box: a clean ball is 1 shade region + 1 mid region + 1 light region (the fix4 crescent was a 2nd shade region)
    from scipy import ndimage as ndi
    k = _keys(img); m0 = body.copy(); bx = face_box(spr, cx, cy); m0[max(0, bx[0]):bx[1], max(0, bx[2]):bx[3]] = False
    reg = {}
    for nm in ("k1", "k2", "k3"):
        lab, n = ndi.label(m0 & np.isin(k, _keyset((nm,))), np.ones((3, 3)))
        reg[nm] = int(sum(1 for i in range(1, n + 1) if (lab == i).sum() >= 6))
    from scipy import ndimage as ndi
    spk = np.isin(k, SPEC_K); lab, nb = ndi.label(spk, np.ones((3, 3))); bd = ndi.binary_dilation(body, np.ones((3, 3)))
    body_hl = sum(1 for i in range(1, nb + 1) if bd[lab == i].mean() >= 0.5)           # blobs lying on the body (target 1); lid dome, spout and knob highlights are other materials
    ys_, xs_ = np.nonzero(body); x1_ = xs_.max() if len(xs_) else 0; bw_ = (x1_ - xs_.min() + 1) if len(xs_) else 1
    edge = np.zeros_like(body); y0_, y1_ = ys_.min(), ys_.max(); edge[int(y0_):int(y0_ + 0.65 * (y1_ - y0_ + 1)), int(xs_.min()):int(xs_.min() + 0.22 * bw_)] = True
    crescent = int((m0 & edge & np.isin(k, _keyset(("k1",)))).sum())                     # shade-tone pixels in the lit LEFT 22% of the body (fix6: the key light is upper left), upper 65% (the belly underside is allowed to be dark)
    return dict(body_highlights=body_hl, shade_px_on_lit_edge=crescent, spec_in_face=sf, rim_in_face=rf, body_values=nv, body_value_names=names, highlight_blobs=len(bl), highlight_sizes=bl, tone_regions=reg)


# ---------------------------------------------------------------- fix6 (ROADMAP A29): the face sits inside ONE tone
def face_tone(img, cx, cy, spr, body, grow=3):
    """Inside the face box (eyes + brows + mouth bbox grown by `grow` px) minus the face sprite pixels, the kettle body must be ONE tone. Counts the tone-boundary pixels (a body pixel whose
    4-neighbour, also inside the box, on the body and not a sprite pixel, has a different tone) and the longest connected run of them. A run longer than 3 px is a FAIL.
    Returns (n_boundary_px, longest_run_px, n_tones_in_box)."""
    from scipy import ndimage as ndi
    y0, y1, x0, x1 = face_box(spr, cx, cy, grow=grow)
    y0, x0 = max(0, y0), max(0, x0)
    k = _keys(img)
    lab = np.full(k.shape, -1, np.int8)
    for key, i in _TONE_LUT.items():
        lab[(k == key) & body] = i
    for (dx, dy, c, l) in spr["px"]:
        yy, xx = cy + dy, cx + dx
        if 0 <= yy < lab.shape[0] and 0 <= xx < lab.shape[1]:
            lab[yy, xx] = -1
    sub = lab[y0:y1, x0:x1]
    bd = np.zeros(sub.shape, bool)
    for dy, dx in ((0, 1), (1, 0)):
        a = sub[:sub.shape[0] - dy, :sub.shape[1] - dx]; b = sub[dy:, dx:]
        m = (a >= 0) & (b >= 0) & (a != b)
        bd[:sub.shape[0] - dy, :sub.shape[1] - dx] |= m; bd[dy:, dx:] |= m
    n = int(bd.sum())
    runs = 0
    if n:
        cl, nc = ndi.label(bd, np.ones((3, 3)))
        runs = int(max(ndi.sum(bd, cl, range(1, nc + 1))))
    return n, runs, int(len(np.unique(sub[sub >= 0])))
