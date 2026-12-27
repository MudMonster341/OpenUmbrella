"""run_l3.py - L3: build cfg (timeline, palette, shared 2D sky), run agency/looks/render_pixel3d.mjs, make stills and crops.
python run_l3.py [--test]     (--test: only the two still frames)"""
import sys, json, base64, subprocess, time
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import timeline as TL, palette2 as PA, beach2d as B, outio as O

ROOT = O.ROOT
W, H, SCALE = 216, 384, 5


def main():
    test = "--test" in sys.argv
    PA.export()
    prof = B.Profile("L3sky", W, H, 27, 1.0, 1, M=32)
    bch = B.Beach(prof)
    sky = bch.sky.copy()
    cfg = dict(timeline=[TL.state(i / 60.0) for i in range(TL.NF)], palette=dict(names=PA.NAMES, rgb=[list(c) for c in PA.LIST]),
               sky=dict(w=sky.shape[1], h=sky.shape[0], M=32, b64=base64.b64encode(sky.tobytes()).decode()), sunX=int(0.78 * W))
    work = O.OUT / "_l3work"; work.mkdir(exist_ok=True)
    (work / "cfg.json").write_text(json.dumps(cfg))
    kf, ff = int(round(O.KEY_T * 60)), int(round(O.FACE_T * 60))
    args = ["node", str(ROOT / "agency" / "looks" / "render_pixel3d.mjs"), "--cfg", str(work / "cfg.json"), "--out", str(work), "--name", "L3", "--stills", f"{kf},{ff}"]
    args += ["--frames", f"{min(kf, ff)}-{max(kf, ff)}"] if test else ["--frames", "0-299"]
    t0 = time.time()
    r = subprocess.run(args, capture_output=True, text=True)
    print(r.stdout[-1500:], r.stderr[-1500:])
    wall = time.time() - t0
    meta = json.loads((work / "L3_meta.json").read_text())
    full = {}
    for k, f in (("key", kf), ("face", ff)):
        raw = np.frombuffer((work / f"L3_f{f}.rgb").read_bytes(), np.uint8).reshape(H, W, 3)
        full[k] = O.full(raw, SCALE)
        Image.fromarray(raw).save(work / f"L3_{k}_native.png")
        info = meta["stills"][str(f)]
        c = O.crop(full[k], info["face"][0] * SCALE, info["face"][1] * SCALE)
        c.save(O.OUT / f"L3_crop_{k}.png")
    full["key"].save(O.OUT / "L3_key.png"); full["face"].save(O.OUT / "L3_face_full.png")
    if not test:
        (work / "L3.mp4").replace(O.OUT / "L3.mp4")
    O.write_timing("L3", dict(grid=f"{W}x{H}", scale=SCALE, frames=meta["frames"], render_s=round(meta["total_s"], 1), ms_per_frame=round(meta["ms_per_frame_mean"], 1), ms_median=meta["ms_per_frame_median"], note="three.js 0.181.2 in headless Chrome (SwiftShader, CPU WebGL), colour+data passes, CPU outline/face/quantise"))


if __name__ == "__main__":
    main()
