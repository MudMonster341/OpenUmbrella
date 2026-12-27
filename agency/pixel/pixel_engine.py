"""pixel_engine.py - shared code for the `pixel_mascot` style (market_research_and_intelligence/styles/pixel_mascot.md).

A 360x640 art grid drawn with PIL (no antialiasing) and numpy, scaled 3x nearest-neighbour to 1080x1920 at encode time.
Own palette, own 5x7 bitmap font drawn from the glyph table below (no font files, no licences), own shading helpers.
No third-party art. Standard library + numpy + Pillow only (all already installed).
"""
import math
import numpy as np
from PIL import Image, ImageDraw

W, H, SCALE = 360, 640, 3


def hexc(s):
    s = s.lstrip("#")
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))


# ---- palette: ramps of 5 (dark -> light) plus a few signals. See the style doc section 3. ----
PAL_HEX = {
    "ink": "#0b0a1a",
    "night0": "#14122e", "night1": "#1f1b45", "night2": "#2d2760", "dusk": "#4a3a7a", "mauve": "#7a5a9a",
    "earth0": "#2a1c1a", "earth1": "#46302a", "earth2": "#6a4a38", "earth3": "#8c6a50", "earth4": "#b08a68",
    "rock0": "#2a2438", "rock1": "#4b4463", "rock2": "#6d6590", "rock3": "#9a92b8", "rock4": "#c4bedc",
    "snow": "#eef4ff", "ice": "#9fd0f0", "ice2": "#5fa0d8",
    "copper0": "#5a2a1c", "copper1": "#8a4226", "copper2": "#b8602e", "copper3": "#e89a52", "copper4": "#ffd29a",
    "cream": "#f4e8c8", "white": "#fdf8ec",
    "yellow": "#ffd23f", "orange": "#ff8a3d", "red": "#e5484d", "pink": "#ff9ab8",
    "sea0": "#06203a", "sea1": "#0f3b5f", "sea2": "#1b6f9a", "sea3": "#3fb0d0", "sea4": "#9fe6e0",
    "oct0": "#5e1f45", "oct1": "#8a2f58", "oct2": "#c8527a", "oct3": "#ee86a8", "oct4": "#ffc4d4",
    "sand0": "#5a4238", "sand1": "#8c6a58", "sand2": "#c49a74", "sand3": "#e8c796",
    "green0": "#1f4a3a", "green1": "#3f8f4a", "green2": "#8acb5a",
    "blood0": "#2f6bff", "blood1": "#7fb0ff",
    "coral0": "#a03a5a", "coral1": "#e8607a", "teal": "#2ec4b6",
}
C = {k: hexc(v) for k, v in PAL_HEX.items()}
RAMP_EARTH = [C[f"earth{i}"] for i in range(5)]
RAMP_ROCK = [C[f"rock{i}"] for i in range(5)]
RAMP_ICE = [C["rock1"], C["rock2"], C["rock3"], C["ice2"], C["ice"]]
RAMP_COPPER = [C[f"copper{i}"] for i in range(5)]
RAMP_SEA = [C[f"sea{i}"] for i in range(5)]
RAMP_OCT = [C[f"oct{i}"] for i in range(5)]
RAMP_SAND = [C["sand0"], C["sand1"], C["sand2"], C["sand3"], C["cream"]]
RAMP_GREEN = [C["green0"], C["green1"], C["green2"]]

BAYER4 = (np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) + 0.5) / 16.0


def bayer(h, w, ox=0, oy=0):
    ys = (np.arange(h) + oy) % 4
    xs = (np.arange(w) + ox) % 4
    return BAYER4[np.ix_(ys, xs)]


def rgba(c, a=255):
    return (c[0], c[1], c[2], a)


def new(w=W, h=H, fill=None):
    return Image.new("RGBA", (w, h), fill if fill is not None else (0, 0, 0, 0))


def clamp01(x):
    return max(0.0, min(1.0, x))


def ease(t):
    t = clamp01(t)
    return t * t * (3 - 2 * t)


def ease_out_back(t, s=1.9):
    t = clamp01(t) - 1
    return t * t * ((s + 1) * t + s) + 1


def vnoise(w, h, cell, seed):
    """smooth value noise 0..1, size (h, w)"""
    rng = np.random.default_rng(seed)
    g = rng.random((h // cell + 3, w // cell + 3)).astype(np.float32)
    im = Image.fromarray(g, mode="F").resize(((w // cell + 3) * cell, (h // cell + 3) * cell), Image.BICUBIC)
    a = np.array(im)[:h, :w]
    return np.clip(a, 0, 1)


def shift(A, dy, dx):
    """B[y,x] = A[y-dy, x-dx], zero filled"""
    B = np.zeros_like(A)
    h, w = A.shape
    ys0, ys1 = max(0, dy), min(h, h + dy)
    xs0, xs1 = max(0, dx), min(w, w + dx)
    B[ys0:ys1, xs0:xs1] = A[ys0 - dy:ys1 - dy, xs0 - dx:xs1 - dx]
    return B


def dilate4(A):
    return A | shift(A, 1, 0) | shift(A, -1, 0) | shift(A, 0, 1) | shift(A, 0, -1)


def dilate8(A):
    return dilate4(A) | shift(A, 1, 1) | shift(A, -1, -1) | shift(A, 1, -1) | shift(A, -1, 1)


def part(spr, drawfn, base, hi=None, lo=None, outline=True, d_hi=2, d_lo=4, spec=None):
    """draw a shaded, outlined part onto an RGBA sprite. drawfn(draw) paints 255 into a mask.
    Light comes from the top-left: hi on top-left rims, lo on bottom-right rims."""
    m = Image.new("L", spr.size, 0)
    drawfn(ImageDraw.Draw(m))
    A = np.array(m) > 0
    arr = np.array(spr)
    if outline:
        ring = dilate4(A) & ~A
        arr[ring] = (*C["ink"], 255)
    arr[A] = (*base, 255)
    if hi is not None:
        arr[A & ~shift(A, d_hi, d_hi)] = (*hi, 255)
    if lo is not None:
        arr[A & ~shift(A, -d_lo, -d_lo)] = (*lo, 255)
    if spec is not None:
        arr[A & ~shift(A, d_hi + 1, d_hi + 1) & shift(A, -3, -3)] = (*spec, 255)
    spr.paste(Image.fromarray(arr), (0, 0))
    return A


def stroke(draw, pts, r0, r1, fill=255):
    """round-brush polyline, radius easing r0 -> r1 along the path"""
    n = len(pts)
    for i in range(n - 1):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        steps = max(1, int(max(abs(x1 - x0), abs(y1 - y0))))
        for s in range(steps):
            f = s / steps
            x, y = x0 + (x1 - x0) * f, y0 + (y1 - y0) * f
            u = (i + f) / max(1, n - 1)
            r = r0 + (r1 - r0) * u
            draw.ellipse([x - r, y - r, x + r, y + r], fill=fill)


# ---------------------------------------------------------------- font: our own 5x7 bitmap glyphs
_G = {}


def _g(ch, rows):
    _G[ch] = np.array([[c == "#" for c in r] for r in rows], bool)


_g("A", [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"])
_g("B", ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."])
_g("C", [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."])
_g("D", ["###..", "#..#.", "#...#", "#...#", "#...#", "#..#.", "###.."])
_g("E", ["#####", "#....", "#....", "####.", "#....", "#....", "#####"])
_g("F", ["#####", "#....", "#....", "####.", "#....", "#....", "#...."])
_g("G", [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."])
_g("H", ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"])
_g("I", [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."])
_g("J", ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."])
_g("K", ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"])
_g("L", ["#....", "#....", "#....", "#....", "#....", "#....", "#####"])
_g("M", ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"])
_g("N", ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"])
_g("O", [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."])
_g("P", ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."])
_g("Q", [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"])
_g("R", ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"])
_g("S", [".####", "#....", "#....", ".###.", "....#", "....#", "####."])
_g("T", ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."])
_g("U", ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."])
_g("V", ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."])
_g("W", ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"])
_g("X", ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"])
_g("Y", ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."])
_g("Z", ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"])
_g("0", [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."])
_g("1", ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."])
_g("2", [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"])
_g("3", ["####.", "....#", "....#", ".###.", "....#", "....#", "####."])
_g("4", ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."])
_g("5", ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."])
_g("6", [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."])
_g("7", ["#####", "....#", "...#.", "..#..", ".#...", ".#...", ".#..."])
_g("8", [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."])
_g("9", [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."])
_g(" ", ["...", "...", "...", "...", "...", "...", "..."])
_g(".", [".", ".", ".", ".", ".", ".", "#"])
_g(",", ["..", "..", "..", "..", ".#", ".#", "#."])
_g("?", [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."])
_g("!", ["#", "#", "#", "#", "#", ".", "#"])
_g("'", ["#", "#", ".", ".", ".", ".", "."])
_g("-", ["...", "...", "...", "###", "...", "...", "..."])
_g(":", [".", ".", "#", ".", "#", ".", "."])
_g("%", ["##..#", "##..#", "...#.", "..#..", ".#...", "#..##", "#..##"])
_g("°", [".#.", "#.#", ".#.", "...", "...", "...", "..."])
_g("/", ["....#", "...#.", "...#.", "..#..", ".#...", ".#...", "#...."])
_g("+", [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."])
_g("~", [".....", ".....", ".#...", "#.#.#", "...#.", ".....", "....."])
_g("=", [".....", ".....", "#####", ".....", "#####", ".....", "....."])


def text_size(s, scale=1):
    w = sum(_G.get(ch, _G["?"]).shape[1] + 1 for ch in s) - 1
    return w * scale, 7 * scale


def text_mask(s, scale=1):
    cols = []
    for ch in s:
        g = _G.get(ch, _G["?"])
        cols.append(g)
        cols.append(np.zeros((7, 1), bool))
    m = np.concatenate(cols[:-1], axis=1) if cols else np.zeros((7, 1), bool)
    if scale > 1:
        m = np.kron(m, np.ones((scale, scale), bool))
    return m


def stamp_mask(dst, m, x, y, col, outline=None, shadow=None):
    """paint a bool mask onto dst (RGBA) at x,y"""
    h, w = m.shape
    pad = 2
    big = np.zeros((h + 2 * pad, w + 2 * pad), bool)
    big[pad:pad + h, pad:pad + w] = m
    if shadow is not None:
        sh = shift(dilate8(big) if outline is not None else big, 2, 1)
        dst.paste(Image.new("RGBA", sh.shape[::-1], rgba(shadow)), (x - pad, y - pad), Image.fromarray((sh * 255).astype(np.uint8)))
    if outline is not None:
        o = dilate8(big)
        dst.paste(Image.new("RGBA", o.shape[::-1], rgba(outline)), (x - pad, y - pad), Image.fromarray((o * 255).astype(np.uint8)))
    dst.paste(Image.new("RGBA", big.shape[::-1], rgba(col)), (x - pad, y - pad), Image.fromarray((big * 255).astype(np.uint8)))


def text(dst, s, x, y, scale=1, col=None, outline=None, shadow=None, anchor="l"):
    col = col or C["white"]
    w, _ = text_size(s, scale)
    if anchor == "c":
        x = x - w // 2
    elif anchor == "r":
        x = x - w
    stamp_mask(dst, text_mask(s, scale), int(x), int(y), col, outline, shadow)
    return w


def markup_line(dst, s, cx, y, scale, col, hl_col, flick=False, outline=None, shadow=None):
    """centre a line; text between *...* is drawn in hl_col"""
    segs, cur, on = [], "", False
    for ch in s:
        if ch == "*":
            if cur:
                segs.append((cur, on))
            cur, on = "", not on
        else:
            cur += ch
    if cur:
        segs.append((cur, on))
    total = sum(text_size(t, scale)[0] for t, _ in segs)
    # inter-segment gap is part of the glyph spacing already (spaces live inside segments)
    gap = scale
    total += gap * (len(segs) - 1)
    x = cx - total // 2
    for t, hl in segs:
        c = (C["white"] if flick else hl_col) if hl else col
        x += text(dst, t, x, y, scale, c, outline, shadow) + gap
    return total


def paste(dst, spr, x, y):
    dst.paste(spr, (int(x), int(y)), spr)


def to_frame_bytes(img):
    a = np.asarray(img.convert("RGB"))
    return np.repeat(np.repeat(a, SCALE, axis=0), SCALE, axis=1).tobytes()


def dither_gradient(h, w, stops, v0, v1, ox=0, oy=0, gamma=1.0):
    """vertical bayer-dithered gradient through palette `stops` (list of rgb); v goes v0 -> v1 over h rows (0..1 = first..last stop)"""
    n = len(stops)
    lut = np.array(stops, np.uint8)
    v = np.linspace(v0, v1, h)[:, None]
    v = np.clip(v, 0, 1) ** gamma
    idx = np.floor(v * (n - 1) + bayer(h, w, ox, oy) * 1.0 - 0.0).astype(int)
    idx = np.clip(idx, 0, n - 1)
    return lut[idx]
