#!/usr/bin/env python
"""PRODUCTION_GRADE section 4, items 3 and 4: M1 (motion) and I1 (tone range), per shot, cuts masked.

    python tools/autoreview/gradechecks.py <mp4>

WARN ONLY: exit 0 whatever it finds; exit 2 only if the file cannot be read.
M1 = relative flow acceleration p95 (mean |flow(t+1)-flow(t)| / (mean |flow| + 1 px)), Farneback at 240x426, 30 fps,
flow scaled to 1080-wide pixels before the +1. In a long shot one short fault is under 5% of the frames and does not
move the whole-shot p95, so the p95 of every sliding 2 s window inside a shot has the same bar (a shot under 2 s is its
own window). worst_accel is reported but has no bar.
The per-frame arrays are cached in agency/workspace/gradechecks/cache/ (see scan).
I1 = median over the shot of each frame's luma p2/p98 at 540x960, and the share of pixels <= 3 or >= 252.
"""
import hashlib
import os
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

cv2.setNumThreads(1)

M1_WARN = 1.0
M1_WINDOW_S = 2
CACHE = Path(__file__).resolve().parents[2] / "agency" / "workspace" / "gradechecks" / "cache"
VERSION = hashlib.sha1(Path(__file__).read_bytes() + cv2.__version__.encode()).hexdigest()
BARS = {"production": {"p2": 12, "p98": 240, "clipped": 0.005}, "postable": {"p2": 6, "p98": 246}}
# A cut: after motion compensation the frame still differs (res), in one step only (iso), and the colours changed (hist).
CUT_RES, CUT_ISO, CUT_HIST = 18.0, 1.8, 0.12
MIN_ACCEL = 5            # fewer acceleration samples than this and a shot's M1 is not reported
W, H = 240, 426


def scan(path, rate=30, tone=True, on_frame=None):
    """Per-frame arrays of the file, one decode pass. rate=None reads every native frame.

    on_frame(prev_gray, gray) is called for each pair; it needs the pictures, so such a call skips the cache.
    The cache key is path, size, mtime, code version and the arguments. Files in the system temp folder are not
    cached: their names never come back."""
    p = Path(path).resolve()
    if on_frame or not p.is_file() or p.is_relative_to(Path(tempfile.gettempdir()).resolve()):
        return _decode(path, rate, tone, on_frame)
    st = p.stat()
    key = f"{p}|{st.st_size}|{st.st_mtime_ns}|{VERSION}|{rate}|{tone}"
    store = CACHE / (hashlib.sha1(key.encode()).hexdigest() + ".npz")
    if store.is_file():
        try:
            with np.load(store) as z:
                return {k: z[k] if z[k].ndim else z[k].item() for k in z.files}
        except Exception as err:      # a damaged entry is recomputed, and said so
            print(f"cache entry unreadable, recomputing: {err}", file=sys.stderr)
    s = _decode(path, rate, tone, None)
    try:
        CACHE.mkdir(parents=True, exist_ok=True)
        tmp = store.with_suffix(f".{os.getpid()}.tmp")
        with open(tmp, "wb") as f:
            np.savez_compressed(f, **s)
        os.replace(tmp, store)
    except OSError as err:
        print(f"cache not written: {err}", file=sys.stderr)
    return s


def _decode(path, rate, tone, on_frame):
    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS)
    if not cap.isOpened() or not fps or fps <= 0:
        raise IOError(f"cannot read {path}")
    step = 1 if rate is None else max(1, round(fps / rate))
    xs, ys = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
    k_px = 1080 / W
    i = n = 0
    prev = prev_hist = prev_flow = None
    res, hist, mag, accel, tones = [0.0], [0.0], [0.0], [np.nan], []
    while cap.grab():
        if i % step == 0:
            ok, fr = cap.retrieve()
            if not ok:
                break
            small = cv2.resize(fr, (W, H), interpolation=cv2.INTER_AREA)
            g = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
            h = cv2.calcHist([small], [0, 1, 2], None, [8, 8, 8], [0, 256] * 3).ravel() / (W * H)
            if tone:
                gm = cv2.cvtColor(cv2.resize(fr, (540, 960), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
                cdf = np.bincount(gm.ravel(), minlength=256).cumsum() / gm.size
                p2, p98 = np.searchsorted(cdf, [.02, .98])
                tones.append((p2, p98, (gm <= 3).mean(), (gm >= 252).mean()))
            if prev is not None:
                f = cv2.calcOpticalFlowFarneback(prev, g, None, .5, 3, 15, 3, 5, 1.2, 0)
                warped = cv2.remap(g, xs + f[..., 0], ys + f[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
                res.append(float(cv2.blur(cv2.absdiff(warped, prev).astype(np.float32), (3, 3)).mean()))
                hist.append(float(.5 * np.abs(h - prev_hist).sum()))
                mag.append(float(np.linalg.norm(f, axis=2).mean() * k_px))
                accel.append(np.nan)
                if prev_flow is not None:      # acceleration belongs to the frame between the two flows
                    accel[n - 1] = float(np.linalg.norm(f - prev_flow, axis=2).mean() * k_px / (.5 * (mag[n] + mag[n - 1]) + 1))
                prev_flow = f
                if on_frame:
                    on_frame(prev, g)
            prev, prev_hist = g, h
            n += 1
        i += 1
    cap.release()
    if n < 3:
        raise IOError(f"fewer than 3 frames in {path}")
    return {"fps": fps, "step": step, "n": n, "res": np.array(res), "hist": np.array(hist),
            "accel": np.array(accel), "tones": np.array(tones)}


def find_cuts(res, hist):
    """Frame indices (at the scanned rate) that start a new picture. Dissolves and wipes are not cuts."""
    cuts = []
    for k in range(1, len(res)):
        near = np.r_[res[max(1, k - 2):k], res[k + 1:k + 3]]
        if res[k] >= CUT_RES and hist[k] >= CUT_HIST and (near.size == 0 or res[k] > CUT_ISO * near.max()):
            cuts.append(k)
    return cuts


def masked_accel(accel, cuts):
    """Acceleration with every value that uses a flow across a cut set to NaN."""
    a = accel.copy()
    for c in cuts:
        a[max(0, c - 1):c + 1] = np.nan
    return a


def _tone(t):
    p2, p98 = float(np.median(t[:, 0])), float(np.median(t[:, 1]))
    clipped = float(t[:, 2].mean() + t[:, 3].mean())
    prod, post = BARS["production"], BARS["postable"]
    return {"p2": round(p2, 1), "p98": round(p98, 1), "clipped": round(clipped, 5),
            "i1_production": bool(p2 >= prod["p2"] and p98 <= prod["p98"] and clipped <= prod["clipped"]),
            "i1_postable": bool(p2 >= post["p2"] and p98 <= post["p98"])}


def _m1(a):
    a = a[~np.isnan(a)]
    if a.size < MIN_ACCEL:
        return {"m1_p95": None, "m1_warn": False, "worst_accel": None}
    p95 = float(np.percentile(a, 95))
    return {"m1_p95": round(p95, 3), "m1_warn": bool(p95 > M1_WARN), "worst_accel": round(float(a.max()), 3)}


def _worst_window(a, size):
    """(p95, start index) of the worst sliding window of `size` frames in one shot; a shorter shot is one window."""
    best = (None, None)
    for k in range(max(1, len(a) - size + 1)):
        w = a[k:k + size]
        w = w[~np.isnan(w)]
        if w.size < MIN_ACCEL:
            continue
        p95 = float(np.percentile(w, 95))
        if best[0] is None or p95 > best[0]:
            best = (p95, k)
    return best


def analyze(path):
    """{"fps", "rate", "frames", "cuts": [s], "shots": [...], "film": {...}, "warnings": [str]}"""
    s = scan(path)
    rate = s["fps"] / s["step"]
    cuts = find_cuts(s["res"], s["hist"])
    a = masked_accel(s["accel"], cuts)
    edges = [0] + cuts + [s["n"]]
    shots, warnings = [], []
    for num, (b, e) in enumerate(zip(edges, edges[1:]), 1):
        shot = {"shot": num, "t0": round(b / rate, 3), "t1": round(e / rate, 3), "frames": e - b}
        shot.update(_m1(a[b:e]))
        worst, k = _worst_window(a[b:e], round(M1_WINDOW_S * rate))
        shot["m1_window_p95"] = None if worst is None else round(worst, 3)
        shot["m1_window_t0"] = None if worst is None else round((b + k) / rate, 3)
        over = worst is not None and worst > M1_WARN
        shot["m1_warn"] = shot["m1_warn"] or over
        shot.update(_tone(s["tones"][b:e]))
        shots.append(shot)
        where = f"shot {num} ({shot['t0']:.2f}-{shot['t1']:.2f} s)"
        if shot["m1_warn"]:
            warnings.append(f"M1 {where}: flow acceleration p95 {shot['m1_p95']:.2f} whole shot, "
                            f"{shot['m1_window_p95']:.2f} worst {M1_WINDOW_S} s window (from {shot['m1_window_t0']:.2f} s), "
                            f"bar {M1_WARN}")
        if not shot["i1_production"]:
            warnings.append(f"I1 {where}: p2 {shot['p2']} p98 {shot['p98']} clipped {shot['clipped']:.2%} fails Production"
                            + ("" if shot["i1_postable"] else " and Postable"))
    film = _m1(a)
    top = max((x for x in shots if x["m1_window_p95"] is not None), key=lambda x: x["m1_window_p95"], default={})
    film["m1_window_p95"], film["m1_window_t0"] = top.get("m1_window_p95"), top.get("m1_window_t0")
    film["m1_warn"] = film["m1_warn"] or any(x["m1_warn"] for x in shots)
    film.update(_tone(s["tones"]))
    return {"video": str(path), "fps": s["fps"], "rate": rate, "frames": s["n"],
            "cuts": [round(c / rate, 3) for c in cuts], "shots": shots, "film": film, "warnings": warnings}


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: python tools/autoreview/gradechecks.py <mp4>")
    try:
        r = analyze(sys.argv[1])
    except (IOError, cv2.error) as err:
        print(f"ERROR: {err}", file=sys.stderr)
        sys.exit(2)
    print(f"{r['video']}: {r['frames']} frames at {r['rate']:.2f} fps, {len(r['cuts'])} cuts, {len(r['shots'])} shots")
    print(" shot      t0      t1  M1 p95   max  2s p95    from     p2    p98 clipped  I1")
    for x in r["shots"] + [dict(r["film"], shot="film", t0=0, t1=r["frames"] / r["rate"])]:
        m = "   n/a   n/a" if x["m1_p95"] is None else f"{x['m1_p95']:6.2f} {x['worst_accel']:5.2f}"
        m += "     n/a     n/a" if x["m1_window_p95"] is None else f"  {x['m1_window_p95']:6.2f} {x['m1_window_t0']:7.2f}"
        grade = "production" if x["i1_production"] else "postable" if x["i1_postable"] else "FAIL"
        print(f"{x['shot']!s:>5} {x['t0']:7.2f} {x['t1']:7.2f}  {m}  {x['p2']:5.1f}  {x['p98']:5.1f}  {x['clipped']:6.2%}  {grade}")
    for w in r["warnings"]:
        print("WARN", w)
    print(f"{len(r['warnings'])} warnings (warn only)")


if __name__ == "__main__":
    main()
