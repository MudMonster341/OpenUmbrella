"""profile_pic.py - the Instagram profile picture for the kitchen-at-night series: the kettle of M3 fix4 (agency/looks/profile_pic.js renders it alone with the same ball-shaded
toon shader, outline, round spout and face kit (facekit.py, sized from the rendered body width in a second pass) on a 270x270 art grid), a night-kitchen background composed here, nearest-neighbour up to 1080x1080, plus the
circle-masked previews at 110 and 320 px. Output: agency/workspace/profile/.   python profile_pic.py"""
import sys, json, subprocess, math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks2"))
import palette3 as PA, face3, facekit, bake3 as BK, fx3
from pixel_engine import bayer
from palette3 import P

ROOT = HERE.parents[2]
OUT = ROOT / "agency" / "workspace" / "profile"
WORK = OUT / "_work"
OUT.mkdir(parents=True, exist_ok=True); WORK.mkdir(exist_ok=True)
N = 270
ONLY = [a for a in sys.argv[1:]] or ["P3"]
col = lambda n: np.array(P[n], np.uint8)


def glow_bg(cx, cy, r, ramp, base_top="night1", base_bot="night0", y_counter=None):
    Y, X = np.mgrid[0:N, 0:N]
    B = np.full((N, N), 0.5)            # fix6: flat bands, no ordered dither (the user's note on the sky applies here too)
    # night gradient: indigo at the top, darker at the bottom, flat bands between the tones
    stops = ["night2", "night1", "night1", "night0"]
    lut = np.array([P[s] for s in stops], np.uint8)
    v = Y / float(N - 1)
    img = lut[np.clip(np.floor(v * (len(stops) - 1) + B - 0.4).astype(int), 0, len(stops) - 1)]
    d = np.hypot(X - cx, (Y - cy) * 1.0) / r
    g = np.clip(1 - d, 0, 1) ** 1.2
    rl = np.array([P[s] for s in ramp], np.uint8)
    idx = np.floor(g * len(rl) + B - 0.5).astype(int)
    m = idx >= 0
    img[m] = rl[np.clip(idx[m], 0, len(rl) - 1)]
    if y_counter:
        img[Y >= y_counter] = col("night0")
        img[Y == y_counter] = col("coral0")
        img[Y == y_counter + 1] = col("oct0")
    return img


def cabinets(img):
    for (x0, y0, x1, y1) in ((8, 8, 128, 150), (142, 8, 262, 150)):                        # faint cabinet doors: the kitchen, barely there
        c = col("night2")
        img[y0, x0:x1] = c; img[y1, x0:x1] = c; img[y0:y1, x0] = c; img[y0:y1, x1] = c
        img[y0 + 3, x0 + 3:x1 - 3] = col("night1")


def contact_shadow(img, bgm, y_max=237):
    """a soft contact shadow under the kettle's base, above the floor band: a solid core plus a Bayer-dithered halo, only on background pixels (the kettle is pasted over it)"""
    ys, xs = np.nonzero(~bgm)
    yb = int(ys.max())
    row = xs[ys >= yb - 3]
    cx_, rx = float(row.mean()), max(20.0, (xs.max() - xs.min()) * 0.30)
    Y, X = np.mgrid[0:N, 0:N]
    d = np.hypot((X - cx_) / rx, (Y - (yb - 1)) / 7.0)
    m_out = (Y <= y_max) & (d < 1.0); m_in = (Y <= y_max) & (d < 0.58)         # fix6: a soft contact shadow in two flat tones (no black slab, no dither): night1 halo, night0 core
    img[m_out & ~m_in] = col("night1"); img[m_in] = col("night0")


def window(img):
    x0, y0, x1, y1 = 156, 26, 254, 132
    img[y0:y1, x0:x1] = col("ice2")
    for yy in range(y0, y1):
        t = (yy - y0) / float(y1 - y0)
        img[yy, x0:x1] = col("ice") if t < 0.35 else (col("ice2") if t < 0.75 else col("rock2"))
    img[y0 - 3:y0, x0 - 3:x1 + 3] = col("night2"); img[y1:y1 + 3, x0 - 3:x1 + 3] = col("night2")
    img[y0:y1, x0 - 3:x0] = col("night2"); img[y0:y1, x1:x1 + 3] = col("night2")
    img[y0:y1, (x0 + x1) // 2 - 1:(x0 + x1) // 2 + 2] = col("night2"); img[(y0 + y1) // 2 - 1:(y0 + y1) // 2 + 2, x0:x1] = col("night2")
    Y, X = np.mgrid[0:N, 0:N]
    d = np.hypot(X - 230, Y - 50)
    img[d < 8] = col("snow"); img[d < 5] = col("white")                                      # the moon
    B = bayer(N, N)
    spill = (np.hypot(X - 205, Y - 80) < 110) & (B < 0.28 * np.clip(1 - np.hypot(X - 205, Y - 80) / 110, 0, 1)) & (Y > y1 + 3)       # cool moonlight spill below the window
    img[spill] = col("ice2")


def steam(img, tip):
    x, y = tip
    for i, (dx, dy, r) in enumerate(((-4, -9, 4.2), (-11, -22, 5.6), (-20, -37, 7.0), (-31, -54, 8.4))):
        for (cx, cy, rr, c) in ((x + dx, y + dy, r, "ice"), (x + dx + 0.28 * r, y + dy - 0.28 * r, r * 0.72, "snow")):
            res = fx3.disc((N, N), cx, cy, rr)
            if res:
                (ya, yb, xa, xb), m = res
                img[ya:yb, xa:xb][m] = col(c)


def circle(im, size):
    s = im.convert("RGB").resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size * 4, size * 4), 0); ImageDraw.Draw(mask).ellipse([0, 0, size * 4 - 1, size * 4 - 1], fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0)); out.paste(s, (0, 0), mask.resize((size, size), Image.LANCZOS))
    return out


def render(shots, faces):
    PA.export()
    cfg = dict(timeline=[], palette=dict(names=PA.NAMES, rgb=[list(c) for c in PA.LIST]), shadow={n: n + "_s" for n in PA.NAMES if n + "_s" in PA.P}, deep={n: n + "_ss" for n in PA.NAMES if n + "_ss" in PA.P},
               palTex=BK.b64(BK.palette_tex()), sandTex=BK.b64(np.zeros((BK.TEX_H, BK.TEX_W, 4), np.uint8)), sky=dict(w=1, h=1, M=0, b64=BK.b64(np.zeros((1, 1, 3), np.uint8))), orbit=[0, 0],
               layout=BK.LAYOUT, faces={k: dict(px=[[x, y, PA.INDEX[c]] for (x, y, c, l) in v["px"]], eyes=[[x, y] for (x, y, c, l) in v["px"] if l in ("eyeL", "eyeR")],
                                 box=[min(x for (x, y, c, l) in v["px"] if l in BK.FBOX), max(x for (x, y, c, l) in v["px"] if l in BK.FBOX), min(y for (x, y, c, l) in v["px"] if l in BK.FBOX), max(y for (x, y, c, l) in v["px"] if l in BK.FBOX)]) for k, v in faces.items()}, shots=shots)
    (WORK / "cfg.json").write_text(json.dumps(cfg))
    r = subprocess.run(["node", str(ROOT / "agency" / "looks" / "render_profile.mjs"), "--cfg", str(WORK / "cfg.json"), "--out", str(WORK)], capture_output=True, text=True)
    print(r.stdout[-300:], r.stderr[-600:])
    return {s_["name"]: s_["info"] for s_ in json.loads((WORK / "shots.json").read_text())}


def main():
    EXPR = {"P1": ("happy", 0), "P2": ("determined", 0), "P3": ("happy", 0)}
    shots = [
        dict(name="P1", faceKey="P1", pos=[0.0, 1.7, 4.9], target=[-0.25, 1.25, 0.0], fov=46, yaw=-30, tilt=0, sx=1.0, sy=1.0),
        dict(name="P2", faceKey="P2", pos=[0.0, 1.6, 4.9], target=[-0.30, 1.20, 0.0], fov=46, yaw=-26, tilt=4, sx=1.0, sy=1.0),
        dict(name="P3", faceKey="P3", pos=[0.0, 1.45, 4.2], target=[-0.30, 1.25, 0.0], fov=46, yaw=-34, tilt=2, sx=1.0, sy=1.0),      # fix5: a three-quarter close-up (the old yaw -72 put the handle edge-on and hid the spout)
    ]
    shots = [sh for sh in shots if sh["name"] in ONLY]; EXPR = {k: v for k, v in EXPR.items() if k in ONLY}                  # fix6: only P3 is remade
    faces = {n: facekit.make(119, e, gx) for n, (e, gx) in EXPR.items()}
    FIT = {"P1": 0.80, "P2": 0.80, "P3": 0.86}                                                            # kettle (with spout and bail) fills this share of the circle's radius
    for it in range(4):                                                                                  # auto-framing: centre the kettle's bounding circle and scale the camera distance to the target size
        info = render(shots, faces)
        for sh in shots:
            n = sh["name"]; bgm = np.frombuffer((WORK / f"{n}.bg").read_bytes(), np.uint8).reshape(N, N) > 0
            ys, xs = np.nonzero(~bgm)
            cx_, cy_ = (xs.min() + xs.max()) / 2.0, (ys.min() + ys.max()) / 2.0
            rad = float(np.hypot(xs - cx_, ys - cy_).max())
            ppu = info[n]["ppu"]; k = np.clip(rad / (FIT[n] * N / 2.0), 0.7, 1.4)
            shift = [(cx_ - (N - 1) / 2.0) / ppu, -(cy_ - (N - 1) / 2.0) / ppu]
            tgt = [sh["target"][0] + shift[0], sh["target"][1] + shift[1], sh["target"][2]]; pos = [sh["pos"][0] + shift[0], sh["pos"][1] + shift[1], sh["pos"][2]]
            sh["pos"] = [tgt[i] + (pos[i] - tgt[i]) * k for i in range(3)]; sh["target"] = tgt
    bw = {n: int(round(2.0 * info[n]["ppu"])) for n in info}
    faces = {n: facekit.make(bw[n], e, gx) for n, (e, gx) in EXPR.items()}
    info = render(shots, faces)                                                                          # pass 2: the face kit sized to each body
    checks = {}
    glow_warm = ["night1", "oct0", "oct1", "coral0", "copper2"]
    for name in ONLY:
        fg = np.frombuffer((WORK / f"{name}.rgb").read_bytes(), np.uint8).reshape(N, N, 3).copy()
        bgm = np.frombuffer((WORK / f"{name}.bg").read_bytes(), np.uint8).reshape(N, N) > 0
        fi = info[name]
        if name == "P1":
            bg = glow_bg(fi["face"][0], fi["face"][1] + 10, 175, glow_warm, y_counter=238); contact_shadow(bg, bgm)       # fix5: no cabinet lines; a soft contact shadow under the kettle
        elif name == "P2":
            bg = glow_bg(fi["face"][0] - 30, fi["face"][1] + 30, 150, glow_warm, y_counter=238); window(bg)
        else:
            bg = glow_bg(fi["face"][0], fi["face"][1], 190, glow_warm); contact_shadow(bg, bgm, y_max=262)        # fix6: P3 gets the soft contact shadow too
        Yg, Xg = np.mgrid[0:N, 0:N]
        outside = (np.hypot(Xg - (N - 1) / 2.0, Yg - (N - 1) / 2.0) > N / 2.0 - 3) & ~bgm                     # kettle pixels outside the inscribed circle (3 art px margin)
        checks[name] = dict(body_w=bw[name], clipped_kettle_px=int(outside.sum()), eye_w_at_110px=round(facekit.dims(bw[name])["ew"] * 110 / 270.0, 1))
        img = fg.copy(); img[bgm] = bg[bgm]
        if name == "P2":
            tmp = img.copy(); steam(tmp, fi["tip"]); img[bgm] = tmp[bgm]                    # steam only over the background, never over the kettle
        Image.fromarray(img).save(WORK / f"{name}_native.png")
        big = Image.fromarray(np.repeat(np.repeat(img, 4, 0), 4, 1))
        big.save(OUT / f"{name}.png")
        circle(big, 320).save(OUT / f"{name}_circle_320.png"); circle(big, 110).save(OUT / f"{name}_circle_110.png")
    # sheet
    sheet = Image.new("RGB", (3 * 360 + 20, 320 + 110 + 80), (38, 38, 38))
    d = ImageDraw.Draw(sheet)
    for i, name in enumerate(ONLY):
        x = 10 + i * 360
        c320 = Image.open(OUT / f"{name}_circle_320.png"); c110 = Image.open(OUT / f"{name}_circle_110.png")
        sheet.paste(c320, (x + 10, 30), c320); sheet.paste(c110, (x + 10 + 120, 30 + 320 + 20), c110)
        d.text((x + 10, 8), f"{name}  1080x1080, shown circle-cropped at 320 and 110 px", fill=(255, 255, 255))
    sheet.save(OUT / "profile_options.png")
    (OUT / "profile_checks.json").write_text(json.dumps(checks, indent=1))
    print("ok", {k: v["face"] for k, v in info.items()}, checks)


if __name__ == "__main__":
    main()
