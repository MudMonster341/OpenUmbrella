"""face3.py - the kettle's face as a PIXEL SPRITE, shared by M1, M2 and M3 (3D sends the same sprites to the browser).
Rules (the user, look test 2: "eyes drawn in a very weird manner, not equal"):
  * x = 0 is the face's centre column. The LEFT eye is built once; the RIGHT eye is its horizontal mirror about x = 0, so the eyes are
    mirror-identical by construction; both sit on the same row (level).
  * eye widths and the mouth are odd, so every shape has its own centre column; the highlight pixel is the same pixel (top-centre of the pupil) in both eyes.
  * gaze moves BOTH pupils the same way (parallel gaze), so a looking-right face is two equal eyes, not one cross-eyed pair.
  * expressions: determined, shocked, impact (> <), happy; plus blink (closed arc) and half-lid for any of them.
sprite(...) -> dict(px = [(dx, dy, colour_name, layer)], ...) where layer in {eyeL, eyeR, pupL, pupR, brow, mouth, cheek}; dy = 0 is the eye row."""
import numpy as np

SIZES = {
    # sw, sh: sclera width (odd) and height; pw, ph: pupil; sep: eye-centre to face-centre; shift: gaze shift in px
    "M1": dict(sw=7, sh=8, pw=3, ph=5, sep=12, shift=2, my=13, by=-9, cheek=3),
    "M3": dict(sw=11, sh=13, pw=5, ph=8, sep=19, shift=3, my=23, by=-14, cheek=5),
    "M2": dict(sw=5, sh=6, pw=3, ph=4, sep=9, shift=1, my=10, by=-8, cheek=2),
}
MOUTH = {
    "M1": {"determined": ["XXXXX"], "happy": ["X.....X", ".XXXXX."], "impact": ["XXXXXXX", "XRRRRRX", ".XXXXX."], "shocked": [".XXX.", "XRRRX", "XRRRX", "XRRRX", ".XXX."]},
    "M3": {"determined": ["XXXXXXX"], "happy": ["X.......X", ".X.....X.", "..XXXXX.."], "impact": ["XXXXXXXXX", "XRRRRRRRX", "XRRRRRRRX", ".XXXXXXX."], "shocked": [".XXXXX.", "XRRRRRX", "XRRRRRX", "XRRRRRX", "XRRRRRX", ".XXXXX."]},
    "M2": {"determined": ["XXX"], "happy": ["X...X", ".XXX."], "impact": ["XXXXX", "XRRRX", ".XXX."], "shocked": [".XXX.", "XRRRX", ".XXX."]},
}
BROW = {"M3": {"determined": ["XXXXXXXXX....", "....XXXXXXXXX"], "shocked": ["XXXXXXXXXXX"]}, "M1": {"determined": ["XXXXX....", "....XXXXX"], "shocked": ["XXXXXXXXX"]}, "M2": {"determined": ["XXX..", "..XXX"], "shocked": ["XXXXX"]}}
CH = {"X": "ink", "W": "white", "R": "oct2", "P": "pink"}


def _ascii(rows, ox, oy, layer, out, mirror=False):
    for j, r in enumerate(rows):
        for i, ch in enumerate(r):
            if ch in CH:
                x = ox + i
                out.append((x, oy + j, CH[ch], layer))


def _eye_open(size, expr, half, gx):
    """left-eye pixels (dx, dy, colour, layer) relative to the eye centre; layer eye / pup"""
    S = SIZES[size]
    sw, sh, pw, ph = S["sw"], S["sh"], S["pw"], S["ph"]
    if expr == "shocked":
        sw, sh = sw + 2, sh + 2
        pw, ph = 3, 3
    hw = sw // 2
    top = -(sh // 2)
    bot = top + sh - 1
    if half:
        top = top + (sh * 5) // 10
    out = []
    for y in range(top - 1, bot + 2):
        for x in range(-hw - 1, hw + 2):
            inner = (-hw <= x <= hw) and (top <= y <= bot)
            ring = (not inner) and (-hw - 1 <= x <= hw + 1) and (top - 1 <= y <= bot + 1)
            if ring:
                corner = abs(x) == hw + 1 and (y == top - 1 or y == bot + 1)
                if corner and not half:
                    continue
                if half and y < top - 0 and False:
                    continue
                out.append((x, y, "ink", "eye"))
            elif inner:
                corner = abs(x) == hw and (y == top or y == bot)
                if corner and sw >= 5 and not half:
                    out.append((x, y, "ink", "eye"))                      # rounded corner: the outline wraps it
                else:
                    out.append((x, y, "white", "eye"))
    # pupil: bottom-aligned in a half-lid eye, centred otherwise; the same pixels in both eyes
    ph_e = min(ph, bot - top + 1)
    py0 = top + (sh - ph) // 2 + (1 if expr != "shocked" else 0) if not half else bot - ph_e + 1
    py0 = max(top, min(py0, bot - ph_e + 1))
    px0 = -(pw // 2) + gx * S["shift"]
    px0 = max(-hw, min(px0, hw - pw + 1))
    for y in range(py0, py0 + ph_e):
        for x in range(px0, px0 + pw):
            out.append((x, y, "earth0", "pup"))
    if ph_e >= 3:
        hl = S.get("hl", 1)                                                # highlight block: 1 px on the small sizes, odd hl x hl on the big profile-picture sizes (centred: still mirror-identical)
        for yy in range(hl):
            for xx in range(-(hl // 2), hl // 2 + 1):
                out.append((px0 + pw // 2 + xx, py0 + yy + (1 if hl > 1 else 0), "white", "pup"))      # inset one row on the big sizes: a catch-light inside the pupil, not a notch                  # the highlight: top-centre of the pupil, same pixel in both eyes
    return out


def _eye_closed(size):
    S = SIZES[size]
    hw = (S["sw"] + 1) // 2
    out = []
    for x in range(-hw, hw + 1):
        y = 0 if abs(x) >= hw - 1 else 1
        out.append((x, y, "ink", "eye"))
        if size != "M2" and abs(x) < hw - 1:
            out.append((x, y + 1, "ink", "eye"))
    return out


def _eye_impact(size):
    m = 3 if size != "M2" else 2
    out = []
    for k in range(-m, m + 1):
        x = (m - abs(k)) - m // 2 - 1
        out.append((x, k, "ink", "eye")); out.append((x - 1, k, "ink", "eye"))
    return out


def sprite(size, expr, closed=False, half=False, gx=0, shrink=0):
    S = SIZES[size]
    px = []
    sep = S["sep"] - shrink
    if expr == "impact" or closed:                                    # impact and blink share ONE closed-eye design (at most 3 eye designs in 5 s: open, wide, closed)
        el = _eye_closed(size); pl = []
    elif False:
        el = _eye_closed(size); pl = []
    else:
        e = _eye_open(size, expr, half, gx)
        el = [p for p in e if p[3] == "eye"]; pl = [p for p in e if p[3] == "pup"]
    for (x, y, c, l) in el:
        px.append((-sep + x, y, c, "eyeL"))
        px.append((sep - x, y, c, "eyeR"))                                # mirror about the face centre
    for (x, y, c, l) in pl:
        px.append((-sep + x, y, c, "pupL"))
        # right pupil: same shape; with gx == 0 it is the mirror of the left one, with gaze it is the same translation (parallel gaze)
        px.append((sep + (x if gx else -x), y, c, "pupR"))
    # brows
    if expr in BROW[size] and not closed and expr != "impact":
        rows = BROW[size][expr]
        bw = len(rows[0])
        lay = []
        _ascii(rows, -bw // 2 - sep + 0, S["by"] - (1 if expr == "shocked" else 0), "brow", lay)
        for (x, y, c, l) in lay:
            px.append((x, y, c, "browL")); px.append((-x, y, c, "browR"))
    # mouth (odd width, centred); the happy mouth keeps the face friendly in blinks too
    mexp = expr if expr in MOUTH[size] else "determined"
    rows = MOUTH[size][mexp]
    mw = len(rows[0])
    assert all(r == r[::-1] for r in rows), rows
    lay = []
    _ascii(rows, -(mw // 2), S["my"], "mouth", lay)
    px += lay
    if expr == "happy":
        cw = 5 if size == "M3" else 3
        c = sep + 1
        for j in range(3 if size == "M3" else 2):
            for i in range(cw):
                px.append((-c - cw // 2 + i, S["sh"] // 2 + 3 + j, "pink", "cheekL"))
                px.append((c - cw // 2 + i, S["sh"] // 2 + 3 + j, "pink", "cheekR"))
    return dict(px=px, size=size)


def layer_masks(spr):
    """dict layer -> set((dx, dy)) for the checks"""
    m = {}
    for (x, y, c, l) in spr["px"]:
        m.setdefault(l, set()).add((x, y))
    return m


if __name__ == "__main__":
    for size in ("M1", "M2"):
        for expr, cl, hf, gx in (("determined", 0, 0, 1), ("determined", 1, 0, 0), ("shocked", 0, 0, 0), ("impact", 0, 0, 0), ("happy", 0, 0, 0), ("happy", 0, 1, 0)):
            s = sprite(size, expr, bool(cl), bool(hf), gx)
            xs = [p[0] for p in s["px"]]; ys = [p[1] for p in s["px"]]
            print(size, expr, cl, hf, gx, "bbox", min(xs), max(xs), min(ys), max(ys))


# ---------------------------------------------------------------- scaled sizes for the profile pictures (procedural mouth and brows)
def _odd(v):
    v = int(round(v)); return v if v % 2 else v + 1


def register_k(k):
    name = f"K{int(round(k * 10))}"
    SIZES[name] = dict(sw=_odd(11 * k), sh=int(round(13 * k)), pw=_odd(5.4 * k), ph=int(round(8.6 * k)), sep=int(round(19 * k)), shift=int(round(3 * k)), my=int(round(23 * k)), by=int(round(-14 * k)),
                       cheek=_odd(5 * k), hl=_odd(max(1, k * 1.1)), k=k)
    return name


def sprite_k(name, expr, gx=0, shrink=0):
    """expr: happy | smirk | determined. Eyes built once (left) and mirrored: same rules as sprite(). The mouth and brows are drawn procedurally at the size."""
    S = SIZES[name]; k = S["k"]
    px = []
    sep = S["sep"] - shrink
    e = _eye_open(name, "determined", False, gx)
    el = [p for p in e if p[3] == "eye"]; pl = [p for p in e if p[3] == "pup"]
    for (x, y, c, l) in el:
        px.append((-sep + x, y, c, "eyeL")); px.append((sep - x, y, c, "eyeR"))
    for (x, y, c, l) in pl:
        px.append((-sep + x, y, c, "pupL")); px.append((sep + (x if gx else -x), y, c, "pupR"))
    t = max(1, int(round(k * 1.5)))
    if expr in ("smirk", "determined"):                                   # sly brows: slanted inward-down, the same on both sides (right is the mirror of the left)
        bw = S["sw"] + 2 * t + 2
        for i in range(bw):
            yy = S["by"] + int(round(i * (0.16 * k)))
            for j in range(t):
                x = -sep - bw // 2 + i
                px.append((x, yy + j, "ink", "browL")); px.append((-x, yy + j, "ink", "browR"))
    w = _odd(11 * k); depth = max(2, int(round(2.6 * k)))
    for xi in range(-(w // 2), w // 2 + 1):
        r = (xi / (w / 2.0)) ** 2
        y = int(round(depth * (1 - r)))
        if expr == "smirk" and xi > 0:                                  # one corner of the mouth lifted: a sly half smile
            y -= int(round(depth * 1.1 * (xi / (w / 2.0))))
        for j in range(t):
            px.append((xi, S["my"] + y + j, "ink", "mouth"))
    if expr == "happy":
        cw = S["cheek"]; c = sep + 1
        for j in range(max(2, int(round(1.5 * k)))):
            for i in range(cw):
                px.append((-c - cw // 2 + i, S["sh"] // 2 + int(round(2 * k)) + j, "pink", "cheekL")); px.append((c - cw // 2 + i, S["sh"] // 2 + int(round(2 * k)) + j, "pink", "cheekR"))
    return dict(px=px, size=name)
