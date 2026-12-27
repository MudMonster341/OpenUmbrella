"""run_settest.py - the kitchen set test: bake the palette, render the cameras A-E (and the door cutaway) and a 3 s camera-A ambient clip in headless Chrome
(agency/looks/kitchen/render_kitchen.mjs), draw the lead's face (face kit, highlight and rim on the LEFT), measure, and write stills, the clip, the sheet and settest.json.
   python agency/pixel/kitchen/run_settest.py [--stills-only] [--no-clip] [--skip-render]
Outputs go to agency/workspace/kitchen/settest/ (gitignored). Needs network (three.js from jsDelivr) and HyperFrames' headless Chrome in the npx cache."""
import sys, os, json, time, subprocess, colorsys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent / "looks3"))
import kitchen_palette as KP
import facekit

OUT = ROOT / "agency" / "workspace" / "kitchen" / "settest"
WORK = ROOT / "agency" / "workspace" / "kitchen" / "_work"
RENDER = ROOT / "agency" / "looks" / "kitchen" / "render_kitchen.mjs"
W, H, SC = 270, 480, 4
FPS = 60

PALARR = np.array(KP.LIST, np.int32)
PALKEYS = np.array(sorted({(c[0] << 16) | (c[1] << 8) | c[2] for c in KP.LIST}), np.int64)


def keys(img):
    return (img[..., 0].astype(np.int64) << 16) | (img[..., 1].astype(np.int64) << 8) | img[..., 2].astype(np.int64)


def palette_stats(img):
    k = keys(img); i = np.clip(np.searchsorted(PALKEYS, k), 0, len(PALKEYS) - 1)
    return int((PALKEYS[i] != k).sum()), int(len(np.unique(k)))


def luma(img):
    return (0.299 * img[..., 0] + 0.587 * img[..., 1] + 0.114 * img[..., 2]) / 255.0


def run_render(jobs, tag):
    d = WORK / tag; d.mkdir(parents=True, exist_ok=True)
    (d / "jobs.json").write_text(json.dumps(jobs))
    cfg = dict(palette=KP.export())
    (WORK / "cfg.json").write_text(json.dumps(cfg))
    t0 = time.time()
    r = subprocess.run(["node", str(RENDER), "--cfg", str(WORK / "cfg.json"), "--jobs", str(d / "jobs.json"), "--out", str(d)], capture_output=True, text=True)
    print(r.stdout[-1500:], r.stderr[-1500:])
    info = json.loads((d / "info.json").read_text())
    raw = np.fromfile(d / "frames.bin", np.uint8).reshape(-1, H, W, 3)
    return raw, info, d, time.time() - t0


def load_ids(d, i):
    p = d / f"ids_{i}.bin"
    return np.fromfile(p, np.uint8).reshape(H, W) if p.exists() else None


def face_sprite(body_w):
    """the face kit's neutral face with the highlights moved to the LEFT (the key is the window on the left): returns dict(px=[(dx, dy, palette name)], eyeL=set, eyeR=set)"""
    sp = facekit.make(body_w, "neutral"); sep = facekit.dims(body_w)["sep"]
    px = []
    for (dx, dy, c, l) in sp["px"]:
        if l == "hlL": dx = -2 * sep - dx
        elif l == "hlR": dx = 2 * sep - dx
        px.append((dx, dy, "face_" + c, l))
    return px


def draw_face(img, ids, names, info):
    """draws the face, returns its measurements: eye width, eye gap to the silhouette, pixels that fell off the body"""
    bx0, bx1, by0, by1 = info["body"]
    if bx1 < 0:
        return None
    bw = bx1 - bx0 + 1
    px = face_sprite(bw); cx, cy = info["face"]
    body_id = names.index("lead_body")
    for (dx, dy, c, l) in px:
        x, y = cx + dx, cy + dy
        if 0 <= x < W and 0 <= y < H:
            img[y, x] = KP.P[c]
    eL = [(dx, dy) for (dx, dy, c, l) in px if l == "eyeL"]; eR = [(dx, dy) for (dx, dy, c, l) in px if l == "eyeR"]
    ew = max(a for a, b in eL) - min(a for a, b in eL) + 1; eh = max(b for a, b in eL) - min(b for a, b in eL) + 1
    mirror_diff = len({(-a, b) for a, b in eL} ^ set(eR))
    off = 0; gap = 99
    body = (ids == body_id)
    for (dx, dy, c, l) in px:
        x, y = cx + dx, cy + dy
        if not (0 <= x < W and 0 <= y < H and body[y, x]):
            off += 1
    for (dx, dy) in eL + eR:
        y = cy + dy; x = cx + dx
        if 0 <= y < H:
            row = np.nonzero(body[y])[0]
            if len(row):
                gap = min(gap, x - row.min(), row.max() - x)
    return dict(body_w=bw, eye_w=ew, eye_h=eh, eye_mirror_diff=mirror_diff, px_off_body=off, eye_gap_to_silhouette=int(gap), face=[cx, cy], eye_w_over_body=round(ew / bw, 3))


def save(img, path):
    Image.fromarray(img).save(path)


def up(img):
    return Image.fromarray(img).resize((W * SC, H * SC), Image.NEAREST)


def hue(c):
    h, s, v = colorsys.rgb_to_hsv(*(x / 255.0 for x in c)); return round(h * 360.0, 1), round(s, 2), round(v, 2)


def mean_rgb(img, mask):
    return img[mask].reshape(-1, 3).mean(axis=0) if mask.any() else None


def id_mask(ids, names, *want, prefix=None):
    m = np.zeros(ids.shape, bool)
    for i, n in enumerate(names):
        if n in want or (prefix and n.startswith(prefix)):
            m |= (ids == i)
    return m


def tone_split(img, mask):
    """the colour of the middle tone (the most common colour on the object) and its hue/value"""
    k = keys(img)[mask]
    if not len(k): return None
    u, c = np.unique(k, return_counts=True); top = int(u[c.argmax()]); rgb = ((top >> 16) & 255, (top >> 8) & 255, top & 255)
    return dict(rgb=rgb, hsv=hue(rgb), px=int(mask.sum()))


def shimmer(a, b, ids, names, classes):
    """fraction of pixels of a surface class that changed between two camera steps beyond a best integer shift of the whole class (the picture moves; shimmer is what changes in
    place on top of that)"""
    res = {}
    for nm, wants in classes.items():
        m = id_mask(ids, names, *wants)
        if m.sum() < 200: continue
        best = 1.0
        for s in range(-3, 4):
            sh = np.roll(b, s, axis=1)
            diff = (np.abs(a.astype(int) - sh.astype(int)).sum(axis=2) > 0)
            mm = m & np.roll(m, s, axis=1)
            if mm.sum() > 100: best = min(best, float(diff[mm].mean()))
        res[nm] = round(best, 4)
    return res


def font_label(img, text, xy=(6, 4)):
    d = ImageDraw.Draw(img); d.rectangle([xy[0] - 2, xy[1] - 2, xy[0] + 8 * len(text) + 2, xy[1] + 12], fill=(0, 0, 0)); d.text(xy, text, fill=(255, 255, 255))


def main():
    t_all = time.time()
    stills_only = "--stills-only" in sys.argv; no_clip = "--no-clip" in sys.argv or stills_only
    OUT.mkdir(parents=True, exist_ok=True); WORK.mkdir(parents=True, exist_ok=True)
    G = dict(f=2, l=2, c=2)
    cams = [("A", dict(cam="A", t=0.0, ox=88, glow=G, ids=True)), ("B", dict(cam="B", t=0.0, ox=88, glow=G, ids=True)), ("C", dict(cam="C", t=0.0, ox=88, glow=G, ids=True)),
            ("D", dict(cam="D", t=0.0, ox=88, glow=G, ids=True)), ("E", dict(cam="E", t=0.0, ox=250, glow=G, ids=True)),
            ("A_early", dict(cam="A", t=0.0, ox=0, glow=G, ids=True)), ("A_late", dict(cam="A", t=0.0, ox=250, glow=G, ids=True)),
            ("A_dark", dict(cam="A", t=0.0, ox=-400, glow=G, ids=True))]
    shim = [("A_s0", dict(cam="A", t=0.0, ox=88, glow=G, ids=True, camx=0)), ("A_s1", dict(cam="A", t=0.0, ox=88, glow=G, ids=True, camx=1.2)), ("A_s2", dict(cam="A", t=0.0, ox=88, glow=G, ids=True, camx=2.4)),
            ("B_s0", dict(cam="B", t=0.0, ox=88, glow=G, ids=True, camx=0)), ("B_s1", dict(cam="B", t=0.0, ox=88, glow=G, ids=True, camx=1.0)), ("B_s2", dict(cam="B", t=0.0, ox=88, glow=G, ids=True, camx=2.0))]
    jobs = [j for _, j in cams + shim]; names_j = [n for n, _ in cams + shim]
    if "--skip-render" in sys.argv:
        d = WORK / "stills"; info = json.loads((d / "info.json").read_text()); raw = np.fromfile(d / "frames.bin", np.uint8).reshape(-1, H, W, 3); rs = info["total_s"]
    else:
        raw, info, d, rs = run_render(jobs, "stills")
    infos = info["infos"]; names = infos[0]["names"]
    res = dict(grid=f"{W}x{H}", scale=SC, stills={}, render=dict(still_frames=len(jobs), still_ms_median=info["ms_median"], still_ms_mean=round(info["ms_mean"], 1), browser_init_s=round(info["init_s"], 1)))
    imgs = {}
    for i, n in enumerate(names_j):
        img = raw[i].copy(); ids = load_ids(d, i); inf = infos[i]
        fc = draw_face(img, ids, names, inf) if inf["cam"] in ("A", "B") else None
        imgs[n] = (img, ids, inf)
        m, nc = palette_stats(img)
        lm = luma(img)
        r = dict(median_luma=round(float(np.median(lm)), 3), mean_luma=round(float(lm.mean()), 3), colours=nc, palette_misses=m, face=fc, ms=inf["ms"])
        if inf["cam"] in ("A", "B"):
            bx0, bx1, by0, by1 = inf["body"]; kx0, kx1, ky0, ky1 = inf["lead"]
            r["lead_body_w_px"] = bx1 - bx0 + 1; r["lead_body_h_px"] = by1 - by0 + 1; r["lead_total_w_px"] = kx1 - kx0 + 1; r["lead_total_h_px"] = ky1 - ky0 + 1
            r["lead_total_w_frac"] = round((kx1 - kx0 + 1) / W, 3); r["lead_body_frac"] = round((bx1 - bx0 + 1) / W, 3)
        res["stills"][n] = r
        if not n.endswith(("_s0", "_s1", "_s2")):
            save(img, OUT / f"{n}_270x480.png"); up(img).save(OUT / f"{n}_1080x1920.png")
    # ---- measures on camera A
    A, idsA, infA = imgs["A"]
    def px_of(img, ids, *w, prefix=None): return id_mask(ids, names, *w, prefix=prefix)
    lead = px_of(A, idsA, "lead_body", "lead_lid", "lead_collar", "lead_knob", "lead_spout", "lead_handle")
    toast = px_of(A, idsA, "hothead")
    mc = {}
    mc["lead_orange_main_tone"] = tone_split(A, px_of(A, idsA, "lead_body"))
    mc["hothead_cream_butter_main_tone"] = tone_split(A, toast)
    mc["palette_lead_mid"] = dict(rgb=KP.P["lead_m"], hsv=hue(KP.P["lead_m"])); mc["palette_hothead_mid"] = dict(rgb=KP.P["butter_m"], hsv=hue(KP.P["butter_m"]))
    mc["palette_lead_light"] = dict(rgb=KP.P["lead_l"], hsv=hue(KP.P["lead_l"])); mc["palette_hothead_dark"] = dict(rgb=KP.P["butter_d"], hsv=hue(KP.P["butter_d"]))
    a, b = mc["lead_orange_main_tone"], mc["hothead_cream_butter_main_tone"]
    if a and b:
        mc["hue_gap_deg_in_frame_A"] = round(abs(a["hsv"][0] - b["hsv"][0]), 1); mc["value_gap_in_frame_A"] = round(abs(a["hsv"][2] - b["hsv"][2]), 2)
        ma, mb = mean_rgb(A, px_of(A, idsA, "lead_body")), mean_rgb(A, toast); mc["mean_rgb_distance_A"] = round(float(np.linalg.norm(ma - mb)), 1)
    mc["hue_gap_deg_palette_mids"] = round(abs(hue(KP.P["lead_m"])[0] - hue(KP.P["butter_m"])[0]), 1)
    # elder mint vs fridge glow (E frame, A frame)
    for nm in ("A", "E"):
        img, ids_, _ = imgs[nm]
        fr = tone_split(img, px_of(img, ids_, "elder")); gl = tone_split(img, px_of(img, ids_, "fglow"))
        halo = None
        mc[f"fridge_body_{nm}"] = fr; mc[f"fridge_glow_line_{nm}"] = gl
    mc["palette_elder_mid"] = dict(rgb=KP.P["mint_m"], hsv=hue(KP.P["mint_m"])); mc["palette_elder_dark"] = dict(rgb=KP.P["mint_d"], hsv=hue(KP.P["mint_d"]))
    mc["palette_fridge_glow_mid"] = dict(rgb=KP.P["fglow1"], hsv=hue(KP.P["fglow1"])); mc["palette_fridge_glow_bright"] = dict(rgb=KP.P["fglow2"], hsv=hue(KP.P["fglow2"]))
    mc["hue_gap_deg_elder_dark_vs_glow_mid"] = round(abs(hue(KP.P["mint_d"])[0] - hue(KP.P["fglow1"])[0]), 1)
    mc["hue_gap_deg_elder_mid_vs_glow_bright"] = round(abs(hue(KP.P["mint_m"])[0] - hue(KP.P["fglow2"])[0]), 1)
    res["colour_separation"] = mc
    # red tab and pad page edges at native size (camera A)
    tabm = px_of(A, idsA, "tab")
    ys, xs = np.nonzero(tabm)
    tb = dict(px=int(tabm.sum()))
    if len(xs):
        tb["bbox"] = [int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())]
        ring = np.zeros_like(tabm); y0, y1, x0, x1 = ys.min() - 2, ys.max() + 3, xs.min() - 2, xs.max() + 3; ring[max(0, y0):y1, max(0, x0):x1] = True; ring &= ~tabm
        ca, cb = mean_rgb(A, tabm), mean_rgb(A, ring); tb["tab_mean_rgb"] = [round(float(v)) for v in ca]; tb["ring_mean_rgb"] = [round(float(v)) for v in cb]
        tb["rgb_distance_to_surround"] = round(float(np.linalg.norm(ca - cb)), 1); tb["luma_gap"] = round(float(abs(luma(ca[None, None])[0, 0] - luma(cb[None, None])[0, 0])), 2)
    # page edges: the colour runs down the column of the page's centre from the page face to the tray below it
    pg = px_of(A, idsA, "pagefaces"); yy, xx = np.nonzero(pg)
    if len(xx):
        xc = int(np.median(xx)); col_ids = idsA[:, xc]; y_end = int(yy.max()); run = []
        for y in range(y_end - 1, min(H, y_end + 14)):
            run.append(names[col_ids[y]] + ":" + "%02x%02x%02x" % tuple(A[y, xc]))
        tb["page_bbox"] = [int(xx.min()), int(xx.max()), int(yy.min()), int(yy.max())]; tb["column_below_page"] = run
        tb["distinct_rows_below_page_before_tray"] = len({r for r in run})
    res["tab_and_page"] = tb
    # ---- shimmer
    cls = dict(tile_wall=("tile",), counter_top=("counter",), cabinet=("cabinet",), wall=("wall",))
    sA = [shimmer(imgs["A_s0"][0], imgs["A_s1"][0], imgs["A_s0"][1], names, cls), shimmer(imgs["A_s1"][0], imgs["A_s2"][0], imgs["A_s1"][1], names, cls)]
    sB = [shimmer(imgs["B_s0"][0], imgs["B_s1"][0], imgs["B_s0"][1], names, cls), shimmer(imgs["B_s1"][0], imgs["B_s2"][0], imgs["B_s1"][1], names, cls)]
    res["shimmer_per_camera_step"] = dict(A_orbit_steps_1p2_world_units=sA, B_orbit_steps_1p0_world_units=sB,
                                          note="fraction of pixels of a surface class that changed in place after the best whole-class integer shift (the picture moving is not counted); the reference kettle beach test: sand median 6.6 %")
    # ---- the ambient clip (camera A, 3 s at 60 fps)
    if not no_clip:
        cj = []
        for i in range(180):
            t = i / FPS; cj.append(dict(cam="A", t=t, ox=88 + 1.46 * (np.floor(t * 3.0)), steam=True))
        raw2, info2, d2, rs2 = run_render(cj, "clip")
        infs2 = info2["infos"]; frames = []
        ffm = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-vf", "scale=1080:1920:flags=neighbor", "-c:v", "libx264", "-crf", "14", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(OUT / "clipA_ambient_3s_60fps.mp4")], stdin=subprocess.PIPE)
        ids0 = load_ids(d, 0); ch = []; miss = 0; ncs = []
        for i in range(180):
            img = raw2[i].copy(); draw_face(img, ids0, names, infs2[i])
            m, nc = palette_stats(img); miss += m; ncs.append(nc); frames.append(img); ffm.stdin.write(img.tobytes())
            if i: ch.append(int((np.abs(frames[i].astype(int) - frames[i - 1].astype(int)).sum(axis=2) > 0).sum()))
        ffm.stdin.close(); ffm.wait()
        res["clip"] = dict(frames=180, fps=FPS, render_s=round(rs2, 1), ms_per_frame_mean=round(info2["ms_mean"], 1), ms_median=info2["ms_median"], palette_misses=miss, colours_mean=round(float(np.mean(ncs)), 1), colours_max=int(max(ncs)),
                           changed_px_per_frame_mean=round(float(np.mean(ch)), 1), changed_px_per_frame_max=int(max(ch)), frames_with_zero_change=int(sum(1 for c in ch if c == 0)), median_luma_mean=round(float(np.mean([np.median(luma(f)) for f in frames[::20]])), 3))
        save(frames[0], OUT / "clipA_frame000_270x480.png"); up(frames[90]).save(OUT / "clipA_frame090_1080x1920.png")
    # ---- the sheet
    order = [("A", "A hero wall"), ("B", "B close"), ("C", "C counter edge"), ("D", "D door"), ("E", "E fridge"), ("A_early", "A patch at window"), ("A_late", "A patch at fridge"), ("A_dark", "A no patch")]
    tw, th = W * 2, H * 2
    sheet = Image.new("RGB", (tw * 4 + 5 * 10, th * 2 + 3 * 10), (24, 24, 24))
    for i, (n, lab) in enumerate(order):
        im = Image.fromarray(imgs[n][0]).resize((tw, th), Image.NEAREST); font_label(im, lab)
        sheet.paste(im, (10 + (i % 4) * (tw + 10), 10 + (i // 4) * (th + 10)))
    sheet.save(OUT / "sheet.png")
    # crops for judging the small things at 4x: the pad area and the lead
    crop = Image.new("RGB", (4 * 150 + 50, 4 * 160 + 20), (24, 24, 24))
    crop.paste(Image.fromarray(imgs["A"][0][130:290, 85:235]).resize((600, 640), Image.NEAREST), (10, 10))
    crop.paste(Image.fromarray(imgs["B"][0][100:260, 60:210]).resize((600, 640), Image.NEAREST), (620, 10))
    crop.save(OUT / "crops_pad_lead_4x.png")
    res["total_wall_s"] = round(time.time() - t_all, 1)
    (OUT / "settest.json").write_text(json.dumps(res, indent=1, default=lambda o: o.tolist() if hasattr(o, "tolist") else str(o)))
    s = {k: v for k, v in res["stills"].items()}
    for k, v in s.items(): print(k, v["median_luma"], v["colours"], v["palette_misses"], v.get("lead_body_w_px"), v["face"])
    print({k: res[k] for k in ("tab_and_page", "shimmer_per_camera_step")})
    if "clip" in res: print(res["clip"])


if __name__ == "__main__":
    main()
