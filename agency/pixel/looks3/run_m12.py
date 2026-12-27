"""run_m12.py - M1 (270x480, 4x) and M2 (180x320, 6x): the 2D pipeline of look test 3. python run_m12.py M1 [--frames a b] [--still-only]"""
import sys, time, json
from pathlib import Path
import numpy as np
from PIL import Image
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks2"))
import timeline3 as TL, beach3 as B, outio3 as O, checks3 as C


def main():
    name = sys.argv[1]
    prof = {"M1": B.M1, "M2": B.M2}[name]
    fr = None
    if "--frames" in sys.argv:
        i = sys.argv.index("--frames"); fr = range(int(sys.argv[i + 1]), int(sys.argv[i + 2]) + 1)
    scale = 1080 // prof.W
    t0 = time.time()
    bch = B.Beach3(prof)
    bch.setup_dust(TL.TAKEOFF, TL.CONTACT)
    build = time.time() - t0
    keyf = sorted({f for _, f in O.SHEET} | {O.LAND_F, O.LOOK_F})
    still = {}
    w = O.Writer(name, prof.W, prof.H) if fr is None else None
    rng = fr if fr is not None else range(TL.NF)
    face_rows, pal_miss, ncol, dirs = [], 0, [], {}
    t1 = time.time()
    for i in rng:
        t = i / 60.0
        st = TL.state(t)
        img, info = bch.render(t, st, i)
        if w:
            w.write(img)
        m, n = C.palette_misses(img)
        pal_miss += m; ncol.append(n)
        cx, cy, spr = info["face"]
        fc = C.face_check(img, cx, cy, spr, st["gx"] if st["expr"] != "impact" else 0)
        fc.update(gap=info["gap"], cx=int(cx), cy=int(cy), kb=C.kettle_bbox(img), f=i, expr=st["expr"], gx=st["gx"], closed=st["closed"], half=st["half"], turn=st["turn"])
        face_rows.append(fc)
        if i in keyf:
            still[i] = (img.copy(), info, st)
        if i in (O.LAND_F, 200, 100):
            dirs[i] = dict(hero=C.shadow_dir(info["shadow"], info["hero_mask"]), ground=[float(info["ground"][0]), float(info["ground"][1]), bool(info["ground"][2]), float(info["ground"][3])])
    render_s = time.time() - t1
    if w:
        w.close()
    # static shadow directions (rock, grass, objects)
    sd = {}
    for k, (sh, obj) in bch.shadow_parts.items():
        d = C.shadow_dir(sh & bch.static_sh, obj) if (sh & bch.static_sh).any() else None
        sd[k] = d
    # stills
    for k, (img, info, st) in still.items():
        Image.fromarray(img).save(O.OUT / f"_{name}_f{k}_native.png")
        O.full(img, scale).save(O.OUT / f"_{name}_f{k}_full.png")
    res = dict(grid=f"{prof.W}x{prof.H}", scale=scale, build_s=round(build, 2), frames=len(rng), render_s=round(render_s, 1), ms_per_frame=round(1000 * render_s / len(rng), 1),
               palette_misses=pal_miss, colours_per_frame_max=int(max(ncol)), colours_per_frame_mean=float(np.mean(ncol)),
               face=face_rows, shadow_dirs_hero=dirs, shadow_dirs_static={k: v for k, v in sd.items()},
               face_pos={str(k): [int(v[1]["face"][0]), int(v[1]["face"][1])] for k, v in still.items()})
    O.write_json(f"{name}_checks" if fr is None else f"{name}_partial", res)
    bad = [r for r in face_rows if r["shape_diff"] or r["occluded"] or not r["level"] or r["pupil_diff"] or r["img_diff"] > 0]
    print(name, {k: v for k, v in res.items() if k not in ("face", "face_pos")}, "face frames with any issue:", len(bad), bad[:3])


if __name__ == "__main__":
    main()
