#!/usr/bin/env python
"""PRODUCTION_GRADE section 3.1: lay motion out so a critic can read it. Gives NO verdict.

    python tools/autoreview/motionpack.py <mp4> --out <dir> [--seed N]

Native frame rate throughout. Writes strips/, onion/, clips/ (2 s) and index.json.
Windows: the 8 worst flow accelerations, every cut +/-4 frames, 4 seeded random times, and (added beyond 3.1,
because a small object barely moves a whole-frame mean) the 4 strongest one-frame transients.
Speed curves are NOT made: they need telemetry from the renderer (build item 5).
"""
import argparse
import json
import random
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gradechecks as gc  # noqa: E402

STRIP, WORST, RANDOM, TRANSIENT = 12, 8, 4, 4
TW, TH = 270, 480


def transient_score(a, b, c):
    """Share of pixels where the middle frame differs from BOTH neighbours while the neighbours agree."""
    ab, bc, ac = (cv2.absdiff(x, y).astype(np.int16) for x, y in ((a, b), (b, c), (a, c)))
    odd = ((np.minimum(ab, bc) - ac) > 25).astype(np.uint8)
    return float(cv2.erode(odd, np.ones((3, 3), np.uint8)).mean())


def pick(scores, count, n):
    """Highest-scoring frames, windows not overlapping."""
    chosen = []
    for k in np.argsort(-np.nan_to_num(scores, nan=-1.0), kind="stable"):
        if len(chosen) == count or not scores[k] > 0:
            break
        if all(abs(int(k) - c) >= STRIP for c in chosen):
            chosen.append(int(k))
    return chosen


def window(centre, length, n):
    start = max(0, min(centre - length // 2, n - length))
    return start, min(n, start + length)


def build(video, out, seed=0):
    out = Path(out)
    for sub in ("strips", "onion", "clips"):
        (out / sub).mkdir(parents=True, exist_ok=True)
    trans, last = {}, []
    count = [0]

    def on_frame(prev, cur):
        count[0] += 1                      # cur is native frame count[0]
        if last:
            trans[count[0] - 1] = transient_score(last[0], prev, cur)
        last[:] = [prev]

    s = gc.scan(video, rate=None, tone=False, on_frame=on_frame)
    n, fps = s["n"], s["fps"]
    cuts = gc.find_cuts(s["res"], s["hist"])
    accel = gc.masked_accel(s["accel"], cuts)
    tr = np.zeros(n)
    for k, v in trans.items():
        tr[k] = v
    for c in cuts:
        tr[max(0, c - 2):c + 2] = 0

    wins = []
    for rank, k in enumerate(pick(accel, WORST, n), 1):
        wins.append(("accel", rank, k, window(k, STRIP, n), float(accel[k])))
    for rank, c in enumerate(cuts, 1):
        wins.append(("cut", rank, c, (max(0, c - 4), min(n, c + 5)), float(s["res"][c])))
    for rank, k in enumerate(pick(tr, TRANSIENT, n), 1):
        wins.append(("transient", rank, k, window(k, STRIP, n), float(tr[k])))
    rng = random.Random(seed)
    for rank, k in enumerate(sorted(rng.sample(range(n), min(RANDOM, n))), 1):
        wins.append(("random", rank, k, window(k, STRIP, n), None))

    need = {i for w in wins for i in range(*w[3])}
    frames, cap, i = {}, cv2.VideoCapture(str(video)), 0
    while cap.grab() and i <= max(need):
        if i in need:
            frames[i] = cv2.resize(cap.retrieve()[1], (TW, TH), interpolation=cv2.INTER_AREA)
        i += 1
    cap.release()

    index = {"video": str(video), "fps": fps, "frames": n, "seed": seed, "cuts_frames": cuts,
             "note": "No verdict. Speed curves omitted: they need telemetry.", "windows": []}
    for kind, rank, centre, (a, b), score in wins:
        name = f"{kind}{rank:02d}_f{centre:05d}"
        tiles, raw = [], []
        for i in range(a, b):
            if i not in frames:
                continue
            raw.append(frames[i].astype(np.float32))
            t = frames[i].copy()
            label = f"f{i}  {i / fps:.3f}s"
            cv2.rectangle(t, (0, 0), (TW, 30), (0, 0, 0), -1)
            cv2.putText(t, label, (6, 22), cv2.FONT_HERSHEY_SIMPLEX, .6, (0, 255, 255), 1, cv2.LINE_AA)
            tiles.append(t)
        cols = 6 if len(tiles) > 9 else 5
        tiles += [np.zeros_like(tiles[0])] * (-len(tiles) % cols)
        sheet = np.vstack([np.hstack(tiles[j:j + cols]) for j in range(0, len(tiles), cols)])
        cv2.imwrite(str(out / "strips" / f"{name}.jpg"), sheet, [cv2.IMWRITE_JPEG_QUALITY, 90])
        onion = np.mean(raw, axis=0).astype(np.uint8)
        cv2.imwrite(str(out / "onion" / f"{name}.jpg"), onion, [cv2.IMWRITE_JPEG_QUALITY, 92])
        t0 = max(0.0, min(centre / fps - 1.0, n / fps - 2.0))
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t0:.3f}", "-i", str(video), "-t", "2", "-an",
                        "-vf", "scale=540:-2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
                        "-pix_fmt", "yuv420p", "-threads", "1", str(out / "clips" / f"{name}.mp4")], check=True)
        index["windows"].append({"name": name, "kind": kind, "rank": rank, "frame": centre, "t": round(centre / fps, 3),
                                 "first": a, "last": b - 1, "score": None if score is None else round(score, 5),
                                 "strip": f"strips/{name}.jpg", "onion": f"onion/{name}.jpg", "clip": f"clips/{name}.mp4",
                                 "clip_t0": round(t0, 3)})
    (out / "index.json").write_text(json.dumps(index, indent=1), encoding="utf-8")
    return index


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("--out", required=True)
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args()
    try:
        index = build(a.video, a.out, a.seed)
    except (IOError, cv2.error) as err:
        print(f"ERROR: {err}", file=sys.stderr)
        sys.exit(2)
    kinds = [w["kind"] for w in index["windows"]]
    print(f"{len(kinds)} windows ({', '.join(f'{k} {kinds.count(k)}' for k in dict.fromkeys(kinds))}) -> {a.out}/index.json")


if __name__ == "__main__":
    main()
