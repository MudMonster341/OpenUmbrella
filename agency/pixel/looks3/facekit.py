"""facekit.py - the reusable FACE KIT of the series (data-driven: any body can use it). One call, make(body_w, expr, ...), returns a pixel sprite for a body that is
`body_w` art pixels wide at the face (the kettle at its rest size is 119 px). Everything is derived from body_w by one scale rule:

    eye width   = 0.18 x body_w (odd)   -> 21 px on the kettle        eye height = 1.2 x eye width (surprised 1.08)
    eye centres = +-0.185 x body_w from the face centre column        mouth row   = 0.22 x body_w below the eye row
    iris        = 50-70% of the eye (dark brown, lighter lower crescent), one large highlight block + one small one, ALWAYS on the key-light side (right)

Rules kept from the earlier face: the LEFT eye is built once and the right eye is its horizontal mirror about the face centre column, so eye shapes (sclera, outline, iris) are
mirror-identical and level; the highlights are the same pixels in both eyes (they follow the light, not the mirror); gaze moves both irises the same way.
Expression is carried by lids and brows: neutral, happy (lower lid arcs up), surprised (round, small iris, brows up), determined (flat slanted upper lid, brows down), sad (outer lids
droop), smug (flat half lids, sly brows, smirk), impact (squeezed arcs), plus blink: 0.5 = half lid, 1.0 = closed. Mouths: smile, open (o), flat/frown line, wide open, smirk.
Layers (for checks): eyeL/eyeR (sclera + outline), pupL/pupR (iris), hlL/hlR (highlights), browL/browR, mouth, cheekL/cheekR.   sprite = dict(px=[(dx, dy, colour, layer)], eyes=...)"""
import numpy as np

EXPR = {
    #            eh/ew  iris  lid   slope lower  brow: raise slope arch   mouth        cheeks
    "neutral":    dict(r=1.20, iris=0.66, lid=0.00, slope=0.00, lower=0.00, brow=(0, 0.00, 0.8), mouth="smile_s", cheeks=False),
    "happy":      dict(r=1.20, iris=0.70, lid=0.00, slope=0.00, lower=0.42, brow=(2, 0.00, 1.4), mouth="smile", cheeks=True),
    "surprised":  dict(r=1.08, iris=0.50, lid=0.00, slope=0.00, lower=0.00, brow=(7, 0.00, 1.6), mouth="open", cheeks=False),
    "determined": dict(r=1.20, iris=0.66, lid=0.30, slope=0.45, lower=0.00, brow=(0, 0.55, 0.0), mouth="flat", cheeks=False),
    "sad":        dict(r=1.20, iris=0.68, lid=0.22, slope=-0.45, lower=0.00, brow=(1, -0.50, 0.0), mouth="frown", cheeks=False),
    "smug":       dict(r=1.20, iris=0.64, lid=0.34, slope=0.10, lower=0.14, brow=(0, 0.30, 0.0), mouth="smirk", cheeks=False),
    "impact":     dict(r=1.20, iris=0.66, lid=0.00, slope=0.00, lower=0.00, brow=(0, 0.00, 0.0), mouth="open_wide", cheeks=False, squeeze=True),
}
EXPRESSIONS = list(EXPR)


def _odd(v):
    v = int(round(v))
    return v if v % 2 else v + 1


def _dil4(A):
    B = A.copy()
    B[1:, :] |= A[:-1, :]; B[:-1, :] |= A[1:, :]; B[:, 1:] |= A[:, :-1]; B[:, :-1] |= A[:, 1:]
    return B


def dims(body_w):
    ew = _odd(0.18 * body_w)
    return dict(ew=ew, sep=int(round(0.185 * body_w)), my=int(round(0.22 * body_w)), bw=body_w)


def _eye(ew, eh, P, blink, gx):
    """left-eye pixels relative to the eye centre: lists (x, y, colour, layer)"""
    hw, hh = ew // 2, eh // 2
    ys, xs = np.mgrid[-hh - 3:hh + 4, -hw - 3:hw + 4]
    t = (ys + hh) / float(2 * hh)                      # 0 at the top of the eye, 1 at the bottom
    xn = xs / float(hw)
    M = (xs / (hw + 0.5)) ** 2 + (ys / (hh + 0.5)) ** 2 <= 1.0
    out = []
    closed = blink >= 0.9 or P.get("squeeze")
    if closed:
        d = max(3, int(round(0.20 * eh))) * (1 if P.get("squeeze") else 1)
        th = max(3, int(round(eh * 0.12)))
        for x in range(-hw, hw + 1):
            u = 1 - (x / float(hw)) ** 2
            y = -int(round(d * u)) if P.get("squeeze") else int(round(d * u)) - d // 2
            for j in range(th):
                out.append((x, y + j, "ink", "eye"))
        return out, [], []
    lid = max(P["lid"], blink * 0.55)
    cover = np.clip(lid + P["slope"] * 0.5 * xn, 0, 1) * (lid > 0)
    low = P["lower"] * (1 - (xs / (hw + 0.5)) ** 2)
    covered = (t < cover) | (t > 1 - low)
    vis = M & ~covered
    ring = _dil4(vis) & ~vis
    # sclera: white, with a soft lavender shade under the upper lid / at the top
    sc = np.full(vis.shape, "white", object)
    for ix in range(vis.shape[1]):
        col = np.nonzero(vis[:, ix])[0]
        if len(col):
            sc[col[:3], ix] = "rock4"
    for yy, xx in zip(*np.nonzero(vis)):
        out.append((int(xs[yy, xx]), int(ys[yy, xx]), str(sc[yy, xx]), "eye"))
    for yy, xx in zip(*np.nonzero(ring)):
        out.append((int(xs[yy, xx]), int(ys[yy, xx]), "ink", "eye"))
    # iris
    sh = int(round(gx * 0.12 * ew))
    rx, ry = P["iris"] * (hw + 0.5), min(P["iris"] * 1.06 * (hh + 0.5), hh + 0.5)
    icx, icy = sh, int(round(0.10 * hh))
    I = (((xs - icx) / rx) ** 2 + ((ys - icy) / ry) ** 2 <= 1.0) & vis
    iris = []
    for yy, xx in zip(*np.nonzero(I)):
        y = int(ys[yy, xx])
        iris.append((int(xs[yy, xx]), y, "earth2" if (y - icy) > 0.38 * ry else "earth0"))
    # highlights on the key-light side (right), identical in both eyes
    hl = []
    hs = _odd(max(1, ew / 7.0))
    for (fx, fy, size) in ((0.38, -0.42, hs), (-0.42, 0.46, max(1, hs // 2 + 0))):
        cx_, cy_ = icx + fx * rx, icy + fy * ry
        for j in range(size):
            for i in range(size):
                x, y = int(round(cx_)) - size // 2 + i, int(round(cy_)) - size // 2 + j
                if 0 <= y + hh + 3 < I.shape[0] and 0 <= x + hw + 3 < I.shape[1] and I[y + hh + 3, x + hw + 3]:
                    hl.append((x, y, "white"))
    return out, iris, hl


def _brow(d, ew, eh, P):
    raise_, slope, arch = P["brow"]
    bl = ew + 8
    bt = max(2, int(round(ew / 7.0)))
    hh = eh // 2
    pts = []
    for i in range(bl):
        tt = (i - (bl - 1) / 2.0) / ((bl - 1) / 2.0)        # -1 outer .. +1 inner (left eye)
        y = slope * 0.5 * (bl / 2.0) * tt - arch * (bl * 0.10) * (1 - tt * tt)
        pts.append((i - bl // 2, y))
    ymax = max(y for _, y in pts)
    shift = -hh - 5 - raise_ - bt - ymax                      # at least 4 px of free space between the lowest part of the brow and the eye
    out = []
    for x, y in pts:
        for j in range(bt):
            out.append((x, int(round(y + shift)) + j, "ink"))
    return out


def _mouth(kind, bw, my):
    w = _odd({"smile": 0.26, "smile_s": 0.17, "flat": 0.14, "frown": 0.20, "open": 0.0, "open_wide": 0.0, "smirk": 0.26}[kind] * bw)
    t = max(2, int(round(0.025 * bw)))
    out = []
    if kind in ("smile", "smile_s", "smirk"):
        depth = max(3, int(round((0.06 if kind != "smile_s" else 0.035) * bw)))
        for x in range(-(w // 2), w // 2 + 1):
            u = (x / float(w / 2.0))
            y = int(round(depth * (1 - u * u)))
            if kind == "smirk" and x > 0:
                y -= int(round(depth * 1.2 * u))
            for j in range(t):
                out.append((x, my + y + j, "ink", "mouth"))
    elif kind == "flat":
        for x in range(-(w // 2), w // 2 + 1):
            for j in range(t):
                out.append((x, my + 2 + j, "ink", "mouth"))
    elif kind == "frown":
        depth = max(3, int(round(0.035 * bw)))
        for x in range(-(w // 2), w // 2 + 1):
            u = x / float(w / 2.0)
            y = int(round(depth * u * u))
            for j in range(t):
                out.append((x, my + y + j, "ink", "mouth"))
    else:
        rx = max(4, int(round((0.07 if kind == "open" else 0.10) * bw))); ry = max(5, int(round((0.095 if kind == "open" else 0.06) * bw)))
        ys, xs = np.mgrid[-ry - 2:ry + 3, -rx - 2:rx + 3]
        inner = (xs / (rx + 0.5)) ** 2 + (ys / (ry + 0.5)) ** 2 <= 1
        ring = _dil4(inner) & ~inner
        for yy, xx in zip(*np.nonzero(inner)):
            y = int(ys[yy, xx]); x = int(xs[yy, xx])
            out.append((x, my + ry + y, "oct2" if y > 0.25 * ry else "oct0", "mouth"))
        for yy, xx in zip(*np.nonzero(ring)):
            out.append((int(xs[yy, xx]), my + ry + int(ys[yy, xx]), "ink", "mouth"))
    return out


def make(body_w, expr="neutral", gx=0, blink=0.0, shrink=0):
    P = EXPR[expr]
    D = dims(body_w)
    ew = D["ew"]; eh = _odd(ew * P["r"]); sep = D["sep"] - shrink
    el, iris, hl = _eye(ew, eh, P, blink, gx)
    px = []
    for (x, y, c, l) in el:
        px.append((-sep + x, y, c, "eyeL")); px.append((sep - x, y, c, "eyeR"))        # the right eye is the MIRROR of the left
    for (x, y, c) in iris:
        px.append((-sep + x, y, c, "pupL")); px.append((sep + (x if gx else -x), y, c, "pupR"))
    for (x, y, c) in hl:
        px.append((-sep + x, y, c, "hlL")); px.append((sep + x, y, c, "hlR"))           # highlights: same offset in both eyes (the light is on the right)
    closed = blink >= 0.9 or P.get("squeeze")
    for (x, y, c) in _brow(D, ew, eh, P if not closed or P.get("squeeze") is None else P):
        px.append((-sep + x, y, c, "browL")); px.append((sep - x, y, c, "browR"))
    px += _mouth(P["mouth"], body_w, int(round(0.12 * body_w)) - 4 if P.get("squeeze") else D["my"])      # impact: the body is squashed, so the mouth sits higher (fix4: it used to cross the base outline)
    if P["cheeks"]:
        cw = _odd(0.09 * body_w); chh = max(2, int(round(0.035 * body_w)))
        for j in range(chh):
            for i in range(cw):
                px.append((-(sep + 2) - cw // 2 + i, eh // 2 + 3 + j, "pink", "cheekL")); px.append(((sep + 2) - cw // 2 + i, eh // 2 + 3 + j, "pink", "cheekR"))
    return dict(px=px, size=f"kit{body_w}", eyes=[(x, y) for (x, y, c, l) in px if l in ("eyeL", "eyeR")])


def for_state(expr, closed, half, gx, shrink, body_w=119):
    """timeline state -> sprite. timeline expressions: determined, shocked (surprised), impact, happy, neutral"""
    e = {"shocked": "surprised"}.get(expr, expr)
    blink = 1.0 if closed else (0.5 if half else 0.0)
    return make(body_w, e, gx if e != "impact" else 0, blink, shrink)


def sheet(path, body_w=119, scale=4):
    """every expression at 1:1 (each art pixel = scale x scale) and at phone size (native art pixels), on a flat copper body"""
    from PIL import Image, ImageDraw
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from palette3 import P as PAL
    items = [(e, dict(expr=e)) for e in EXPRESSIONS] + [("neutral, half-lid blink", dict(expr="neutral", blink=0.5)), ("neutral, blink closed", dict(expr="neutral", blink=1.0)), ("happy, look right", dict(expr="happy", gx=1)),
                                                      ("surprised, blink half", dict(expr="surprised", blink=0.5))]
    tw, th = 2 * (int(0.185 * body_w) + 40) + 20, int(0.22 * body_w) + 120
    cols = 4
    rows = (len(items) + cols - 1) // cols
    W = cols * (tw * scale + 12) + 12
    sheet_ = Image.new("RGB", (W, rows * (th * scale + 30) + 12 + 150), (24, 24, 32))
    d = ImageDraw.Draw(sheet_)
    small = Image.new("RGB", (cols * (tw + 6) + 6, rows * (th + 14) + 6), (24, 24, 32)); ds = ImageDraw.Draw(small)
    for i, (lab, kw) in enumerate(items):
        sp = make(body_w, **kw)
        im = Image.new("RGB", (tw, th), PAL["k2"])
        px = im.load()
        cx, cy = tw // 2, th // 2 - int(0.04 * body_w)
        for (dx, dy, c, l) in sp["px"]:
            x, y = cx + dx, cy + dy
            if 0 <= x < tw and 0 <= y < th:
                px[x, y] = PAL[c]
        x0 = 12 + (i % cols) * (tw * scale + 12); y0 = 12 + (i // cols) * (th * scale + 30)
        d.text((x0, y0), lab, fill=(255, 255, 255)); sheet_.paste(im.resize((tw * scale, th * scale), Image.NEAREST), (x0, y0 + 16))
        xs0 = 6 + (i % cols) * (tw + 6); ys0 = 6 + (i // cols) * (th + 14)
        small.paste(im, (xs0, ys0 + 10)); ds.text((xs0, ys0), lab[:22], fill=(200, 200, 200))
    sheet_.save(path)
    small.save(str(path).replace(".png", "_native.png"))


if __name__ == "__main__":
    import sys
    sheet(sys.argv[1] if len(sys.argv) > 1 else "facekit_sheet.png")
    print("ok")
