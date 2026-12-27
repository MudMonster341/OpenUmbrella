"""run_l12.py - L1 (216x384, 5x) and L2 (180x320, 6x): the 2D pipeline. python run_l12.py L1 [--still-only] [--frames a b]"""
import sys, time
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import timeline as TL
import beach2d as B
import outio as O


def main():
    name = sys.argv[1]
    still_only = "--still-only" in sys.argv
    prof = {"L1": B.L1, "L2": B.L2}[name]
    scale = 1080 // prof.W
    t0 = time.time()
    bch = B.Beach(prof)
    build = time.time() - t0
    keys = {"key": O.KEY_T, "face": O.FACE_T}
    stills = {}
    w = None if still_only else O.Writer(name, prof.W, prof.H)
    t1 = time.time()
    rng = range(TL.NF) if not still_only else [int(round(O.KEY_T * 60)), int(round(O.FACE_T * 60))]
    for i in rng:
        t = i / 60.0
        st = TL.state(t)
        img = bch.render(t, st)
        if w:
            w.write(img)
        for k, kt in keys.items():
            if i == int(round(kt * 60)):
                stills[k] = (img.copy(), st)
    render_s = time.time() - t1
    if w:
        w.close()
    full = {k: O.full(v[0], scale) for k, v in stills.items()}
    full["key"].save(O.OUT / f"{name}_key.png")
    full["face"].save(O.OUT / f"{name}_face_full.png")
    crops = []
    for k, (img, st) in stills.items():
        x, y = bch.hero_pos(st)
        fx = (x + st["turn"] * 0.42 * prof.R) * scale
        fy = (y - 0.98 * prof.R * st["sy"]) * scale
        c = O.crop(full[k], fx, fy)
        c.save(O.OUT / f"{name}_crop_{k}.png")
    info = dict(grid=f"{prof.W}x{prof.H}", scale=scale, build_s=round(build, 2), frames=len(rng), render_s=round(render_s, 1), ms_per_frame=round(1000 * render_s / len(rng), 1))
    O.write_timing(name, info)
    print(name, info)


if __name__ == "__main__":
    main()
