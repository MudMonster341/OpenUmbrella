"""measure_l3.py - the same shimmer measure (checks3.shimmer_pair) on look test 2's L3.mp4, so M3's number can be compared with the number it replaces.
L3.mp4 is 216x384 art pixels at 5x with H.264 blur; every frame is sampled at the centre of each art pixel and snapped to the nearest palette colour first."""
import sys, subprocess, json, math
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks2"))
import checks3 as C, outio3 as O
from palette2 import P as P2
src = O.ROOT / "agency" / "workspace" / "looks2" / "L3.mp4"
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(src), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
fr = np.frombuffer(raw, np.uint8).reshape(-1, 1920, 1080, 3)
names = sorted(P2); cols = np.array([P2[n] for n in names], float)
tree = cKDTree(cols)
def snap(f):
    a = f[2::5, 2::5].reshape(-1, 3).astype(float)
    _, i = tree.query(a)
    return cols[i].astype(np.uint8).reshape(384, 216, 3)
sys.path.insert(0, str(HERE.parent / "looks2"))
import timeline as T2
def ease(x):
    x = max(0, min(1, x)); return x * x * (3 - 2 * x)
phi = [round((-16 + 24 * T2.state(i / 60.0)["orbit"]) / 0.5) * 0.5 for i in range(len(fr))]
steps = [k for k in range(1, len(fr)) if phi[k] != phi[k - 1]]
prev = [snap(fr[k - 1]) for k in steps]; cur = [snap(fr[k]) for k in steps]
res = C.shimmer_steps(prev, cur)
res["camera_steps"] = len(steps)
print(json.dumps({k: (v if k == "camera_steps" else {a: b for a, b in v.items() if a != "per_step"}) for k, v in res.items()}))
(O.OUT / "L3_shimmer.json").write_text(json.dumps(res, indent=1))
