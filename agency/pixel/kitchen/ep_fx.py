"""ep_fx.py - 2D drawing primitives for a kitchen-set episode: steam wisps, droplets, wet paper, speech bubbles with picture icons, a water gauge, a glass mug with a rising tea line,
a puddle, the calendar chip, captions in our 5x7 font, the end-card icons. Everything is drawn with exact palette colours (no antialiasing, no blending), so the palette misses stay
zero by construction. Round 2 (2026-12-02): every function takes the picture scale `sc` (1.0 in the wide camera, ~1.87 in the close ones). Roles only; story words come from the beats file."""
import math
import sys
from pathlib import Path
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent))
import kitchen_palette as KP
import pixel_engine as PE

C = lambda n: KP.P[n]
W, H = 270, 480


def hsh(a, b=0):
    """a tiny deterministic hash in [0, 1)"""
    v = math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return v - math.floor(v)


def disc(d, cx, cy, r, col):
    d.ellipse([int(round(cx - r)), int(round(cy - r)), int(round(cx + r)), int(round(cy + r))], fill=col)


def tones(mode):
    """(edge, body, core) for steam: solid stepped tones, mostly white, NO dither. The panic steam only gets a faint pink edge tone (never pink beads)"""
    if mode == "pink":
        return C("clay_h"), C("steam2"), C("steam3")
    return C("steam1"), C("steam2"), C("steam3")


def lump(d, cx, cy, r, col, seed=0, grow=0.0):
    """an irregular cloud lump: a wide ellipse plus one or two offset smaller ones (never a perfect disc)"""
    sg = -1 if hsh(seed, 5) < 0.5 else 1
    rx = r * (1.10 + 0.35 * hsh(seed, 1)) + grow; ry = r * 0.80 + grow
    d.ellipse([int(round(cx - rx)), int(round(cy - ry)), int(round(cx + rx)), int(round(cy + ry))], fill=col)
    r2 = r * (0.62 + 0.2 * hsh(seed, 2)) + grow
    ox = sg * r * 0.62; oy = -r * 0.42
    d.ellipse([int(round(cx + ox - r2)), int(round(cy + oy - r2 * 0.85)), int(round(cx + ox + r2)), int(round(cy + oy + r2 * 0.85))], fill=col)
    if r >= 3.0:
        r3 = r * 0.5
        d.ellipse([int(round(cx - sg * r * 0.7 - r3)), int(round(cy + r * 0.25 - r3 * 0.8)), int(round(cx - sg * r * 0.7 + r3)), int(round(cy + r * 0.25 + r3 * 0.8))], fill=col)


def puff(d, cx, cy, r, mode="white", seed=0):
    """one steam puff: a lumpy cloud in edge / body (/ core when big) tones, no outline ring"""
    edge, body, core = tones(mode)
    r = max(1.0, r)
    if r >= 2.2:
        lump(d, cx + 1, cy + 1, r, edge, seed)
    lump(d, cx, cy, r, body, seed)
    if r >= 4.0:
        lump(d, cx - r * 0.25, cy - r * 0.3, r * 0.45, core, seed + 1)


def wisp(d, x0, y0, height, t, mode="white", sc=1.0, n=7, period=1.5, amp=4.0, seed=0, drift=0.0, target=None, reach=1.0):
    """a rising wisp of merging, lumpy blobs: each rises along a wavy path, grows, then THINS (shrinks into the cool edge tone, no dither) at the top. `target` = (x, y) bends the path toward a point."""
    edge, body, core = tones(mode)
    blobs = []
    for k in range(n):
        ph = ((t / period) + k / float(n) + hsh(seed, 3) * 0.37) % 1.0
        if ph > reach: continue
        wob = math.sin(ph * 6.0 + k * 2.1 + seed) * amp * sc * (0.4 + ph) + drift * ph * sc
        if target is None:
            x = x0 + wob; y = y0 - ph * height
        else:
            x = x0 + (target[0] - x0) * ph + wob; y = y0 + (target[1] - y0) * ph
        r = (1.5 + 3.6 * math.sqrt(ph)) * sc * (0.8 + 0.45 * hsh(k, seed))
        if ph > 0.72: r *= max(0.25, 1.0 - 0.85 * (ph - 0.72) / 0.28)
        blobs.append((ph, x, y, r, k))
    for ph, x, y, r, k in blobs:                                        # edge tone first: the cool underside merges the lumps
        if r >= 2.0: lump(d, x + 1, y + 1, r, edge, seed * 7 + k)
    for ph, x, y, r, k in blobs:
        lump(d, x, y, r, edge if ph > 0.72 else body, seed * 7 + k)    # the old, thin top of the wisp is a smaller solid pale-blue lump
    for ph, x, y, r, k in blobs:                                        # a bright core on the biggest young lumps
        if 0.3 < ph < 0.72 and r > 3.2:
            lump(d, x - r * 0.25, y - r * 0.3, max(1.0, r * 0.42), core, seed * 7 + k + 1)


def droplet(d, x, y, s=1, col="fglow2"):
    x, y = int(round(x)), int(round(y))
    d.rectangle([x, y, x + s - 1, y + s - 1], fill=C(col))
    if s >= 3:
        d.point((x + 1, y + 1), fill=C("steam3"))
    elif s == 2:
        d.point((x, y), fill=C("steam3"))


def drop(d, x, y, s=3):
    """a white-cyan drop: s x s cyan with a white core (s 3 or 4), reads at phone size"""
    x, y = int(round(x - s / 2.0)), int(round(y - s / 2.0))
    d.rectangle([x, y, x + s - 1, y + s - 1], fill=C("cyan"))
    if s >= 4:
        d.rectangle([x + 1, y, x + s - 2, y + s - 2], fill=C("steam3"))
    else:
        d.rectangle([x, y, x + 1, y + 1], fill=C("steam3"))


def bitmap(d, rows, x, y, key, s=1):
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch != "." and ch in key:
                d.rectangle([x + i * s, y + j * s, x + i * s + s - 1, y + j * s + s - 1], fill=C(key[ch]))


HEART = ["..oo.oo..", ".orroorro.", "orRrrrrrro", "orrrrrrrro", ".orrrrrro.", "..orrrro..", "...orro...", "....oo...."]
HEART_K = dict(o="ink", r="tabred", R="redtab_h")
MUG = ["..sss......", "...........", "ooooooooo..", "olhccccdoo.", "olccccccdoo", "olccccccdoo", "olccccccdoo", "olccccccdo.", ".occccccdo.", "..ooooooo.."]
MUG_K = dict(o="ink", h="clay_h", c="clay_m", d="clay_d", l="clay_l")
BELL = ["....oo....", "...oyyo...", "..oyyyyo..", "..oyyyyo..", ".oyyYyyyo.", ".oyyyyyyo.", "oyyyyyyyyo", "oooooooooo", "...oyyo...", "....oo...."]
BELL_K = dict(o="ink", y="magnet", Y="strip3")
MOP = ["....ooo....", "....owo....", "....owo....", "....owo....", "....owo....", "....owo....", "...ooso....", "..oSSSSSo..", ".ommmmmmmo.", "ommwmmwmmmo", "ommwmmwmmmo", "omwmmwmmwmo", "ommwmmwmmmo", "o.mw.mw.mo.", "..m...m..m."]
MOP_K = dict(o="ink", w="face_earth2", s="steel_l", S="steel_m", m="mint_m")


def bubble(d, x0, y0, x1, y1, tail_to=None):
    d.rounded_rectangle([x0, y0, x1, y1], radius=3, fill=C("face_white"), outline=C("ink"))
    if tail_to:
        tx, ty = tail_to; mx = (x0 + x1) // 2
        d.polygon([(mx - 3, y1), (mx + 3, y1), (tx, ty)], fill=C("face_white"), outline=C("ink"))
        d.line([(mx - 2, y1), (mx + 2, y1)], fill=C("face_white"))


def goal_bubble(d, x, y, tail_to):
    """a mug and a heart in a speech bubble; (x, y) = top-left. No hand, no text. The tail points at the lead."""
    bubble(d, x, y, x + 35, y + 21, tail_to)
    bitmap(d, MUG, x + 3, y + 5, MUG_K, 1)
    bitmap(d, HEART, x + 21, y + 6, HEART_K, 1)
    d.rectangle([x + 4, y + 3, x + 6, y + 3], fill=C("steam1"))


def shriek(d, cx, cy, side, n, sc=1.0):
    """sound arcs beside the whistle cap (alternate 2 frames); side -1 left, +1 right"""
    for k in range(3):
        r = (4 + k * 3 + n % 2) * sc
        for a in (-0.9, -0.45, 0.0, 0.45, 0.9):
            x = cx + side * (r * math.cos(a)); y = cy + r * math.sin(a)
            d.rectangle([int(round(x)), int(round(y)), int(round(x)) + (1 if sc > 1.4 else 0), int(round(y)) + (1 if sc > 1.4 else 0)], fill=C("steam3" if k == 0 else "steam1"))


def shake_lines(d, cx, cy, n, sc):
    """short strokes either side of the lid that jump every 2 frames: the lid is shaking"""
    o = (n % 2) * 2
    for sgn in (-1, 1):
        for k, (dx, dy) in enumerate(((13, 2), (16, 7), (14, 12))):
            x0 = cx + sgn * (dx + o) * sc; y0 = cy + (dy - 6) * sc
            d.line([(int(x0), int(y0)), (int(x0 + sgn * 5 * sc), int(y0 - 2 * sc + k * 1.5 * sc))], fill=C("ink"), width=max(1, int(sc * 1.3)))
            d.line([(int(x0), int(y0 - 1)), (int(x0 + sgn * 5 * sc), int(y0 - 2 * sc + k * 1.5 * sc - 1))], fill=C("steam3"), width=1)


def snap_burst(d, cx, cy, k, sc):
    """the cap snaps shut: four yellow rays that grow over 6 frames"""
    r0 = (3 + k) * sc; r1 = (6 + 2 * k) * sc
    for a in (0.0, 1.57, 3.14, 4.71, 0.78, 2.35, 3.93, 5.5):
        d.line([(int(cx + r0 * math.cos(a)), int(cy + r0 * math.sin(a))), (int(cx + r1 * math.cos(a)), int(cy + r1 * math.sin(a)))], fill=C("magnet"), width=1)


def gauge(d, bbox, sc, hot, t):
    """the lead's water gauge: a recessed window in the body (ink frame, steel bezel on the lit side), water with a lit surface; bubbles rise once the base is hot"""
    bx0, bx1, by0, by1 = bbox
    bw, bh = bx1 - bx0 + 1, by1 - by0 + 1
    gw = max(5, int(round(0.10 * bw))); gh = int(round(0.42 * bh)); x = bx0 + int(round(0.09 * bw)); y = by0 + int(round(0.30 * bh))
    d.rectangle([x - 2, y - 2, x + gw + 1, y + gh + 1], fill=C("ink"))
    d.line([(x - 1, y - 1), (x - 1, y + gh)], fill=C("steel_l")); d.line([(x - 1, y - 1), (x + gw, y - 1)], fill=C("steel_l"))
    d.rectangle([x, y, x + gw - 1, y + gh - 1], fill=C("shade1"))
    top = y + int(round(gh * 0.04)) + (1 if (hot and int(t * 6) % 2) else 0)
    d.rectangle([x, top, x + gw - 1, y + gh - 1], fill=C("cyan"))
    d.rectangle([x + gw // 2, top + 2, x + gw - 1, y + gh - 1], fill=C("fglow1"))                         # the shade half of the water
    d.line([(x, top), (x + gw - 1, top)], fill=C("steam3"))                                              # the lit surface
    d.line([(x + 1, y + 1), (x + 1, y + gh - 2)], fill=C("steam1"))                                      # the glass sheen
    mk = y + int(round(gh * 0.30))
    d.line([(x - 1, mk), (x + gw, mk)], fill=C("tabred"))                                                 # the top mark: the water is ABOVE it
    if hot:
        for k in range(3):
            ph = ((t * 1.7) + k / 3.0) % 1.0
            bxp = x + 1 + int((gw - 3) * hsh(k, int(t * 1.7 + k / 3.0)))
            byp = y + gh - 2 - int(ph * (gh - 4))
            if byp > top: d.point((bxp, byp), fill=C("steam3"))


def cup(d, rim, bot, rimw, level, sc, tag_level):
    """a glass mug: ink outline, pale glass, a bright sheen on the lit (left) side, a handle on the right; the tea (amber, bright surface line) rises with `level` (0..1 of the inner height).
    rim = (x, y) of the rim centre, bot = (x, y) of the base centre, rimw = rim width in px."""
    rx, ry = rim; bx, by = bot
    wt = rimw / 2.0; wb = wt * 0.86; h = by - ry
    if h < 6: return
    pts = [(rx - wt, ry), (rx + wt, ry), (bx + wb, by), (bx - wb, by)]
    # handle first (behind): a ring on the right
    hx = rx + wt + 1; hy = ry + h * 0.50; hr = h * 0.27
    d.ellipse([int(hx - hr * 0.55), int(hy - hr), int(hx + hr * 0.95), int(hy + hr)], outline=C("ink"), width=max(1, int(round(sc))))
    d.ellipse([int(hx - hr * 0.35), int(hy - hr * 0.78), int(hx + hr * 0.75), int(hy + hr * 0.78)], outline=C("steam1"), width=max(1, int(round(sc * 0.6))))
    d.polygon(pts, fill=C("steam0"), outline=C("ink"))
    # the inside back wall (a thin darker band under the rim reads as the glass depth)
    t2 = max(2, int(round(1.5 * sc)))
    d.polygon([(rx - wt + t2, ry + t2), (rx + wt - t2, ry + t2), (bx + wb - t2, by - t2), (bx - wb + t2, by - t2)], fill=C("steam1"))
    d.polygon([(rx + wt * 0.35, ry + t2), (rx + wt - t2, ry + t2), (bx + wb - t2, by - t2), (bx + wb * 0.35, by - t2)], fill=C("steam0"))           # the shade side of the glass
    inner_h = h - 2 * t2
    th = int(round(level * inner_h * 0.94))
    if th > 0:
        ty = by - t2 - th
        xl = lambda y: (bx - wb + t2) + ((rx - wt + t2) - (bx - wb + t2)) * (by - t2 - y) / max(1.0, inner_h)
        xr = lambda y: (bx + wb - t2) + ((rx + wt - t2) - (bx + wb - t2)) * (by - t2 - y) / max(1.0, inner_h)
        d.polygon([(xl(ty), ty), (xr(ty), ty), (bx + wb - t2, by - t2), (bx - wb + t2, by - t2)], fill=C("strip1"))
        d.polygon([(xl(ty), ty), (xl(ty) + (xr(ty) - xl(ty)) * 0.32, ty), (bx - wb * 0.4 + t2, by - t2), (bx - wb + t2, by - t2)], fill=C("strip2"))       # the lit left third
        d.rectangle([int(xr(ty) - (xr(ty) - xl(ty)) * 0.22), int(min(ty + 2, by - t2)), int(xr(ty)), int(by - t2)], fill=C("strip0"))                                          # the shade strip on the right
        d.line([(int(xl(ty)), ty), (int(xr(ty)), ty)], fill=C("strip3"))                                                                                    # the bright surface line
    d.line([(int(rx - wt + 1 + t2), ry + 2 + t2), (int(bx - wb + 1 + t2), by - 2 - t2)], fill=C("steam3"))                                                                      # the sheen
    d.line([(int(rx - wt), ry), (int(rx + wt), ry)], fill=C("steam3"))                                                                                       # the lit rim
    # a tea bag tag on a string over the right rim; it darkens with the level
    col = ["face_white", "paper_m", "strip2", "strip1"][tag_level]
    x0 = int(rx + wt * 0.9 + 2 * sc); y0 = int(ry + h * 0.08)
    d.line([(int(rx + wt * 0.4), ry + 1), (x0 + 2, y0 + int(4 * sc))], fill=C("steam0"))
    d.rectangle([x0 - 1, y0 - 1, x0 + int(3 * sc) + 1, y0 + int(4.5 * sc) + 1], fill=C("ink")); d.rectangle([x0, y0, x0 + int(3 * sc), y0 + int(4.5 * sc)], fill=C(col))
    d.point((x0 + int(1.5 * sc), y0 + int(1.5 * sc)), fill=C("tabred"))


def splash_crown(d, cx, cy, k, sc):
    """k = 0..5 frames-ish: a crown of droplets thrown up from the mug's mouth"""
    r = (3 + k * 1.6) * sc
    for a in range(-70, 71, 28):
        ang = math.radians(a)
        x = cx + r * math.sin(ang) * 1.1; y = cy - r * math.cos(ang) * (1.0 - k * 0.1) + k * 0.5 * sc
        drop(d, x, y, 3 if sc >= 1.4 else 2)


def puddle(d, cx, cy, w, sc):
    """a puddle of spilt water on the counter: a flat ellipse in three blue-white tones (rim, body, lit streak) with a bright glint pair"""
    w = max(3.0, w); h = max(2.0, w * 0.26)
    d.ellipse([int(cx - w / 2), int(cy - h / 2), int(cx + w / 2), int(cy + h / 2)], fill=C("steam0"))
    d.ellipse([int(cx - w * 0.42), int(cy - h * 0.40), int(cx + w * 0.42), int(cy + h * 0.38)], fill=C("steam1"))
    d.rectangle([int(cx - w * 0.28), int(cy - h * 0.22), int(cx - w * 0.28 + w * 0.22), int(cy - h * 0.22 + max(1, sc * 0.9))], fill=C("steam3"))
    if w > 14 * sc:
        d.point((int(cx + w * 0.18), int(cy + h * 0.05)), fill=C("cyan")); d.point((int(cx + w * 0.18) + 1, int(cy + h * 0.05)), fill=C("cyan"))


def edge_drips(d, x, y, t, sc, n=2):
    """drips that gather at the counter's edge and fall (stepped fall, a bead hangs first)"""
    for k in range(n):
        ph = (t * 1.3 + k * 0.5 + hsh(k, 2)) % 1.0
        xk = x + (k * 2 - 1) * 5 * sc
        if ph < 0.45:
            r = max(1, int(round((1 + ph * 3) * 0.5 * sc)))
            d.rectangle([int(xk), int(y), int(xk) + r, int(y) + r], fill=C("steam1")); d.point((int(xk), int(y)), fill=C("steam3"))
        else:
            q = (ph - 0.45) / 0.55; yy = y + q * q * 13 * sc
            drop(d, xk + 0.5, yy, 3 if sc >= 1.4 else 2)


def sweat(d, x, y, sc):
    """one sweat drop (a tall teardrop, cyan with a white core) at the temple"""
    s = max(1, int(round(sc)))
    pts = [(0, 0), (1, 0), (0, 1), (1, 1), (0, 2), (1, 2), (-1, 3), (0, 3), (1, 3), (2, 3), (-1, 4), (0, 4), (1, 4), (2, 4), (0, 5), (1, 5)]
    for (a, b) in pts:
        d.rectangle([int(x + a * s), int(y + b * s), int(x + a * s + s - 1), int(y + b * s + s - 1)], fill=C("cyan"))
    for (a, b) in ((0, 3), (0, 4)):
        d.rectangle([int(x + a * s), int(y + b * s), int(x + a * s + s - 1), int(y + b * s + s - 1)], fill=C("steam3"))
    d.line([(int(x - s), int(y + 3 * s)), (int(x - s), int(y + 5 * s))], fill=C("ink"))


def _rot(cx, cy, a):
    ca, sa = math.cos(a), math.sin(a)
    return lambda u, v: (cx + u * ca - v * sa, cy + u * sa + v * ca)


def sheet(d, cx, cy, w, h, rot, wet, strips=1, bend=0.0, flat=False, digits=True, date="18", soaked=False):
    """a page seen face-on, rotated about its centre. `strips` > 1 draws it as horizontal strips each shifted sideways by `bend` along an S curve: a limp, bent sheet.
    Top = paper-white with a red header and a block date; the lower third (wet > 0) is two dark wet tones with a wavy edge."""
    a = math.radians(rot); P = _rot(cx, cy, a)
    w = max(3.0, w); h = max(2.0, h)
    for i in range(strips):
        v0 = -h / 2 + h * i / strips; v1 = -h / 2 + h * (i + 1) / strips
        off = bend * math.sin((i + 0.5) / strips * math.pi * 1.6 - 0.4) * w * 0.10
        wv = w * (1 - 0.04 * abs(i - strips / 2.0) * (1 if strips > 1 else 0))
        poly = [P(-wv / 2 + off, v0), P(wv / 2 + off, v0), P(wv / 2 + off, v1 + 0.6), P(-wv / 2 + off, v1 + 0.6)]
        frac = (v0 + h / 2) / h
        wetfrac = 1 - wet
        base = C("paper_l")
        if wet > 0 and frac >= 0.66: base = C("paper_sm")
        if wet > 0 and frac >= 0.84: base = C("paper_sd")
        if soaked: base = [C("paper_sm"), C("paper_sm"), C("paper_sd"), C("paper_sd")][min(3, i)]
        if wet > 0 and flat: base = [C("paper_m"), C("paper_sm"), C("paper_sd"), C("paper_sd")][min(3, i)]
        d.polygon(poly, fill=base, outline=C("paper_o") if strips == 1 else None)
        if strips > 1:
            d.line([poly[0], poly[3]], fill=C("paper_o")); d.line([poly[1], poly[2]], fill=C("paper_o"))
            if i == 0: d.line([poly[0], poly[1]], fill=C("paper_o"))
            if i == strips - 1: d.line([poly[3], poly[2]], fill=C("paper_o"))
        if i == 0 and not flat:
            hp = [P(-w / 2 + off, v0), P(w / 2 + off, v0), P(w / 2 + off, v0 + h * 0.13), P(-w / 2 + off, v0 + h * 0.13)]
            d.polygon(hp, fill=C("tabred"))
    if digits and not flat and h > 14:                                    # the date: a 3x3 corner glyph (3 cells of the page's 44x50 grid tall), top right under the header
        G3 = {"0": "111101111", "1": "010010010", "2": "110010011", "7": "111001001", "8": "111101111", "9": "111111001"}
        cw = w / 44.0; ch = h / 50.0
        for gi, chd in enumerate(date):
            for q in range(9):
                if G3[chd][q] == "1":
                    u0 = -w / 2 + (34 + gi * 4 + q % 3) * cw; v0 = -h / 2 + (9 + q // 3) * ch
                    d.polygon([P(u0, v0), P(u0 + cw, v0), P(u0 + cw, v0 + ch), P(u0, v0 + ch)], fill=C("ink"))


def zig(d, x0, x1, y, widen, sc=1.0):
    """a ragged perforation parting across the page's top"""
    for x in range(int(x0), int(x1) + 1):
        yy = int(y) + (int(sc) if (x // max(1, int(2 * sc / 1.4))) % 2 else 0)
        d.rectangle([x, yy, x, yy + int(sc * 0.6)], fill=C("ink"))
        if widen:
            d.rectangle([x, yy + 1, x, yy + 1 + int(sc * 0.8)], fill=C("ink"))


def drape(d, lidL, lidR, lidtop, sc, drip_t):
    """the soaked page laid over the lid: it follows the dome, a corner hangs down the right shoulder, 2-3 drops fall from it"""
    lx, ly = lidL; rx, ry = lidR; tx, ty = lidtop
    w = rx - lx
    top = [(lx - 2 * sc, ly + 1 * sc), (tx - w * 0.25, ty - 3 * sc), (tx + w * 0.25, ty - 3 * sc), (rx + 4 * sc, ry - 1 * sc)]
    # sheet over the dome: three bent facets (paper-white, wet, dark wet)
    d.polygon([top[0], top[1], top[2], top[3], (rx + 3 * sc, ry + 6 * sc), (tx, ty + 8 * sc), (lx - 1 * sc, ly + 9 * sc)], fill=C("paper_sm"), outline=C("paper_o"))
    d.polygon([(lx - 1 * sc, ly + 6 * sc), (tx, ty + 4 * sc), (rx + 3 * sc, ry + 3 * sc), (rx + 3 * sc, ry + 6 * sc), (tx, ty + 8 * sc), (lx - 1 * sc, ly + 9 * sc)], fill=C("paper_sd"))
    d.polygon([(lx, ly + 8 * sc), (tx, ty + 7 * sc), (rx + 3 * sc, ry + 6 * sc), (rx + 3 * sc, ry + 6.5 * sc), (tx, ty + 8.2 * sc), (lx, ly + 9 * sc)], fill=C("paper_sd"))
    d.line([(tx - w * 0.2, ty - 1 * sc), (tx + w * 0.2, ty - 1 * sc)], fill=C("tabred"), width=max(1, int(sc * 0.8)))         # the red header seen across the top
    # the hanging corner on the right
    cx0 = rx + 2 * sc; cy0 = ry + 6 * sc
    d.polygon([(cx0 - 6 * sc, cy0 - 3 * sc), (cx0 + 3 * sc, cy0 - 3 * sc), (cx0 + 4 * sc, cy0 + 9 * sc), (cx0 + 1 * sc, cy0 + 12 * sc), (cx0 - 3 * sc, cy0 + 8 * sc)], fill=C("paper_sm"), outline=C("paper_o"))
    d.polygon([(cx0 - 3 * sc, cy0 + 4 * sc), (cx0 + 4 * sc, cy0 + 4 * sc), (cx0 + 1 * sc, cy0 + 12 * sc), (cx0 - 3 * sc, cy0 + 8 * sc)], fill=C("paper_sd"))
    for k in range(3):
        ph = (drip_t * 1.4 + k / 3.0) % 1.0
        drop(d, cx0 - 4 * sc + k * 3.2 * sc, cy0 + 12 * sc + ph * ph * 16 * sc, 3 if sc >= 1.4 else 2)


def chip(d, value, scale=3):
    d.rounded_rectangle([24, 344, 60, 374], radius=3, fill=C("ink"), outline=C("steam1"))
    s = str(value)
    w, _ = PE.text_size(s, scale)
    x = 24 + (37 - w) // 2
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    PE.text(ov, s, x, 352, scale, col=C("face_white"))
    return ov


def caption_layer(lines, cx=127):
    """a caption on its own RGBA layer: scale 2, white, 1 px dark outline plus a drop shadow, *highlight* word in yellow; 1 line y 72, 2 lines y 64 / 82"""
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ys = [72] if len(lines) == 1 else [64, 82]
    for ln, y in zip(lines, ys):
        PE.markup_line(ov, ln, cx, y, 2, C("face_white"), C("magnet"), outline=C("ink"), shadow=C("shade0"))
    return ov


def mug_icon(d, x, y):
    """end-card answer icon (x 24-56, y 232-264): a glass mug of amber tea with a wisp of steam on a light panel (32 x 32)"""
    d.rounded_rectangle([x, y, x + 32, y + 32], radius=3, fill=C("paper_m"), outline=C("ink"))
    cup(d, (x + 14, y + 12), (x + 14, y + 28), 17, 0.8, 0.9, 3)
    d.rectangle([x + 9, y + 3, x + 10, y + 7], fill=C("steel_m")); d.rectangle([x + 14, y + 2, x + 15, y + 6], fill=C("steel_m")); d.rectangle([x + 19, y + 3, x + 20, y + 7], fill=C("steel_m"))


def mop_icon(d, x, y):
    """end-card answer icon (32 x 32): a mop: a brown stick, a steel collar, a DROOPING grey-white strand head (long strands, ragged hem), on a light panel"""
    d.rounded_rectangle([x, y, x + 32, y + 32], radius=3, fill=C("paper_m"), outline=C("ink"))
    d.rectangle([x + 14, y + 3, x + 17, y + 16], fill=C("face_earth2"), outline=C("ink"))                      # the stick
    d.line([(x + 15, y + 4), (x + 15, y + 15)], fill=C("strip1"))
    d.rectangle([x + 12, y + 16, x + 19, y + 19], fill=C("steel_m"), outline=C("ink"))                         # the collar
    d.polygon([(x + 11, y + 20), (x + 20, y + 20), (x + 26, y + 25), (x + 27, y + 30), (x + 5, y + 30), (x + 6, y + 25)], fill=C("steel_h"), outline=C("ink"))   # the strand head: pale, drooping outward
    d.polygon([(x + 19, y + 21), (x + 20, y + 21), (x + 25, y + 25), (x + 26, y + 29), (x + 20, y + 29)], fill=C("steel_l"))                  # the shade side
    for k, xx in enumerate((9, 12, 15, 18, 21, 24)):                                                                       # slits between the hanging strands, ragged lengths
        d.line([(x + xx, y + 24 + (k % 2)), (x + xx + (xx - 16) // 4, y + 29)], fill=C("steel_m"))
    for xx in (7, 11, 16, 22, 25):
        d.point((x + xx, y + 30), fill=C("steel_h"))                                                                       # a ragged hem


def comments_icon(d, x=22, y=384):
    """a speech bubble with a bold tick (x 70-98, y 348-372): 28 x 22 with a 3 px tick"""
    d.rounded_rectangle([x, y, x + 28, y + 19], radius=4, fill=C("face_white"), outline=C("ink"))
    d.polygon([(x + 4, y + 19), (x + 11, y + 19), (x + 3, y + 25)], fill=C("face_white"), outline=C("ink")); d.line([(x + 5, y + 19), (x + 10, y + 19)], fill=C("face_white"))
    tick = [(x + 7, y + 10), (x + 11, y + 14), (x + 21, y + 4)]
    for dx in (-1, 0, 1):
        d.line([(tick[0][0] + dx, tick[0][1]), (tick[1][0] + dx, tick[1][1]), (tick[2][0] + dx, tick[2][1])], fill=C("ink"), width=1)
    for dx in (0,):
        d.line([(tick[0][0] + dx, tick[0][1]), (tick[1][0] + dx, tick[1][1]), (tick[2][0] + dx, tick[2][1])], fill=C("plant_m"), width=1)
