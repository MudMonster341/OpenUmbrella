"""octopus2.py - v2 of 'Octopus, three hearts' (pixel_mascot). Hero role: the octopus.

v2 (critic round): five different compositions (wide seabed, x-ray cutaway close-up, wide with the swim starting, x-ray swim close-up, a low
crawl); the octopus really swims (mantle squeeze, jet, trailing arms, tilt, scrolling water) and really crawls (arms reach, plant and pull);
the cutaway shows three hearts beating, blue blood flowing, and the body heart stopping; fish are drawn behind the hero; 60 fps.
The cutaway is a schematic, not an anatomical drawing.
"""
import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from pixel_engine import *
import common2 as K2
from common2 import FPS
from reel_octopus import draw_heart

HERE = Path(__file__).resolve().parent
JET = 1.3


def stopped(t):
    return 21.0 <= t < 28.0


def pulse_times(cfg):
    T = cfg["heart_period"]
    out = {"gill": [], "body": []}
    k = 0
    while k * T < cfg["dur"]:
        out["gill"].append(k * T)
        tb = k * T + 0.15
        if not stopped(tb):
            out["body"].append(tb)
        k += 1
    return out


def pulse_scale(times, t):
    for tp in times:
        a = t - tp
        if 0 <= a < 0.2:
            return 1.4 if a < 0.067 else (1.2 if a < 0.133 else 1.1)
    return 1.0


def jetp(t, t0):
    ph = ((t - t0) % JET) / JET
    return max(0.0, 1.0 - ph * 2.6) ** 1.5, ph


# ------------------------------------------------------------------------------------------------ face (bigger, clearer than v1)
def face2(spr, cx, cy, expr, closed, gaze, S):
    d = ImageDraw.Draw(spr)
    ink, white = rgba(C["ink"]), rgba(C["white"])
    ex, ey = int(24 * S), int(30 * S)
    rx, ry = int(10 * S), int(12 * S)
    gx, gy = gaze
    squint = {"determined": 0.65, "calm": 0.8}.get(expr, 1.0)
    for side in (-1, 1):
        x, y = cx + side * ex, cy + ey
        if closed or expr == "proud":
            if expr == "proud" and not closed:
                d.arc([x - rx, y - ry // 2, x + rx, y + ry // 2 + 4], 200, 340, fill=ink, width=3)     # happy closed eye ^
            else:
                d.line([x - rx, y, x + rx, y], fill=ink, width=2)
            continue
        h = int(ry * (1.25 if expr == "hopeful" else squint))
        d.ellipse([x - rx, y - h, x + rx, y + h], fill=white, outline=ink)
        pr = max(3, int(rx * 0.55))
        px, py = x + gx + (side * 0 if expr != "curious" else 2), y + gy + (3 if expr in ("tired",) else 0)
        d.ellipse([px - pr, py - pr - 1, px + pr, py + pr + 1], fill=ink)
        d.point([(px - 2, py - 3), (px - 1, py - 3)], white)
        if expr == "hopeful":
            d.point([(px + 2, py + 1)], white)
        if expr in ("tired", "calm"):     # heavy upper lid in head colour
            lid = int(h * (1.0 if expr == "tired" else 0.5))
            d.rectangle([x - rx - 1, y - h - 1, x + rx + 1, y - h + lid], fill=rgba(C["oct2"]))
            d.line([x - rx, y - h + lid, x + rx, y - h + lid], fill=ink, width=2)
    by = cy + ey - int(22 * S)
    bw = int(13 * S)
    for side in (-1, 1):
        x = cx + side * ex
        if expr == "determined":
            d.line([x + side * bw, by - 6, x - side * bw, by + 6], fill=ink, width=3)
        elif expr == "tired":
            d.line([x + side * bw, by + 6, x - side * bw, by - 2], fill=ink, width=3)
        elif expr == "curious":
            yy = by - (10 if side > 0 else 0)
            d.arc([x - bw, yy - 8, x + bw, yy + 6], 200, 340, fill=ink, width=3)
        elif expr == "hopeful":
            d.line([x + side * bw, by + 3, x - side * bw, by - 6], fill=ink, width=3)
        elif expr == "happy":
            d.arc([x - bw, by - 8, x + bw, by + 8], 200, 340, fill=ink, width=3)
        else:
            d.line([x - bw, by, x + bw, by - 1], fill=ink, width=3)
    my = cy + int(62 * S)
    mw = int(15 * S)
    if expr == "happy":
        d.chord([cx - mw, my - 12, cx + mw, my + 12], 0, 180, fill=rgba(C["oct0"]), outline=ink)
        d.chord([cx - mw // 2, my, cx + mw // 2, my + 11], 0, 180, fill=rgba(C["red"]))
    elif expr == "proud":
        d.chord([cx - mw, my - 12, cx + mw, my + 12], 0, 180, fill=rgba(C["oct0"]), outline=ink)
        d.line([cx - mw, my, cx + mw, my], fill=ink, width=2)
        for side in (-1, 1):
            d.rectangle([cx + side * (ex + rx) - 5, cy + ey + 10, cx + side * (ex + rx) + 5, cy + ey + 14], fill=rgba(C["pink"]))
    elif expr == "curious":
        d.ellipse([cx - 6, my - 8, cx + 8, my + 8], fill=rgba(C["oct0"]), outline=ink, width=2)
    elif expr == "determined":
        d.line([cx - mw, my + 2, cx + mw, my + 2], fill=ink, width=4)
        d.line([cx - mw, my, cx - mw, my + 5], fill=ink, width=3); d.line([cx + mw, my, cx + mw, my + 5], fill=ink, width=3)
    elif expr == "tired":
        pts = [(cx - mw + i * 5, my + 4 + (3 if i % 2 else 0)) for i in range(7)]
        d.line(pts, fill=ink, width=3)
        x = cx + ex + rx + 6
        d.ellipse([x - 3, cy + ey - 20, x + 3, cy + ey - 10], fill=rgba(C["ice"]), outline=ink)
    elif expr == "hopeful":
        d.ellipse([cx - 8, my - 8, cx + 8, my + 9], fill=rgba(C["oct0"]), outline=ink, width=2)
        d.ellipse([cx - 4, my + 1, cx + 4, my + 8], fill=rgba(C["red"]))
    else:   # calm
        d.arc([cx - mw, my - 10, cx + mw, my + 6], 20, 160, fill=ink, width=3)


# ------------------------------------------------------------------------------------------------ the octopus
def arm_path(i, mode, t, S, jet=0.0, scale_len=1.0):
    ang = (i - 3.5) / 3.5
    bx, by = ang * 44, 62
    N = 16
    pts = []
    for k in range(N + 1):
        s = k / N
        c = max(0.0, (s - 0.68) / 0.32) ** 2
        if mode == "calm" or mode == "anticipate":
            spread = (78 if mode == "calm" else 26) * scale_len
            L = (112 if mode == "calm" else 128) * scale_len
            wav = math.sin(t * 2.4 + i * 0.9 + s * 3.4) * (14 if mode == "calm" else 5) * s
            x = bx + ang * s * spread + wav + (1 if i % 2 else -1) * ang * c * 26
            y = by + s * L * (1 - 0.15 * abs(ang)) - c * 20
        elif mode == "swim":
            spread = 6 + 42 * (1 - jet)
            L = (150 - 26 * jet) * scale_len
            wav = math.sin(t * 5.0 + i * 0.8 - s * 4.0) * (3 + 7 * (1 - jet)) * s
            x = bx * (1 - 0.5 * s) + ang * s * spread + wav
            y = by + s * L + c * 6 * math.sin(t * 6 + i)
        else:   # crawl: arms radiate low along the floor, reach / plant / pull
            ph = (t * 0.62 + i * 0.37) % 1.0
            reach = math.sin(ph * 2 * math.pi)
            side = 1 if ang >= 0 else -1
            Lx = (66 + 46 * abs(ang) + 22 * reach * (1 if ang > 0 else -0.6)) * scale_len
            x = bx + side * s * Lx + (1 if i % 2 else -1) * c * 12 * (1 if reach > 0 else 0.3)
            lift = max(0.0, reach) * 16 * math.sin(s * math.pi)
            y = by + s * 20 - lift - c * (14 if reach > 0.2 else 4)
        pts.append((x * S, y * S))
    return pts


def octopus_sprite(S, mode, t, expr, closed, gaze, xray, sq=0.0, jet=0.0, hearts=None, flows=None, focus="", blue=False, stop=False):
    """returns (sprite, pivot). pivot = centre of the head. hearts = (gill_scale, body_scale) pulses. flows = phase 0..1 of the blood dots"""
    cx, cy = int(190 * S), int(130 * S)
    spr = new(int(380 * S), int(430 * S))
    # arms: outer first so inner ones overlap them
    order = sorted(range(8), key=lambda i: -abs(i - 3.5))
    for i in order:
        pts = [(cx + p[0], cy + p[1]) for p in arm_path(i, mode, t, S, jet, 0.7 if xray and mode == "calm" else 1.0)]

        def tent(dr, pts=pts): stroke(dr, pts, 11 * S, 2.2 * S)
        part(spr, tent, C["oct2"], C["oct3"], C["oct1"], d_hi=2, d_lo=3)
        dd = ImageDraw.Draw(spr)
        for k in range(2, len(pts) - 1, 2):
            (x1, y1), (x2, y2) = pts[k], pts[k + 1]
            nx, ny = -(y2 - y1), (x2 - x1)
            nl = math.hypot(nx, ny) or 1
            if ny < 0:
                nx, ny = -nx, -ny
            r = (11 - 8.8 * k / len(pts)) * S
            dd.point((int(x1 + nx / nl * r * 0.45), int(y1 + ny / nl * r * 0.45)), rgba(C["oct4"]))
            dd.point((int(x1 + nx / nl * r * 0.45) + 1, int(y1 + ny / nl * r * 0.45)), rgba(C["oct3"]))
    hx, hy = 62 * S * (1 - 0.18 * sq), 74 * S * (1 + 0.10 * sq)
    # a pointed mantle when squeezing
    def head(dr): dr.ellipse([cx - hx, cy - hy, cx + hx, cy + hy], fill=255)
    A = part(spr, head, C["oct2"], C["oct3"], C["oct1"], d_hi=int(3 * S), d_lo=int(7 * S), spec=C["oct4"])
    arr = np.array(spr)
    # camouflage blotches only on the top of the mantle, away from the face
    n = vnoise(spr.size[0], spr.size[1], 7, 5) > 0.70
    rows = np.arange(spr.size[1])[:, None]
    blot = A & n & (rows < cy - 22 * S)
    arr[blot] = (*C["oct1"], 255)
    spr = Image.fromarray(arr)
    d = ImageDraw.Draw(spr)
    if xray:
        # a cutaway window in the mantle: dark scanner interior, schematic organs, blood dots
        wx0, wy0, wx1, wy1 = cx - 50 * S, cy - 58 * S, cx + 50 * S, cy + 14 * S
        d.ellipse([wx0 - 3, wy0 - 3, wx1 + 3, wy1 + 3], fill=rgba(C["oct4"]), outline=ink_)
        d.ellipse([wx0, wy0, wx1, wy1], fill=rgba(C["sea0"]))
        for yy in range(int(wy0) + 2, int(wy1), 4):          # scan lines
            d.line([(wx0 + 8, yy), (wx1 - 8, yy)], fill=rgba(C["sea1"]))
        d.ellipse([wx0, wy0, wx1, wy1], outline=rgba(C["sea3"]))
        gp, bp = hearts if hearts else (1.0, 1.0)
        def W_(x, y): return (cx + x * S, cy - 22 * S + y * S)
        # gills
        for side in (-1, 1):
            gx0, gy0 = W_(side * 32, -22)
            for k in range(6):
                a = math.radians(-70 + k * 28) if side > 0 else math.radians(250 - k * 28)
                d.line([(gx0, gy0 + 12 * S), (gx0 + math.cos(a) * 14 * S, gy0 + 12 * S + math.sin(a) * 22 * S)], fill=rgba(C["teal"]), width=2)
        # vessels
        paths = {
            "gh_to_gill": [[(-36, 0), (-36, -12), (-32, -24)], [(36, 0), (36, -12), (32, -24)]],
            "gill_to_body": [[(-28, -24), (-16, -20), (-7, -16)], [(28, -24), (16, -20), (7, -16)]],
            "body_out": [[(0, -22), (0, -40), (-12, -50)], [(0, -22), (0, -40), (12, -50)]],
            "body_ret": [[(-46, -34), (-46, -12), (-38, -2)], [(46, -34), (46, -12), (38, -2)]],
        }
        frozen = {"gill_to_body", "body_out", "body_ret"} if stop else set()
        for key, plist in paths.items():
            for pl in plist:
                pp = [W_(x, y) for x, y in pl]
                d.line(pp, fill=rgba(C["blood0"]), width=max(1, int(2 * S)))
                if blue:
                    d.line(pp, fill=rgba(C["blood1"]), width=1)
                seglen = [math.hypot(pp[j + 1][0] - pp[j][0], pp[j + 1][1] - pp[j][1]) for j in range(len(pp) - 1)]
                tot = sum(seglen) or 1
                for k in range(4):
                    u = ((k / 4.0) + (0.0 if key in frozen else flows)) % 1.0 * tot
                    for j, sl in enumerate(seglen):
                        if u <= sl:
                            f = u / (sl or 1)
                            px = pp[j][0] + (pp[j + 1][0] - pp[j][0]) * f
                            py = pp[j][1] + (pp[j + 1][1] - pp[j][1]) * f
                            col = C["rock2"] if key in frozen else C["blood1"]
                            d.rectangle([px - 1, py - 1, px + 1, py + 1], fill=rgba(col))
                            break
                        u -= sl
        # hearts: two small gill hearts and the big body heart
        for side in (-1, 1):
            hxy = W_(side * 36, 4)
            draw_heart(spr, int(hxy[0]), int(hxy[1]), max(1, int(round(2 * S * gp * 0.8))), C["red"] if gp > 1.0 else C["coral1"], C["white"] if gp > 1.0 else C["pink"])
        hb = W_(0, -16)
        if stop:
            draw_heart(spr, int(hb[0]), int(hb[1]), max(1, int(round(3 * S * 0.8))), C["rock1"], C["rock2"], x_mark=True)
        else:
            draw_heart(spr, int(hb[0]), int(hb[1]), max(1, int(round(3 * S * 0.8 * bp))), C["red"] if bp > 1.0 else C["coral1"], C["white"] if bp > 1.0 else C["pink"])
        if focus:
            for (px, py) in ([W_(-36, 4), W_(36, 4)] if focus == "gill" else [W_(0, -16)]):
                r = (13 if focus == "gill" else 19) * S
                d.ellipse([px - r, py - r, px + r, py + r], outline=rgba(C["yellow"]), width=2)
    face2(spr, cx, cy, expr, closed, gaze, S)
    return spr, (cx, cy)


ink_ = rgba(C["ink"])


# ------------------------------------------------------------------------------------------------ the film
class Octopus:
    def __init__(self, path=None):
        import time
        t0 = time.time()
        self.cfg = K2.load(path or HERE / "beats" / "octopus_v2.json")
        self.beats = self.cfg["beats"]
        self.dur = self.cfg["dur"]
        self.nf = int(round(self.dur * FPS))
        rng = np.random.default_rng(12)
        self.blink, self.gaze = K2.Blinker(8, self.dur), K2.Gaze(9, self.dur)
        self.specks = K2.Specks(21, 120, box=(0, 0, W, 440), cols=[C["sea4"], C["white"], C["sea3"]])
        self.bubbles = [(float(rng.random() * W), float(rng.random() * 700), float(rng.random() * 0.7 + 0.5), int(rng.integers(1, 4)), float(rng.random() * 6.28)) for _ in range(22)]
        self.fish = [(float(rng.random() * 500), int(rng.integers(190, 330)), float(rng.random() * 0.8 + 0.4), int(rng.integers(0, 2)) * 2 - 1, int(rng.integers(9, 15))) for _ in range(4)]
        self.sand = self.build_sand()
        self.far_l = self.build_far()
        self.mid_l = self.build_mid()
        self.front = self.build_front()
        self.pt = pulse_times(self.cfg)
        # scroll position (px) accumulated from a speed that depends on what the octopus is doing
        sc, x = [], 0.0
        for i in range(self.nf):
            t = i / FPS
            if 21.0 <= t < 22.5:
                p, ph = jetp(t, 21.0); v = 30 + 160 * p
            elif 22.5 <= t < 28.0:
                p, ph = jetp(t, 22.5); v = 60 + 300 * p
            elif t >= 28.0:
                v = 16
            else:
                v = 3
            x += v / FPS
            sc.append(x)
        self.scroll = sc
        self.build_time = time.time() - t0

    # ------------------------------------------------ backgrounds
    def build_sand(self):
        h = H - 400
        n = vnoise(W, h, 4, 3); n2 = vnoise(W, h, 10, 4)
        v = 0.55 * n + 0.45 * n2 + np.linspace(0.25, -0.15, h)[:, None]
        idx = np.clip(np.floor(v * 3.6 + (bayer(h, W) - 0.5) * 0.9), 0, 3).astype(int)
        a = np.zeros((h, W, 4), np.uint8)
        a[..., :3] = np.array(RAMP_SAND[:4], np.uint8)[idx]
        a[..., 3] = 255
        for y in range(8, h, 22):
            for x in range(0, W, 3):
                yy = y + int(2 * math.sin(x * 0.07 + y))
                if 0 <= yy < h and (x // 3) % 3 != 2:
                    a[yy, x] = (*C["sand3"], 255)
        a[:2] = (*C["sand3"], 255)
        im = Image.fromarray(a)
        d = ImageDraw.Draw(im)
        rng = np.random.default_rng(77)
        # hand-placed detail on the seabed: shells, a bottle, bones, pebble clusters, tube worms, a small wreck plank
        for _ in range(9):
            x, y = int(rng.integers(8, W - 8)), int(rng.integers(120, h - 20))
            k = int(rng.integers(0, 4))
            if k == 0:
                d.pieslice([x - 9, y - 9, x + 9, y + 9], 180, 360, fill=rgba(C["cream"]), outline=rgba(C["ink"]))
                for a_ in (200, 230, 260, 290, 320):
                    d.line([x, y, x + math.cos(math.radians(a_)) * 8, y + math.sin(math.radians(a_)) * 8], fill=rgba(C["sand2"]))
            elif k == 1:
                for dx in (-8, 0, 7):
                    d.ellipse([x + dx - 5, y - 3, x + dx + 5, y + 3], fill=rgba(C["rock2"]), outline=rgba(C["ink"]))
            elif k == 2:
                d.rectangle([x - 14, y, x + 14, y + 6], fill=rgba(C["earth2"]), outline=rgba(C["ink"]))
                d.line([(x - 10, y + 2), (x + 8, y + 2)], fill=rgba(C["earth4"]))
            else:
                for dx in (-6, 0, 6):
                    d.line([(x + dx, y), (x + dx, y - 12 - abs(dx))], fill=rgba(C["coral1"]), width=3)
                    d.ellipse([x + dx - 2, y - 15 - abs(dx), x + dx + 2, y - 11 - abs(dx)], fill=rgba(C["pink"]))
        return im

    def build_far(self):
        img = new(); d = ImageDraw.Draw(img); rng = np.random.default_rng(31)
        for (x0, x1, top) in ((-10, 80, 300), (255, 372, 270), (130, 205, 345)):
            d.polygon([(x0, 410), (x0 + 10, top + 24), (x0 + 22, top), ((x0 + x1) // 2, top - 8), (x1 - 20, top + 6), (x1 - 6, top + 34), (x1, 410)], fill=rgba(C["sea1"]), outline=rgba(C["sea0"]))
            for _ in range(40):
                px, py = int(rng.integers(x0 + 6, x1 - 6)), int(rng.integers(top + 14, 406))
                d.point((px, py), rgba(C["sea0"])); d.point((px + 1, py), rgba(C["sea2"]))
        d.rectangle([0, 405, W, 420], fill=rgba(C["sea1"]))
        return img

    def build_mid(self):
        img = new(); d = ImageDraw.Draw(img); rng = np.random.default_rng(41)
        def branch(x, y, ang, ln, depth, col, wd):
            x2, y2 = x + math.cos(ang) * ln, y - math.sin(ang) * ln
            d.line([x, y, x2, y2], fill=rgba(col), width=wd)
            if depth > 0:
                branch(x2, y2, ang + 0.5, ln * 0.72, depth - 1, col, max(1, wd - 1)); branch(x2, y2, ang - 0.45, ln * 0.7, depth - 1, col, max(1, wd - 1))
            else:
                d.ellipse([x2 - 2, y2 - 2, x2 + 2, y2 + 2], fill=rgba(C["pink"]))
        for bx, col in ((30, C["coral1"]), (60, C["coral0"]), (310, C["coral1"]), (336, C["coral0"]), (200, C["coral0"])):
            branch(bx, 410, 1.57 + (0.25 if bx < 180 else -0.25), 36, 4, col, 5)
        for tx in (14, 84, 296, 340, 160):
            hgt = int(rng.integers(30, 60))
            d.rounded_rectangle([tx, 410 - hgt, tx + 14, 412], 5, fill=rgba(C["teal"]), outline=rgba(C["green0"]))
            d.ellipse([tx + 2, 410 - hgt - 2, tx + 12, 410 - hgt + 4], fill=rgba(C["sea0"]))
        return img

    def build_front(self):
        img = new(); d = ImageDraw.Draw(img)
        d.polygon([(0, 440), (0, 392), (30, 380), (64, 388), (84, 410), (96, 440)], fill=rgba(C["rock1"]), outline=rgba(C["ink"]))
        d.polygon([(0, 392), (30, 380), (44, 384), (16, 396)], fill=rgba(C["rock3"]))
        d.polygon([(300, 440), (310, 404), (340, 394), (360, 398), (360, 440)], fill=rgba(C["rock1"]), outline=rgba(C["ink"]))
        d.polygon([(310, 404), (340, 394), (350, 398), (322, 408)], fill=rgba(C["rock3"]))
        cx, cy = 120, 424
        pts = []
        for k in range(10):
            r = 11 if k % 2 == 0 else 5
            a = -math.pi / 2 + k * math.pi / 5
            pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
        d.polygon(pts, fill=rgba(C["orange"]), outline=rgba(C["ink"]))
        return img

    def tile(self, img, layer, off):
        o = int(off) % W
        img.paste(layer, (-o, 0), layer)
        img.paste(layer, (W - o, 0), layer)

    def water(self, t):
        stops = [C["sea3"], C["sea2"], C["sea1"], C["sea0"]]
        rows = np.linspace(0, 1, H) ** 0.9
        idx = np.clip(np.floor(rows[:, None] * 3 + bayer(H, W)).astype(int), 0, 3)
        a = np.array(stops, np.uint8)[idx]
        arr = np.dstack([a, np.full((H, W), 255, np.uint8)])
        ys, xs = np.mgrid[0:420, 0:W]
        tq = (int(t * 7.5)) / 7.5
        for i, (x0, wd) in enumerate(((40, 34), (150, 26), (250, 40), (330, 20))):
            cx = x0 + int(round(6 * math.sin(tq * 0.9 * 1.0 + i * 1.7))) + ys * 0.35
            m = (np.abs(xs - cx) < wd * (0.4 + 0.6 * ys / 420.0)) & (bayer(420, W) < (0.30 * (1 - ys / 520.0)))
            arr[:420][m] = (*C["sea4"], 255)
        return Image.fromarray(arr)

    def kelp(self, img, t):
        d = ImageDraw.Draw(img)
        tq = int(t * 15) / 15.0
        for i, (x, hgt, col) in enumerate(((8, 150, C["green0"]), (46, 110, C["green1"]), (322, 130, C["green0"]), (350, 170, C["green1"]), (292, 90, C["green1"]))):
            pts = [(x + math.sin(tq * 2.4 + s * 0.045 + i) * (2 + s * 0.06), 412 - s) for s in range(0, hgt, 4)]
            for k in range(len(pts) - 1):
                d.line([pts[k], pts[k + 1]], fill=rgba(col), width=6 if k < len(pts) // 2 else 4)
            for k in range(2, len(pts), 5):
                px, py = pts[k]
                d.ellipse([px + 3, py - 2, px + 8, py + 3], fill=rgba(C["green2"]), outline=rgba(C["green0"]))

    def drift(self, img, t, behind=False):
        d = ImageDraw.Draw(img)
        if behind:
            for (x0, y, sp, dirn, ln) in self.fish:
                x = (x0 + dirn * sp * t * 30 * 0.5) % (W + 80) - 40
                x = x if dirn > 0 else (W - x)
                ty = y + int(math.sin(t * 3 + x0) * 3)
                d.polygon([(x - dirn * ln, ty), (x, ty - 4), (x + dirn * ln // 2, ty), (x, ty + 4)], fill=rgba(C["sea1"]))
                d.polygon([(x - dirn * ln, ty), (x - dirn * (ln + 5), ty - 4), (x - dirn * (ln + 5), ty + 4)], fill=rgba(C["sea1"]))
            return
        for (x, y0, sp, r, ph) in self.bubbles:
            y = 440 - ((t * 30 * sp * 1.1 + y0) % 560)
            if y < 135:
                continue
            xx = x + math.sin(t * 2.1 + ph) * 4
            d.ellipse([xx - r, y - r, xx + r, y + r], outline=rgba(C["sea4"]))

    # ------------------------------------------------ scanner background for the x-ray compositions
    def scanner(self, t, speed_x):
        img = new(fill=rgba(C["sea0"]))
        a = np.array(img)
        g = np.linspace(0, 1, H)[:, None]
        m = bayer(H, W) < (0.22 * (1 - g))
        a[m] = (*C["sea1"], 255)
        img = Image.fromarray(a)
        d = ImageDraw.Draw(img)
        off = int(speed_x) % 24
        for x in range(-off, W, 24):
            d.line([(x, 0), (x, H)], fill=rgba(C["sea1"]))
        for y in range(0, H, 24):
            d.line([(0, y), (W, y)], fill=rgba(C["sea1"]))
        by = int((t * 90) % (H + 80)) - 40
        for k in range(14):
            d.line([(0, by - k * 2), (W, by - k * 2)], fill=rgba(C["sea2"]) if k < 2 else rgba(C["sea1"]))
        for (x0, y0, x1, y1, sx, sy) in ((12, 150, 36, 174, 1, 1), (W - 12, 150, W - 36, 174, -1, 1), (12, 430, 36, 406, 1, -1), (W - 12, 430, W - 36, 406, -1, -1)):
            d.line([(x0, y0), (x0, y1)], fill=rgba(C["teal"]), width=2); d.line([(x0, y0), (x1, y0)], fill=rgba(C["teal"]), width=2)
        # a ring of faint tick marks around the subject
        for k in range(36):
            a_ = k * math.pi / 18
            r0, r1 = 150, 158 if k % 3 else 164
            d.line([(180 + math.cos(a_) * r0, 290 + math.sin(a_) * r0 * 1.05), (180 + math.cos(a_) * r1, 290 + math.sin(a_) * r1 * 1.05)], fill=rgba(C["sea2"]))
        return img

    # ------------------------------------------------ readout
    def readout(self, img, t, age_change):
        x, y, w, h = 30, 446, 260, 62
        K2.panel(img, x, y, w, h, C["pink"])
        d = ImageDraw.Draw(img)
        n = 2 if stopped(t) else 3
        spr = new(60, 24)
        text(spr, f"{n}/3", 0, 2, 3, C["red"] if n < 3 else C["white"], outline=C["ink"])
        sp = K2.pop(spr, age_change)
        paste(img, sp, x + 12, y + 10 - (sp.size[1] - 24) // 2)
        d.line([(x + 82, y + 7), (x + 82, y + 36)], fill=rgba(C["night2"]))
        for key, cx, sc in (("gl", x + 112, 2), ("bd", x + 170, 3), ("gr", x + 228, 2)):
            kind = "body" if key == "bd" else "gill"
            st = key == "bd" and stopped(t)
            ps = 1.0 if st else pulse_scale(self.pt[kind], t)
            s2 = max(1, int(round(sc * (1 + (ps - 1) * 0.8))))
            col, hi = (C["rock1"], C["rock2"]) if st else ((C["red"], C["white"]) if ps > 1.0 else (C["coral1"], C["pink"]))
            draw_heart(img, cx, y + 21, s2, col, hi, x_mark=st)
        # ECG strip: scrolls left, a spike for each beat; the body trace goes flat while that heart is stopped
        ey = y + 50
        d.rectangle([x + 8, y + 42, x + w - 9, y + 57], fill=rgba(C["ink"]))
        for px in range(x + 10, x + w - 10):
            tt = t - (x + w - 10 - px) / 60.0
            v = 0
            for tp in self.pt["body"]:
                a = tt - tp
                if 0 <= a < 0.12:
                    v = max(v, int(10 * math.sin(a / 0.12 * math.pi)))
            vg = 0
            for tp in self.pt["gill"]:
                a = tt - tp - 0.0
                if 0 <= a < 0.12:
                    vg = max(vg, int(5 * math.sin(a / 0.12 * math.pi)))
            d.point((px, ey - vg), rgba(C["pink"]))
            d.point((px, ey - v), rgba(C["red"] if not stopped(tt + 0.0) else C["rock2"]))
        if stopped(t):
            d.line([(x + 10, ey), (x + w - 10, ey)], fill=rgba(C["red"]))

    # ------------------------------------------------ frame
    def frame(self, i):
        t = i / FPS
        bi = K2.beat_at(self.beats, t)
        b = self.beats[bi]
        comp = b["comp"]
        gp, bp = pulse_scale(self.pt["gill"], t), pulse_scale(self.pt["body"], t)
        flows = (t * 0.8) % 1.0
        closed, gz = self.blink.closed(t), self.gaze.at(t)
        sc = self.scroll[i]
        if comp in ("xray", "xray_swim"):
            swim = comp == "xray_swim"
            img = self.scanner(t, sc * (1.0 if swim else 0.2))
            if swim:
                p, ph = jetp(t, 22.5)
                surge = 22 * math.sin(min(1, ph * 2.6) * math.pi / 2) - 12 * ph
                hx, hy = 180 + int(surge * 0.5), 285 - int(surge)
                spr, piv = octopus_sprite(1.15, "swim", t, b["expr"], closed, gz, True, sq=p, jet=p, hearts=(gp, 1.0), flows=flows, focus="", blue=True, stop=True)
                spr2, xy = K2.transform_hero(spr, (hx, hy), piv, 1.0, 1.0, 14 + 6 * math.sin(t * 1.5))
            else:
                bob = int(round(2 * math.sin(t * 1.7)))
                spr, piv = octopus_sprite(1.3, "calm", t, b["expr"], closed, gz, True, hearts=(gp, bp), flows=flows, focus=b["focus"], blue=b["blue"], stop=False)
                spr2, xy = K2.transform_hero(spr, (180, 270 + bob), piv, 1.0, 1.0, 0.0)
            paste(img, spr2, *xy)
            self.drift(img, t)
        else:
            img = self.water(t)
            self.tile(img, self.far_l, sc * 0.25)
            self.drift(img, t, behind=True)            # fish live behind the hero, never in front of its face
            self.kelp(img, t)
            self.tile(img, self.mid_l, sc * 0.5)
            img.paste(self.sand, (0, 400))
            d = ImageDraw.Draw(img)
            if comp == "crawl":
                drift = (t - 28.0) * 9
                hx, hy = 150 + drift, 336
                spr, piv = octopus_sprite(1.0, "crawl", t - 28.0, b["expr"], closed, gz, False)
                d.ellipse([hx - 90, 406, hx + 90, 418], fill=rgba(C["sand1"]))
                spr2, xy = K2.transform_hero(spr, (hx, hy), piv, 1.0, 1.0, 8)
            else:
                if t < 20.2 or t < 17.0:
                    mode, hx, hy, tilt, sq, jet = "calm", 180, 300, 0.0, 0.0, 0.0
                elif t < 21.0:
                    u = ease((t - 20.2) / 0.8)
                    mode, hx, hy, tilt, sq, jet = "anticipate", 180, 300 + int(10 * u), 0.0, -0.5 * u, 0.0
                else:
                    u = clamp01((t - 21.0) / 1.5)
                    p, ph = jetp(t, 21.0)
                    mode = "swim"
                    hx = 180 + int(95 * ease(u)); hy = 300 - int(105 * ease(u)) + int(10 * math.sin(ph * 3))
                    tilt, sq, jet = 36 * ease(min(1, u * 1.6)), p, p
                if mode == "calm":
                    hy += int(round(1.5 * math.sin(t * 1.9)))
                    d.ellipse([hx - 75, 404, hx + 75, 414], fill=rgba(C["sand1"]))
                spr, piv = octopus_sprite(1.0, mode, t, b["expr"], closed, gz, False, sq=sq, jet=jet)
                spr2, xy = K2.transform_hero(spr, (hx, hy), piv, 1.0, 1.0, tilt)
            paste(img, spr2, *xy)
            self.tile(img, self.front, sc * 1.0)
            self.drift(img, t)
        self.specks.draw(img, t)
        age = t - b["event"]
        K2.caption_band(img)
        K2.caption(img, b["caption"], age if bi > 0 else 99)
        chg = [c for c in (21.0, 28.0) if c <= t]
        self.readout(img, t, (t - chg[-1]) if chg else 99)
        if b["big"] and bi > 0:
            K2.soft_flash(img, age)
        return img

    # ------------------------------------------------ sound cues
    def cues(self):
        c = []
        for b in self.beats:
            if b["event"] > 0:
                c.append((b["event"], "tick", {}))
            c.append((b["event"], "blip", {}))
        c += [(3.5, "whoosh", {"d": 0.5}), (17.0, "whoosh", {"d": 0.5}), (28.0, "whoosh", {"d": 0.5}), (21.0, "stopdrop", {}), (21.0, "tick", {})]
        c += [(22.5, "hit", {}), (22.5, "crash", {})]
        for tj in np.arange(21.0, 22.5, JET):
            c.append((float(tj), "jet", {}))
        for tj in np.arange(22.5, 28.0, JET):
            c.append((float(tj), "jet", {}))
        for k in range(8):
            c.append((28.3 + k * 0.62, "pad", {"s": k}))
        c.append((28.0, "tick", {}))
        for t in np.arange(1.0, 33.0, 1.7):
            c.append((float(t), "bubble", {"s": int(t * 10) % 9}))
        c.append((31.0, "ask", {}))
        for tp in self.pt["gill"]:
            c.append((tp, "gillbeat", {}))
        for tp in self.pt["body"]:
            c.append((tp, "bodybeat", {}))
        return c
