"""verify_light.py - self-check 2, one light direction. For every cast shadow: the vector (dx, dy) in art pixels from the object's base centre to the centroid of its shadow.
2D (M1, M2): all static objects, the rock, the grass clumps, and the kettle (free, unclipped shadow) on the sand mid-hop and landed on the rock.
3D (M3): measured on the rendered frame: the rock's shadow on the sand, and the kettle's shadow on the rock's top. A shadow 'points the same way' when dx > 0 (RIGHT, fix6) and |dy| < 0.6 |dx|
(slightly up or down on screen). fix6: the key light is the upper LEFT, so the expected direction is dx > 0 (every shadow falls to the RIGHT); fix2-fix5 expected dx < 0."""
import sys, json
from pathlib import Path
import numpy as np
from scipy import ndimage as ndi
from PIL import Image
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks2"))
import timeline3 as TL, beach3 as B, outio3 as O, checks3 as C, fx3
from palette3 import P


def vec(shadow, obj, xr=None, ground_y=None, allow_clip=False):
    """far-end vector: from the object's base centre to the centroid of the FARTHEST quarter of its shadow pixels (the shadow's end, which shows where the light sends it).
    Returns None for shadows too small or clipped by the frame edge to have an end."""
    ys, xs = np.nonzero(obj)
    if xr is not None:
        k = (xs >= xr[0]) & (xs < xr[1]); ys, xs = ys[k], xs[k]
    by = ys.max(); base = xs[ys >= by - 1].mean()
    if ground_y is not None:
        by = ground_y
    sy, sx = np.nonzero(shadow)
    if xr is not None:
        k = (sx >= xr[0] - 80) & (sx < xr[1] + 5); sy, sx = sy[k], sx[k]
    if len(sy) < 12:
        return None
    d = np.hypot(sx - base, sy - by)
    far = d >= np.quantile(d, 0.75)
    if sx.min() <= 1 and not allow_clip:
        return None
    return [round(float(sx[far].mean() - base), 1), round(float(sy[far].mean() - by), 1)]


out = {}
for name, prof in ():
    b = B.Beach3(prof); b.setup_dust(TL.TAKEOFF, TL.CONTACT)
    rows = {}
    for k, (sh, obj) in b.shadow_parts.items():
        v = None
        if k == "grass":
            W = b.W
            v = {"right clump": vec(sh & b.static_sh, obj, (int(0.7 * W), W))}
        else:
            s = sh & b.static_sh
            v = vec(s, obj) if s.sum() > 12 else None
        if v is not None:
            rows[k] = v
    for f, label in ((100, "kettle mid-hop over sand (free shadow, dropped to the ground)"), (200, "kettle landed on the rock (free shadow)"), (60, "kettle crouched on the sand (free)")):
        st = TL.state(f / 60.0)
        img, info = b.render(f / 60.0, st, f)
        v = vec(info["shadow_free"], info["hero_mask"], ground_y=info["ground"][1])
        rows[label] = v
    out[name] = rows
# M3: from the rendered frame
im = np.array(Image.open(O.OUT / "_M3_f258_native.png").convert("RGB"))
keys = (im[..., 0].astype(np.int32) << 16) | (im[..., 1].astype(np.int32) << 8) | im[..., 2].astype(np.int32)
def kset(pred):
    s = set()
    for n, c in P.items():
        if pred(n):
            s.add((c[0] << 16) | (c[1] << 8) | c[2])
    return np.array(sorted(s), np.int32)
sand_sh = np.isin(keys, kset(lambda n: n.split("_")[0] in ("sa0", "sa1", "sa2", "sa3", "fs0", "fs1", "fs2") and (n.endswith("_s") or n.endswith("_m"))))
rock_sh = np.isin(keys, kset(lambda n: n.split("_")[0] in ("r0", "r1", "r2", "r3", "r4", "st1", "st2", "st3", "st4") and n.endswith("_s")))
rock = np.isin(keys, kset(lambda n: n in ("r0", "r1", "r2", "r3", "r4", "rfill", "rrim"))) | rock_sh
lab, n = ndi.label(rock, structure=np.ones((3, 3)))
sizes = ndi.sum(rock, lab, range(1, n + 1)); big = lab == (1 + int(np.argmax(sizes)))        # the big landing rock
big = ndi.binary_closing(big, iterations=3)
sand_sh[int(0.86 * sand_sh.shape[0]):] = False                  # fix6: the dark foreground band is not a cast shadow
lab2, n2 = ndi.label(sand_sh, structure=np.ones((3, 3)))
near = ndi.binary_dilation(big, iterations=4)
best, bs = None, 0
for i in range(1, n2 + 1):
    m = lab2 == i
    cxm = np.nonzero(m)[1].mean(); rx0, rx1 = np.nonzero(big)[1].min(), np.nonzero(big)[1].max()
    if (m & near).any() and rx0 <= cxm <= rx1 + 8 and m.sum() > bs:     # fix6: a neighbour's shadow (the starfish's, left of the rock) is not the rock's: its centroid must lie within the rock's x range; the largest such one
        best, bs = m, m.sum()
m3 = {}
if best is not None:
    m3["rock on the sand (rendered frame f258)"] = vec(best & ~big, big, allow_clip=True)
kb = C.kettle_bbox(im)
ket = np.isin(keys, C.KET_K)
ts = rock_sh & ndi.binary_dilation(ket, iterations=30)
m3["kettle on the rock top (rendered frame f258, shadow pixels of the rock top)"] = vec(ts, ket) if ts.sum() > 4 else None
im40 = np.array(Image.open(O.OUT / "_M3_f40_native.png").convert("RGB")); k40 = (im40[..., 0].astype(np.int32) << 16) | (im40[..., 1].astype(np.int32) << 8) | im40[..., 2].astype(np.int32)
ket40 = np.isin(k40, C.KET_K); sh40 = np.isin(k40, kset(lambda n: n.split("_")[0] in ("sa0", "sa1", "sa2", "sa3", "fs0", "fs1", "fs2") and (n.endswith("_s") or n.endswith("_m"))))
sh40[int(0.86 * sh40.shape[0]):] = False
lab3, n3 = ndi.label(sh40, structure=np.ones((3, 3))); nk = ndi.binary_dilation(ket40, iterations=5); b3, s3 = None, 0
for i in range(1, n3 + 1):
    m = lab3 == i
    if (m & nk).any() and m.sum() > s3:
        b3, s3 = m, m.sum()
if b3 is not None:
    m3["kettle on the sand (rendered frame f40)"] = vec(b3, ket40, allow_clip=True)
out["M3"] = m3
ok = []
def walk(d):
    for k, v in d.items():
        if isinstance(v, dict):
            walk(v)
        elif v is not None:
            ok.append((k, v))
for m in out.values():
    walk(m)
out["all_dx_positive"] = all(v[0] > 0 for _, v in ok)
out["max_abs_dy_over_dx"] = round(max(abs(v[1]) / max(1e-6, abs(v[0])) for _, v in ok), 2)
out["n_shadows_measured"] = len(ok)
(O.OUT / "SELFCHECK_light.json").write_text(json.dumps(out, indent=1))
print(json.dumps(out, indent=1)[:3500])
print("bad:", [(k, v) for k, v in ok if v[0] <= 0 or abs(v[1]) > 0.6 * abs(v[0])])
