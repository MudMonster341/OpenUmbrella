"""run_face_tone.py <_m3work dir> [out.json] - the fix6 face-tone check (ROADMAP A29) on the raw frames of any M3 run: inside the grown face box the body must be ONE tone.
A frame FAILS when a connected run of tone-boundary pixels inside the box is longer than 3 px. Run it on fix5's frames to prove it fails there."""
import sys, json
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks2"))
import checks3 as C, facekit
W, H = 270, 480
def run(work):
    work = Path(work); infos = json.loads((work / "M3_info.json").read_text())["infos"]
    raw = np.fromfile(work / "M3_frames.bin", np.uint8).reshape(-1, H, W, 3); rows = []
    for k, (img, inf) in enumerate(zip(raw, infos)):
        p = inf["key"].split("|"); spr = facekit.for_state(p[0], bool(int(p[1])), bool(int(p[2])), int(p[3]), int(p[4]))
        n, run_, nt = C.face_tone(img, inf["face"][0], inf["face"][1], spr, C.unpack_mask(inf["bm"]))
        rows.append((k, n, run_, nt))
    bad = [r[0] for r in rows if r[2] > 3]
    return dict(frames=len(rows), frames_failing=len(bad), failing_first=bad[:12], failing_last=bad[-6:], max_run=max(r[2] for r in rows), max_boundary_px=max(r[1] for r in rows), max_tones_in_box=max(r[3] for r in rows)), rows
if __name__ == "__main__":
    res, rows = run(sys.argv[1]); print(json.dumps(res))
    if len(sys.argv) > 2: Path(sys.argv[2]).write_text(json.dumps(dict(summary=res, rows=rows)))
