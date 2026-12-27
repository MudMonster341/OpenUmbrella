"""profile_pic.py - the Instagram profile picture for the kitchen-at-night series: the kettle of M3 fix2 (agency/looks/profile_pic.js renders it alone with the same toon
shader, outline and mirror-identical face sprite on a 270x270 art grid), a night-kitchen background composed here, nearest-neighbour up to 1080x1080, plus the
circle-masked previews at 110 and 320 px. Output: agency/workspace/profile/.   python profile_pic.py"""
import sys, json, subprocess, math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks2"))
import palette3 as PA, face3, bake3 as BK, fx3
from pixel_engine import bayer
from palette3 import P

ROOT = HERE.parents[2]
OUT = ROOT / "agency" / "workspace" / "profile"
WORK = OUT / "_work"
OUT.mkdir(parents=True, exist_ok=True); WORK.mkdir(exist_ok=True)
N = 270
col = lambda n: np.array(P[n], np.uint8)


def glow_bg(cx, cy, r, ramp, base_top="night1", base_bot="night0", y_counter=None):
    Y, X = np.mgrid[0:N, 0:N]
    B = bayer(N, N)
    # night gradient: indigo at the top, darker at the bottom, ordered dither between the tones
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


def main():
    k16, k20 = face3.register_k(2.0), face3.register_k(2.3)
    faces = {"p1": face3.sprite_k(k16, "happy", 0, 0), "p2": face3.sprite_k(k16, "smirk", 1, 0), "p3": face3.sprite_k(k20, "happy", 0, 0)}
    shots = [
        dict(name="P1", faceKey="p1", pos=[0.0, 1.6, 3.95], target=[-0.1, 1.1, 0.0], fov=46, yaw=-32, tilt=0, sx=1.0, sy=1.0),
        dict(name="P2", faceKey="p2", pos=[0.0, 1.55, 3.95], target=[-0.1, 1.1, 0.0], fov=46, yaw=-26, tilt=4, sx=1.0, sy=1.0),
        dict(name="P3", faceKey="p3", pos=[-0.6, 1.3, 3.6], target=[-0.62, 1.05, 0.0], fov=46, yaw=-6, tilt=0, sx=1.0, sy=1.0),
    ]
    PA.export()
    shadow_idx = [PA.INDEX.get(PA.NAMES[i] + "_s", i) for i in range(len(PA.NAMES))]
    cfg = dict(timeline=[], palette=dict(names=PA.NAMES, rgb=[list(c) for c in PA.LIST]), shadow={n: n + "_s" for n in PA.NAMES if n + "_s" in PA.P}, deep={n: n + "_ss" for n in PA.NAMES if n + "_ss" in PA.P},
               palTex=BK.b64(BK.palette_tex()), sandTex=BK.b64(np.zeros((BK.TEX_H, BK.TEX_W, 4), np.uint8)), sky=dict(w=1, h=1, M=0, b64=BK.b64(np.zeros((1, 1, 3), np.uint8))), orbit=[0, 0],
               layout=BK.LAYOUT, faces={k: dict(px=[[x, y, PA.INDEX[c]] for (x, y, c, l) in v["px"]], eyes=[[x, y] for (x, y, c, l) in v["px"] if l in ("eyeL", "eyeR")]) for k, v in faces.items()}, shots=shots)
    (WORK / "cfg.json").write_text(json.dumps(cfg))
    r = subprocess.run(["node", str(ROOT / "agency" / "looks" / "render_profile.mjs"), "--cfg", str(WORK / "cfg.json"), "--out", str(WORK)], capture_output=True, text=True)
    print(r.stdout[-400:], r.stderr[-600:])
    info = {s["name"]: s["info"] for s in json.loads((WORK / "shots.json").read_text())}
    glow_warm = ["night1", "oct0", "oct1", "coral0", "copper2"]
    for name in ("P1", "P2", "P3"):
        fg = np.frombuffer((WORK / f"{name}.rgb").read_bytes(), np.uint8).reshape(N, N, 3).copy()
        bgm = np.frombuffer((WORK / f"{name}.bg").read_bytes(), np.uint8).reshape(N, N) > 0
        fi = info[name]
        if name == "P1":
            bg = glow_bg(fi["face"][0], fi["face"][1] + 10, 175, glow_warm, y_counter=238); cabinets(bg)
        elif name == "P2":
            bg = glow_bg(fi["face"][0] - 30, fi["face"][1] + 30, 150, glow_warm, y_counter=238); window(bg)
        else:
            bg = glow_bg(fi["face"][0], fi["face"][1], 190, glow_warm)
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
    for i, name in enumerate(("P1", "P2", "P3")):
        x = 10 + i * 360
        c320 = Image.open(OUT / f"{name}_circle_320.png"); c110 = Image.open(OUT / f"{name}_circle_110.png")
        sheet.paste(c320, (x + 10, 30), c320); sheet.paste(c110, (x + 10 + 120, 30 + 320 + 20), c110)
        d.text((x + 10, 8), f"{name}  1080x1080, shown circle-cropped at 320 and 110 px", fill=(255, 255, 255))
    sheet.save(OUT / "profile_options.png")
    print("ok", {k: v["face"] for k, v in info.items()})


if __name__ == "__main__":
    main()
