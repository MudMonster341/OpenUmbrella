#!/usr/bin/env python
"""Proofs for PRODUCTION_GRADE section 4, items 2-4: planted faults fail, references pass.

    python tools/autoreview/gradechecks_selftest.py [--only m1|i1|pack]      (default: all groups)

Needs research/reels/ref3d-* and one of our own renders, films/*/renders/p2_m2_v5.mp4 (both local only).
Temporary media: agency/workspace/gradechecks/selftest/<group>/. Exit 1 if any proof does not hold.
"""
import argparse
import shutil
import subprocess
import sys
import time
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
import gradechecks as gc  # noqa: E402
import motionpack as mp  # noqa: E402

WORK = ROOT / "agency" / "workspace" / "gradechecks" / "selftest"
PIRATE = ROOT / "research" / "reels" / "ref3d-DhOL7zZJbC-" / "source.mp4"
RALLY = ROOT / "research" / "reels" / "ref3d-DhbFapateJF" / "source.mp4"
OURS = next((ROOT / "films").glob("*/renders/p2_m2_v5.mp4"), ROOT / "films" / "p2_m2_v5.mp4")  # found by render name: this file is public
W, H = 540, 960
RESULTS = []


def read(src, t0, dur):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-threads", "1", "-ss", str(t0), "-i", str(src), "-t", str(dur),
                          "-vf", f"fps=30,scale={W}:{H}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
                         check=True, capture_output=True).stdout
    return list(np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3))


def write(name, frames, vf=None):
    path = WORK / f"{name}.mp4"
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "30", "-i", "-"]
    cmd += (["-vf", vf] if vf else []) + ["-c:v", "libx264", "-preset", "veryfast", "-crf", "12",
                                          "-pix_fmt", "yuv420p", "-threads", "1", str(path)]
    subprocess.run(cmd, input=b"".join(f.tobytes() for f in frames), check=True)
    return path


def snap(frames, at, px=27):
    """Frames at..at+2 displaced 5% of the width sideways, then back."""
    m = np.float32([[1, 0, px], [0, 1, 0]])
    return [cv2.warpAffine(f, m, (W, H), borderMode=cv2.BORDER_REPLICATE) if at <= i < at + 3 else f
            for i, f in enumerate(frames)]


def proof(name, holds, detail):
    RESULTS.append(holds)
    print(f"{'HOLDS ' if holds else 'BROKEN'} {name}: {detail}", flush=True)


def m1(path, want_warn, name):
    r = gc.analyze(path)
    f = r["film"]
    warned = any(s["m1_warn"] for s in r["shots"])
    per = ", ".join("n/a" if s["m1_p95"] is None else f"{s['m1_p95']:.2f}" for s in r["shots"])
    win = ", ".join("n/a" if s["m1_window_p95"] is None else f"{s['m1_window_p95']:.2f}@{s['m1_window_t0']:.2f}s"
                    for s in r["shots"])
    proof(name, warned == want_warn, f"p95 per shot [{per}], worst 2 s window [{win}], max {f['worst_accel']}, cuts {r['cuts']}, "
          f"expected {'warning' if want_warn else 'no warning'}")


def i1(path, want_pass, name):
    f = gc.analyze(path)["film"]
    got = f["i1_production"]
    proof(name, got == want_pass, f"p2 {f['p2']} p98 {f['p98']} clipped {f['clipped']:.2%}; production "
          f"{'pass' if got else 'fail'}, postable {'pass' if f['i1_postable'] else 'fail'}")


def group_m1():
    # M1: the pirate reference's longest shot (starts 51.6 s), at 2 s and at 4 s
    for dur in (2, 4):
        fr = read(PIRATE, 52.0, dur)
        m1(write(f"pirate{dur}", fr), False, f"M1 pirate {dur}s passes")
        m1(write(f"twos{dur}", [fr[i - i % 2] for i in range(len(fr))]), True, f"M1 pirate {dur}s on twos fails")
        m1(write(f"snap{dur}", snap(fr, len(fr) // 2)), True, f"M1 pirate {dur}s with 3-frame snap fails")


def group_i1():
    for tag, src, t0 in (("pirate", PIRATE, 52.0), ("rally", RALLY, 10.0)):
        fr = read(src, t0, 3)
        i1(write(f"i1_{tag}", fr), True, f"I1 {tag} passes")
        i1(write(f"i1_{tag}_curve", fr, "curves=preset=strong_contrast"), False, f"I1 {tag} with contrast curve fails")
    i1(write("i1_ours", read(OURS, 10.0, 3)), False, "I1 p2_m2_v5 clip fails")


def group_pack():
    # Motion pack: 12 s, longer than the other clips so the strips cannot cover nearly everything by chance
    fr = read(PIRATE, 46.0, 12)
    dup, sn, obj = 75, 165, 285
    bad = list(fr)
    bad[dup] = bad[dup - 1]
    bad = snap(bad, sn)
    bad[obj] = bad[obj].copy()
    cv2.circle(bad[obj], (150, 300), 40, (255, 0, 255), -1)
    index = mp.build(write("planted", bad), WORK / "pack")
    n = index["frames"]
    for label, a, b in (("duplicated frame", dup, dup), ("3-frame snap", sn, sn + 2), ("1-frame object", obj, obj)):
        hits = [w for w in index["windows"] if w["first"] <= a and b <= w["last"]]
        chosen = [f"{w['kind']}#{w['rank']}" for w in hits if w["kind"] != "random"]
        proof(f"pack shows {label} (frame {a})", bool(chosen),
              f"in {chosen or 'no selected strip'}" + (" (also a random strip)" if len(hits) > len(chosen) else ""))
    covered = {i for w in index["windows"] for i in range(w["first"], w["last"] + 1)}
    print(f"pack strips cover {len(covered)}/{n} frames; cuts found at {index['cuts_frames']}")



GROUPS = {"m1": (group_m1, (PIRATE,)), "i1": (group_i1, (PIRATE, RALLY, OURS)), "pack": (group_pack, (PIRATE,))}


def main():
    global WORK
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=GROUPS)
    only = ap.parse_args().only
    names = [only] if only else list(GROUPS)
    start = time.time()
    for p in {p for n in names for p in GROUPS[n][1]}:
        if not p.exists():
            sys.exit(f"missing {p}")
    base = WORK
    for n in names:
        WORK = base / n                     # each group clears only its own folder, so groups can run side by side
        shutil.rmtree(WORK, ignore_errors=True)
        WORK.mkdir(parents=True)
        t0 = time.time()
        GROUPS[n][0]()
        print(f"group {n}: {time.time() - t0:.1f} s", flush=True)
    print(f"{sum(RESULTS)}/{len(RESULTS)} proofs hold, {time.time() - start:.1f} s")
    sys.exit(0 if all(RESULTS) else 1)


if __name__ == "__main__":
    main()
