"""run_m3.py - M3 (3D at 270x480, 4x): bake the world textures, render the frames in headless Chrome (agency/looks/render_m3.mjs), then add the 2D effects
(dust puffs on take-off and landing, drifting motes and sea spray), run the checks and encode.
   python run_m3.py [--bake-only] [--frames a b] [--skip-render]"""
import sys, json, time, subprocess
from pathlib import Path
import numpy as np
from PIL import Image
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks2"))
import facekit, timeline3 as TL, palette3 as PA, bake3 as BK, beach3 as B, outio3 as O, checks3 as C, fx3, face3

ROOT = O.ROOT
W, H, SCALE = 270, 480, 4
WORK = O.OUT / "_m3work"
import os
FREEZE = os.environ.get('M3_FREEZE') == '1'
ORBIT = [float(x) for x in os.environ.get('M3_ORBIT', '-7,2').split(',')]


def build_cfg():
    PA.export()
    states = TL.all_states()
    if FREEZE:                                   # camera-only measurement: the kettle is held in its first pose, only the camera orbits
        st0 = TL.state(0.0)
        states = [{**st0, 't': i / 60.0, 'frame': i} for i in range(TL.NF)]
    prof = B.Profile("M3sky", W, H, 34, 270 / 216.0, 1, M=24)
    sky = B.Beach3(prof).sky.copy()
    sand = BK.bake_sand()
    rgba = np.zeros((BK.TEX_H, BK.TEX_W, 4), np.uint8); rgba[..., 0] = sand; rgba[..., 3] = 255
    shadow = {n: n + "_s" for n in PA.NAMES if n + "_s" in PA.P}
    deep = {n: n + "_ss" for n in PA.NAMES if n + "_ss" in PA.P}
    shadow_idx = [PA.INDEX.get(PA.NAMES[i] + "_s", i) for i in range(len(PA.NAMES))]
    deep_idx = [PA.INDEX.get(PA.NAMES[i] + "_ss", shadow_idx[i]) for i in range(len(PA.NAMES))]
    fg1 = [PA.INDEX[PA.FG1[n]] if n in PA.FG1 else shadow_idx[i] for i, n in enumerate(PA.NAMES)]
    fg2 = [PA.INDEX[PA.FG2[n]] if n in PA.FG2 else deep_idx[i] for i, n in enumerate(PA.NAMES)]
    cfg = dict(fg1Idx=fg1, fg2Idx=fg2, shadowIdx=shadow_idx, deepIdx=deep_idx, timeline=states, palette=dict(names=PA.NAMES, rgb=[list(c) for c in PA.LIST]), shadow=shadow, deep=deep,
               palTex=BK.b64(BK.palette_tex()), sandTex=BK.b64(rgba), sky=dict(w=sky.shape[1], h=sky.shape[0], M=24, b64=BK.b64(sky)),
               faces=BK.face_variants(states), layout=BK.LAYOUT, orbit=ORBIT)
    WORK.mkdir(exist_ok=True)
    (WORK / "cfg.json").write_text(json.dumps(cfg))
    Image.fromarray(sand).save(WORK / "sand_index.png")
    return cfg


def main():
    t_all = time.time()
    fr = (0, TL.NF - 1)
    if "--frames" in sys.argv:
        i = sys.argv.index("--frames"); fr = (int(sys.argv[i + 1]), int(sys.argv[i + 2]))
    t0 = time.time()
    cfg = build_cfg(); bake_s = time.time() - t0
    if "--bake-only" in sys.argv:
        print("baked", round(bake_s, 1), "s"); return
    if "--skip-render" not in sys.argv:
        r = subprocess.run(["node", str(ROOT / "agency" / "looks" / "render_m3.mjs"), "--cfg", str(WORK / "cfg.json"), "--out", str(WORK), "--frames", f"{fr[0]}-{fr[1]}"], capture_output=True, text=True)
        print(r.stdout[-1200:], r.stderr[-1200:])
    meta = json.loads((WORK / "M3_info.json").read_text())
    infos = meta["infos"]
    raw = np.fromfile(WORK / "M3_frames.bin", np.uint8).reshape(-1, H, W, 3)
    nf = len(raw)
    f0 = meta["f0"]
    states = [TL.state((f0 + i) / 60.0) for i in range(nf)]
    if FREEZE:
        st0 = TL.state(0.0); states = [{**st0, 't': (f0 + i) / 60.0} for i in range(nf)]
    # effects: dust at the projected take-off and contact points, motes and spray
    shores = [np.array([s if s >= 0 else H for s in inf["shore"]]) for inf in infos]
    motes = fx3.Motes(W, H, 1.25, lambda t: shores[min(nf - 1, max(0, int(round(t * 60)) - f0))])
    def anchor(kind, f):
        a = infos[min(nf - 1, max(0, f - f0))][kind]
        return a
    spawn_a = anchor("takeoff", TL.TAKEOFF); land_a = anchor("contact", TL.CONTACT)
    ppu = spawn_a[2]; u1 = ppu / 32.0 * 1.25
    def pf_pair(spawn, kind, a0, seed, tones):
        # small dust bursts beside and IN FRONT of the base (never relying on being hidden): one to each side, at the contact row a little below the feet
        out_ = []
        for sd, sgn in ((0, -1), (1, 1)):
            out_.append((fx3.Puffs(spawn, a0[0] + sgn * 0.95 * ppu, a0[1] + 0.30 * ppu, u1, 6, 13, 3, seed + sd, tones, life=30, side=sgn, rs=0.55), kind, a0))
        return out_
    puffs = pf_pair(TL.TAKEOFF, "takeoff", spawn_a, 3, ("d0", "d1", "d2")) + pf_pair(TL.CONTACT, "contact", land_a, 5, ("d0", "w0", "w1"))
    w = O.Writer("M3", W, H) if (fr == (0, TL.NF - 1) and not FREEZE) else None
    keyf = sorted({f for _, f in O.SHEET} | {O.LAND_F, O.LOOK_F, 0, 40, 200, 160, 175})
    face_rows, pal_miss, ncol, still, frames = [], 0, [], {}, []
    t1 = time.time()
    for k in range(nf):
        f = f0 + k
        img = raw[k].copy()
        inf = infos[k]
        # face check BEFORE the effects overlay would hide anything; the effects are drawn after, so re-check on the final image too
        st = states[k]
        parts = inf["key"].split("|")
        expr, cl, hf, gx, sk = parts[0], int(parts[1]), int(parts[2]), int(parts[3]), int(parts[4])
        spr = facekit.for_state(expr, bool(cl), bool(hf), gx, sk)
        cx, cy = inf["face"]
        xs = [p[0] for p in spr["px"]]; ys = [p[1] for p in spr["px"]]
        keep = (max(0, cy + min(ys) - 1), cy + max(ys) + 2, max(0, cx + min(xs) - 1), cx + max(xs) + 2)        # the face is protected from dust and motes
        saved = img.copy()
        kmask = np.isin(C._keys(saved), C.KET_K)                                                         # dust never covers the kettle (body, spout, handle, lid)
        for (pf, kind, a0) in puffs:
            a = anchor(kind, f)
            pf.draw(img, f, off=(a[0] - a0[0], a[1] - a0[1]))
        motes.draw(img, f)
        img[kmask] = saved[kmask]
        img[keep[0]:keep[1], keep[2]:keep[3]] = saved[keep[0]:keep[1], keep[2]:keep[3]]
        frames.append(img)
        if w:
            w.write(img)
        m, n = C.palette_misses(img); pal_miss += m; ncol.append(n)
        fc = C.face_check(img, cx, cy, spr, gx) if True else dict(shape_diff=0, pupil_diff=0, level=True, occluded=0, img_diff=0, hidden=True)
        fc.update(gap=inf["gap"], cx=int(cx), cy=int(cy), kb=C.kettle_bbox(img), f=f, expr=expr, gx=gx, closed=bool(cl), half=bool(hf), turn=st["turn"], facing=inf["facing"], nudge=inf["nudge"])
        if f >= 140 and fc.get('kb'):
            fc['base'] = C.base_check(img, fc['kb'])
        bodym = C.unpack_mask(inf['bm']) if inf.get('bm') else None
        fc['straight'] = C.straight_edge(img, bodym, skip=keep) if bodym is not None else None
        fc['face_tone'] = C.face_tone(img, cx, cy, spr, bodym) if bodym is not None else None
        fc['light'] = C.light_checks(img, cx, cy, spr, bodym) if bodym is not None else None
        face_rows.append(fc)
        if f in keyf:
            still[f] = img.copy()
    enc_s = time.time() - t1
    if w:
        w.close()
    for f, img in still.items():
        Image.fromarray(img).save(O.OUT / f"_M3_f{f}_native.png"); O.full(img, SCALE).save(O.OUT / f"_M3_f{f}_full.png")
    # shimmer per camera step (frames before/after a camera pose change)
    steps = [k for k in range(1, nf) if infos[k]["phi"] != infos[k - 1]["phi"]]
    pv, cu = [raw[k - 1] for k in steps], [raw[k] for k in steps]
    if os.environ.get('M3_NOSHIMMER') == '1':
        pv, cu = pv[:1], cu[:1]                      # iteration runs: the shimmer measurement is skipped (one step only)
    sh = C.shimmer_steps(pv, cu)
    sh_up = C.shimmer_steps(pv, cu, rows=(280, 390)); sh_lo = C.shimmer_steps(pv, cu, rows=(390, 480))
    sh = dict(all=sh, upper_rows_280_390=sh_up, lower_rows_390_480=sh_lo)
    jt = [r.get("contact") for r in []]
    base_rows = [r["base"] for r in face_rows if "base" in r]
    res = dict(base_check=dict(frames=len(base_rows), min_outline_fraction=min(b[0] for b in base_rows) if base_rows else None, min_support_fraction=min(b[1] for b in base_rows) if base_rows else None, min_columns=min(b[2] for b in base_rows) if base_rows else None), joint=dict(min_contact_px=min(i["jc"] for i in infos), max_components=max(i["comps"] for i in infos), min_components=min(i["comps"] for i in infos), frames_not_one_piece=sum(1 for i in infos if i["comps"] != 1)), grid=f"{W}x{H}", scale=SCALE, frames=nf, bake_s=round(bake_s, 1), render_s=round(meta["total_s"], 1), ms_per_frame=round(meta["ms_mean"], 1), ms_median=meta["ms_median"],
               post_s=round(enc_s, 1), palette_misses=pal_miss, colours_per_frame_max=int(max(ncol)), colours_per_frame_mean=float(np.mean(ncol)), camera_steps=len(steps),
               shimmer=sh, face=face_rows, orbit=ORBIT, phi_first_last=[infos[0]["phi"], infos[-1]["phi"]])
    O.write_json("M3_camera_only" if FREEZE else ("M3_checks" if w else "M3_partial"), res)
    bad = [r for r in face_rows if r.get("hl_diff") or r["shape_diff"] or r["occluded"] or not r["level"] or r["pupil_diff"] or r["img_diff"] > 0]
    print({k: v for k, v in res.items() if k != "face"}, "face frames with any issue:", len(bad), bad[:3])


if __name__ == "__main__":
    main()
