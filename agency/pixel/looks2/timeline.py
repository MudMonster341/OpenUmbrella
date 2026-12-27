"""timeline.py - the one 5 s performance shared by all four look options (so only the look differs).
Poses are held on 5 frames at 60 fps (12 poses/s, "on 2s" of a 24 fps film); breathing is continuous (colour shift, not silhouette).
state(t) -> dict. Also dumps timeline.json (one entry per frame) for the three.js option."""
import json, math
from pathlib import Path

FPS = 60
DUR = 5.0
NF = int(FPS * DUR)
POSE = 12.0   # poses per second


def ease(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def pose_index(t):
    return int(math.floor(t * POSE + 1e-6))


# hop poses k = 0..10 (pose index 18..28): (sy, tilt deg, expr)
HOP_SY = [1.00, 1.10, 1.20, 1.18, 1.14, 1.08, 1.04, 1.00, 0.97, 0.97, 1.00]
HOP_TILT = [-4, 6, 12, 12, 9, 5, 0, -4, -7, -8, -6]
LAND = {29: (0.68, 0.0), 30: (0.78, 0.0), 31: (1.08, 3.0), 32: (0.95, 0.0), 33: (1.03, 0.0), 34: (1.0, 0.0)}


def state(t):
    n = pose_index(t)
    s = dict(t=t, n=n, p=0.0, arc=0.0, sy=1.0, tilt=0.0, air=False, smear=False, turn=0.7, gx=1, gy=0, closed=False,
             half=False, expr="determined", land=False, hopk=-1, breath=math.sin(2 * math.pi * t / 2.6))
    if n < 12:                                   # crouched idle, eyeing the rock
        s.update(sy=0.86, tilt=-2.0)
    elif n < 18:                                 # anticipation: sink, lean back
        sy = {12: 0.84, 13: 0.82, 14: 0.77, 15: 0.74, 16: 0.72, 17: 0.72}[n]
        s.update(sy=sy, tilt=-5.0, gx=1)
    elif n < 29:                                 # the hop
        k = n - 18
        p = k / 10.0
        s.update(p=p, arc=4 * p * (1 - p) * 2.4, sy=HOP_SY[k], tilt=HOP_TILT[k], air=(0 < k < 10), hopk=k,
                 smear=(k == 2), expr="shocked" if 2 <= k <= 6 else "determined", gx=1)
    elif n < 35:
        sy, tilt = LAND[n]
        s.update(p=1.0, sy=sy, tilt=tilt, land=True, expr="impact" if n <= 30 else "happy", gx=1)
    else:
        s.update(p=1.0, land=True, sy=1.0, tilt=0.0, expr="happy")
        if n >= 44:                              # look toward the camera
            s["turn"] = {44: 0.5, 45: 0.5, 46: 0.25, 47: 0.25}.get(n, 0.0)
            s["gx"] = 1 if n < 46 else (0 if n >= 46 else 1)
            s["tilt"] = -4.0 if 48 <= n < 54 else 0.0
        else:
            s["turn"] = 0.7
    if n >= 35:
        s["gx"] = 1 if n < 46 else 0
        s["gy"] = 0
    if n in (40, 41) or n == 56:
        s["closed"] = True
    if n in (39, 42, 55, 57):
        s["half"] = True
    if n >= 29 and n <= 30:
        s["closed"] = False
    s["sx"] = 1.0 / math.sqrt(max(0.5, s["sy"]))
    s["orbit"] = ease((t - 1.1) / 2.2)          # camera orbit progress 0..1 (L3/L4 only)
    s["turn_ang"] = s["turn"]
    return s


def dump(path):
    Path(path).write_text(json.dumps([state(i / FPS) for i in range(NF)]), encoding="utf-8")


if __name__ == "__main__":
    dump(Path(__file__).with_name("timeline.json"))
    print("ok", NF)
