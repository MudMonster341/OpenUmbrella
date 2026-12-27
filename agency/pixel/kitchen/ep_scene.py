"""ep_scene.py - composes one frame of a kitchen-set episode: the 3D base picture (kitchen.js) plus the 2D effects, the face, the chip and the caption.
Pure function of (episode, frame number, base picture, render info). Roles only; story words arrive through the episode's beats file.
Round 2 (2026-12-02): every effect is placed from the render's anchors and scaled by info["sc"], so the same code serves the wide camera A, the close cameras B and K and the window insert W."""
import math
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / "looks3"))
import kitchen_palette as KP
import ep_fx as FX
import ep_anim
import facekit

C = KP.P
W, H = 270, 480
FACE_BW = ep_anim.FACE_BW
_FACE = {}
_CAP = {}


def face_px(expr, gx, blink, bw):
    key = (expr, gx, blink, bw)
    if key not in _FACE:
        sp = facekit.make(bw, expr, gx, 1.0 if blink else 0.0); sep = facekit.dims(bw)["sep"]
        out = []
        for (dx, dy, c, l) in sp["px"]:                           # the key is on the LEFT: highlights mirror about the eye centre
            if l == "hlL": dx = -2 * sep - dx
            elif l == "hlR": dx = 2 * sep - dx
            if expr == "panic" and l == "mouth": continue
            out.append((dx, dy, "face_" + c, l))
        if expr == "panic":                                       # a wavy, clenched mouth: a zigzag 2-3 px thick, flat teeth line under it
            w = facekit._odd(0.28 * bw); my = facekit.dims(bw)["my"] + 4; th = max(2, int(round(0.03 * bw)))
            for x in range(-(w // 2), w // 2 + 1):
                y = int(round(2.2 * math.sin(x / float(w) * 2 * math.pi * 2.4)))
                for j in range(th): out.append((x, my + y + j, "face_ink", "mouth"))
        _FACE[key] = out
    return _FACE[key]


def draw_face(img, info, fs, cam, f):
    """draws the face; returns its measurements (eye width and height in art px, the body width the kit is scaled to)"""
    bw = FACE_BW[cam]; cx, cy = info["face"]
    px = face_px(fs["expr"], fs["gx"], fs["blink"], bw)
    gy = fs["gy"]
    eyes = []; touch = 0; bx = [999, -999, 999, -999]
    for (dx, dy, c, l) in px:
        y = cy + dy + (gy if l in ("pupL", "pupR", "hlL", "hlR") else 0); x = cx + dx
        if l in ("eyeL",): eyes.append((dx, dy))
        if l in ("eyeL", "eyeR", "mouth") and 0 <= x < W and 0 <= y < H:
            bx = [min(bx[0], x), max(bx[1], x), min(bx[2], y), max(bx[3], y)]
            if img.getpixel((x, y)) in ((168, 71, 42), (226, 112, 44)): touch += 1
        if 0 <= x < W and 0 <= y < H:
            img.putpixel((x, y), C[c])
    if fs["expr"] == "panic":                                     # one sweat drop at the right temple
        d = ImageDraw.Draw(img); sep = facekit.dims(bw)["sep"]; ew = facekit.dims(bw)["ew"]
        FX.sweat(d, cx + sep + ew // 2 + 3 + (f // 12) % 2, cy - int(0.17 * bw) + (f // 12) % 2, 1.0 if info["sc"] < 1.4 else 1.6)
    ex = [a for a, b in eyes]; ey = [b for a, b in eyes]
    return dict(eye_w=max(ex) - min(ex) + 1, eye_h=max(ey) - min(ey) + 1, body_w=bw, expr=fs["expr"], blink=fs["blink"], touch=touch, box=bx) if eyes else None


def ramp01(t, t0, dur):
    return max(0.0, min(1.0, (t - t0) / dur))


def smooth(u):
    u = max(0.0, min(1.0, u)); return u * u * (3 - 2 * u)


def draw_all(ep, f, base, info):
    t = f / 60.0; c = ep.c
    cam = info["cam"]; sc = info["sc"]
    im = Image.fromarray(base); d = ImageDraw.Draw(im)
    an = info["anchors"]; tip = info["tip"]
    TL, BR = an["padTL"], an["padBR"]; seam = an["seam"]; lidtop = an["lidtop"]; mugtop = an["mugTop"]
    endcard = ep.endcard(t)
    meas = {}
    hot = t >= c["heat_on"]
    panic = c["panic"] <= t < c["tear1"]
    mode = "pink" if panic else "white"
    lead_on = cam != "W"

    if lead_on:
        # ---- the water gauge (bubbles rise once the base is hot)
        FX.gauge(d, info["body"], sc, hot and t < c["tear1"], t)

    # ---- the mug: a glass with a rising tea line, a splash crown at each landing, a wisp of steam after the third
    if cam != "W":
        fr = sum(0.30 * ramp01(t, ts + 0.36, 0.30) for ts in c["spit"])
        lv_tag = min(3, sum(1 for ts in c["spit"] if t >= ts + 0.36))
        rw = an["mugRimR"][0] - an["mugRimL"][0]
        FX.cup(d, mugtop, an["mugBot"], rw, fr, sc, lv_tag)
        for ts in c["spit"]:
            k = int((t - ts - 0.36) / 0.045)
            if 0 <= k < 6: FX.splash_crown(d, mugtop[0], mugtop[1], k, sc)
        if t >= c["spit"][2] + 0.36 + 0.3 and t < 29.99:
            FX.wisp(d, mugtop[0], mugtop[1] - 2 * sc, 24 * sc, t, "white", sc, n=5, period=1.6, amp=2.5, seed=7)

    # ---- the puddle between the spout and the mug (grows with every spit), drips over the counter edge
    if cam != "W":
        pw = 0.0
        for i, ts in enumerate(c["spit"]):
            pw += (7.0 if i == 0 else 7.0) * ramp01(t, ts + 0.40, 0.5)
        if t >= c["spit"][0] + 0.40:
            pw += 3.0 * ramp01(t, c["spit"][2] + 0.4, 2.0)
            px_, py_ = an["pud"]
            FX.puddle(d, px_, py_, pw * sc, sc)
            if pw >= 10: FX.edge_drips(d, an["edge"][0], an["edge"][1], t, sc)

    # ---- steam from the spout: merging wisps; hotter and denser after the base goes red; a pink tint at panic
    if lead_on:
        per = 1.15 if hot else 1.9
        FX.wisp(d, tip[0] + 3 * sc, tip[1] - 3 * sc, 34 * sc, t, mode, sc, n=6 if hot else 4, period=per, amp=3.0, seed=3)

    # ---- the lid pops (hook)
    pf = f - int(round(c["lid_pop"] * 60))
    if 0 <= pf < 40 and lead_on:
        for k, (dx, dy0, r0) in enumerate([(-5, 0, 2.2), (4, 2, 2.6), (0, -2, 1.8), (-9, 4, 1.6)]):
            st = pf / 40.0
            FX.puff(d, lidtop[0] + (dx + (dx * 2.0) * st) * sc, lidtop[1] - (4 + dy0 + 18 * st) * sc, (r0 + 2.4 * st) * sc, "white")

    # ---- whistle: bell icon, shriek arcs at the cap, shake lines at the lid, the window glass buzzing (A only)
    if c["whistle"][0] <= t < c["whistle"][1] and lead_on:
        n = f // 2; cap = an["cap"]
        FX.shriek(d, cap[0] - 3 * sc, cap[1] - 3 * sc, -1, n, sc); FX.shriek(d, cap[0] + 3 * sc, cap[1] - 3 * sc, 1, n, sc)
        FX.shake_lines(d, lidtop[0], lidtop[1] + 2 * sc, n, sc)
        bx = int(cap[0] - 5 * sc + (1 if n % 2 else -1)); by = int(cap[1] - 26 * sc)
        FX.bitmap(d, FX.BELL, bx, by, FX.BELL_K, 1 if cam == "A" else 2)
        if cam == "A":
            for (yy0, yy1) in ((178, 188), (214, 224)):
                o = 1 if n % 2 else 0
                d.line([(84 + o, yy0), (84 + o, yy1)], fill=C["steam1"])
    kk = f - int(round(c["lid_press"] * 60))
    if 3 <= kk < 11 and lead_on:
        FX.snap_burst(d, an["cap"][0], an["cap"][1] - 2 * sc, kk - 3, sc)

    # ---- the goal bubble (a mug and a heart; the tail goes to the lead's lid)
    if c["goal_bubble"][0] <= t < c["goal_bubble"][1] and cam == "A":
        FX.goal_bubble(d, int(lidtop[0] + 12), int(lidtop[1] - 56), (int(lidtop[0] + 9), int(lidtop[1] - 5)))

    # ---- the seam jet: steam climbs from the lid seam to the pad's lower third; droplets ride it; it spreads under the page
    if c["jet"][0] <= t < c["jet"][1] and lead_on:
        reach = ramp01(t, c["jet"][0], 1.0)
        sx, sy = seam[0] - 2 * sc, seam[1] - 4 * sc; ex, ey = (TL[0] + BR[0]) / 2.0 + 1, BR[1] + 3 * sc
        FX.wisp(d, sx, sy, 0, t, mode, sc * 0.9, n=14, period=0.75, amp=2.2, seed=11, target=(ex, ey), reach=reach)
        for k in range(6):
            ph = ((t / 0.5) + k / 6.0) % 1.0
            if ph > reach: continue
            x = sx + (ex - sx) * ph + (k - 2.5) * 3.2 * sc * ph; y = sy + (ey - sy) * ph - 3 * sc * math.sin(ph * 3)
            FX.droplet(d, x, y, 2 if sc >= 1.4 else 1, "steam3")
        if reach >= 1.0:
            for k in range(3):
                FX.puff(d, ex + (k - 1) * 9 * sc + math.sin(t * 9 + k) * 1.5, ey + 1 + ((f // 2 + k) % 3), (3.2 + (k % 2)) * sc, mode)

    # ---- the spit: three pulses from the spout into the mug, a chain of white-cyan drops (every frame), the splash is above in the mug
    for ts in c["spit"]:
        u = (t - ts) / 0.36
        if -0.05 <= u < 1.0 and lead_on:
            if u < 0.35: FX.puff(d, tip[0] + 3 * sc, tip[1] - 2 * sc, (2.0 + 2.0 * (0.35 - max(0, u))) * sc, mode)
            for k in range(10):
                uu = u - k * 0.032
                if uu < 0 or uu > 1: continue
                x = tip[0] + (mugtop[0] - tip[0]) * uu; y = tip[1] + (mugtop[1] - tip[1]) * uu - 12 * sc * 4 * uu * (1 - uu)
                FX.drop(d, x, y, (5 if k < 3 else (4 if k < 6 else 3)) if sc >= 1.4 else (3 if k < 3 else 2))

    # ---- the soaked page drips onto the lid
    if 13.9 <= t < c["tear1"] and lead_on:
        for k, off in enumerate((-9, 3, 11)):
            tt = (t - 13.9 - k * 0.17) % 0.62
            if tt > 0.45: continue
            y0 = BR[1] + 4 * sc + 1; y1 = lidtop[1] + 3 * sc
            y = y0 + (y1 - y0) * min(1.0, (tt / 0.4) ** 1.7)
            if tt <= 0.40: FX.drop(d, (TL[0] + BR[0]) / 2.0 + off * sc, y, 3 if sc >= 1.4 else 2)
            else: d.point((int((TL[0] + BR[0]) / 2.0 + off * sc), int(y1)), fill=C["steam3"])
    # ---- the perforation parts
    if c["perf"] <= t < c["tear1"] and lead_on:
        FX.zig(d, TL[0] + 1, BR[0] - 1, TL[1] + 3 * sc, t >= c["perf"] + 0.25, sc)

    # ---- the torn pages
    w0 = (BR[0] - TL[0]); h0 = (BR[1] - TL[1])
    cx0 = (TL[0] + BR[0]) / 2.0; cy0 = (TL[1] + BR[1]) / 2.0 + 3 * sc
    s1 = an["spot1"]; s2 = an["spot2"]
    lid = (lidtop[0], lidtop[1] + 4 * sc)
    if lead_on or cam == "W":
        if c["tear1"] <= t < c["land1"]:                                              # tear 1: the limp, soaked page falls onto the lid (every frame)
            u = (t - c["tear1"]) / (c["land1"] - c["tear1"])
            x = cx0 + (lid[0] - cx0) * smooth(u * 1.05) + 8 * sc * math.sin(u * 3 * math.pi) * (1 - u); y = cy0 + (lid[1] - cy0) * u ** 1.6
            sw, sh_ = w0 * (1 - 0.30 * u), h0 * (1 - 0.40 * u)
            FX.sheet(d, x, y, sw, sh_, 26 * math.sin(u * 2 * math.pi) * (1 - u) + 6 * u, 1.0, strips=4, bend=0.9 * math.sin(u * 5.0 + 0.6) + 0.5 * u, date=str(ep.B.get("date_tear1", "17")), soaked=True)
            for k in range(3):                                                                 # 3 drips fall from the wet page's lower edge
                ph = ((t - c["tear1"]) * 2.6 + k / 3.0) % 1.0
                FX.drop(d, x + (k - 1) * sw * 0.26, y + sh_ * 0.5 + 1 + ph * ph * 16 * sc, 3 if sc >= 1.4 else 2)
        elif c["land1"] <= t < c["slide"][0]:
            FX.drape(d, an["lidL"], an["lidR"], lidtop, sc, t)
        elif c["slide"][0] <= t < c["slide"][1]:                                      # slides off the lid, bends over the shoulder, drops to the counter
            u = (t - c["slide"][0]) / (c["slide"][1] - c["slide"][0])
            if u < 0.35:
                FX.drape(d, an["lidL"], an["lidR"], (lidtop[0] + 6 * sc * smooth(u / 0.35), lidtop[1] + 5 * sc * smooth(u / 0.35)), sc, t)
            else:
                v = (u - 0.35) / 0.65
                x = an["lidR"][0] + (s1[0] - an["lidR"][0]) * smooth(v); y = an["lidR"][1] + (s1[1] - an["lidR"][1]) * v ** 1.5
                FX.sheet(d, x, y, w0 * (0.62 - 0.02 * v), h0 * (0.50 - 0.30 * v), 40 * (1 - v) + 3, 1.0, strips=4, bend=1.0 * (1 - v) + 0.4, flat=True)
        elif t >= c["slide"][1]:
            FX.sheet(d, s1[0], s1[1], w0 * 0.60, max(5.0, h0 * 0.18), 3, 1.0, strips=3, bend=0.45, flat=True)
            d.line([(int(s1[0] - w0 * 0.30), int(s1[1] + h0 * 0.10 + 1)), (int(s1[0] + w0 * 0.30), int(s1[1] + h0 * 0.10 + 1))], fill=C["steam1"])
        # ---- the ritual tear: the dry page leaves at the apex and flutters down to the counter; it stays there
        r0 = c["rip"][0]
        if r0 <= t < r0 + 1.0:
            u = (t - r0) / 1.0
            x = cx0 + (s2[0] - cx0) * smooth(u) + 14 * sc * math.sin(u * 2.4 * math.pi) * (1 - u * 0.7); y = cy0 + (s2[1] - cy0) * u ** 1.25
            FX.sheet(d, x, y, w0 * (1 - 0.35 * u), h0 * (1 - 0.55 * u), 38 * math.sin(u * 2.2 * math.pi + 0.5) * (1 - u) + 4 * u, 0.0, strips=3, bend=0.7 * math.sin(u * 7.0), date=str(ep.B.get("date_ritual", "18")))
        elif t >= r0 + 1.0:
            FX.sheet(d, s2[0], s2[1], w0 * 0.66, max(5.0, h0 * 0.22), -4, 0.0, strips=3, bend=0.3, flat=True)

    # ---- the tab flashes as the pad thins; the side window's stack edge flashes with it
    for tt in (c["tear1"], c["rip"][0]):
        if 0 <= t - tt < 0.09 and lead_on:
            tx, ty = an["tab"]; k = int(round(1.4 * sc))
            d.rectangle([int(tx - 3 * sc), int(ty - k), int(tx + 3 * sc), int(ty + k)], fill=C["redtab_h"])
            wx0 = int(BR[0] + 3 * sc); d.rectangle([wx0, int(TL[1] + 3 * sc), int(wx0 + 6 * sc), int(TL[1] + 3 * sc + 36 * sc)], outline=C["steam3"])

    # ---- the first gold light: a flickering sliver on the window's horizon (W close-up 5-6 px thick; the same light in any wide shot)
    if cam in ("W", "A") and c["glint"] <= t < 27.6:
        a0, a1 = an["winTL"], an["winBR"]; k = (a1[0] - a0[0]) / 72.0
        fl = (f // 3) % 3; ln = [30, 24, 34][fl]; hx = a0[0] + 8 * k; hy = a0[1] + (257 - 141) * k
        th = max(1.0, 2.2 * k)
        for (grow, col) in ((1.0, "strip0"), (0.78, "strip1"), (0.52, "strip2"), (0.26, "strip3" if fl != 1 else "strip2")):
            half = th * grow
            d.polygon([(hx, hy), (hx + ln * k * 0.5, hy - half), (hx + ln * k, hy), (hx + ln * k * 0.5, hy + half * 0.5)], fill=C[col])

    # ---- puffed cheeks while the lid is held down (a lighter tone with a dark ring)
    fs = ep.face(f)
    if fs["cheeks"] and lead_on:
        bw = FACE_BW[cam]; fx, fy = info["face"]
        for sgn in (-1, 1):
            cxp = fx + sgn * 0.36 * bw; cyp = fy + 0.17 * bw
            FX.disc(d, cxp, cyp, 4.4 * sc, C["lead_d"]); FX.disc(d, cxp, cyp, 3.4 * sc, C["lead_h"]); FX.disc(d, cxp + 0.4 * sc, cyp + 0.5 * sc, 2.3 * sc, C["lead_l"])
            d.point((int(cxp - 1.6 * sc), int(cyp - 1.6 * sc)), fill=C["steam3"])

    # ---- the end card: the two answer icons (above the clock and clear of the base), the comments icon (clear of the base plate, the chip and the clock)
    if endcard:
        FX.mug_icon(d, 24, 160); FX.mop_icon(d, 214, 160)
        if t >= c["comments_icon"]: FX.comments_icon(d, 214, 206)

    # ---- the face
    if lead_on:
        meas = draw_face(im, info, fs, cam, f) or {}
        if cam != "W" and meas:                                                                # the mug's right-most pixel (handle ring and tea tag): must clear the like column
            wt_ = (an["mugRimR"][0] - an["mugRimL"][0]) / 2.0; h_ = an["mugBot"][1] - mugtop[1]
            meas["mug_x1"] = max(mugtop[0] + wt_ + 1 + h_ * 0.27 * 0.95, mugtop[0] + wt_ * 0.9 + 2 * sc + 3 * sc + 1)

    # ---- the chip and the caption
    chip_layer = FX.chip(d, ep.chip(t))
    im = im.convert("RGBA")
    im.alpha_composite(chip_layer)
    ci, lines = ep.caption(t)
    if lines:
        key = tuple(lines)
        if key not in _CAP: _CAP[key] = FX.caption_layer(lines)
        im.alpha_composite(_CAP[key])
    return im.convert("RGB"), meas
