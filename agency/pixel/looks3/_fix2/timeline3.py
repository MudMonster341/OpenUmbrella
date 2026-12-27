"""timeline3.py - the 5 s performance of look test 3: the same hop as look test 2 (poses on 5 frames at 60 fps, same take-off, same turn,
same blink), with ONE change the critic asked for: the squash lands ON the contact frame. Contact is frame 140 (pose 28, t = 2.333 s);
look test 2 touched down on 140 and only squashed on 145. Sound cues of beach_hop_5s.wav: take-off 1.55 s, contact 2.33 s, blink 3.30 s, turn 4.00 s."""
import json, math
from pathlib import Path

FPS, DUR = 60, 5.0
NF = int(FPS * DUR)
POSE = 12.0
CONTACT = 140                # frame of first contact = first squash frame
TAKEOFF = 93                 # dust and swish (sound cue 1.55 s)


def ease(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def pose_index(t):
    return int(math.floor(t * POSE + 1e-6))


HOP_SY = [1.00, 1.10, 1.20, 1.18, 1.14, 1.08, 1.04, 1.00, 0.97, 0.97]
HOP_TILT = [-4, 6, 12, 12, 9, 5, 0, -4, -7, -8]
LAND = {28: (0.68, 0.0), 29: (0.78, 0.0), 30: (1.08, 3.0), 31: (0.95, 0.0), 32: (1.03, 0.0), 33: (1.0, 0.0)}


def state(t):
    n = pose_index(t)
    s = dict(t=t, n=n, p=0.0, arc=0.0, sy=1.0, tilt=0.0, air=False, smear=False, turn=0.7, gx=1, gy=0, closed=False,
             half=False, expr="determined", land=False, hopk=-1, breath=math.sin(2 * math.pi * t / 2.6))
    if n < 12:                                   # frame 1 already moves: a breathing crouch with a weight shift and a glance
        # a clearly visible idle from frame 1: a deep breath (squash 0.86 -> 0.78 -> 0.90), a weight shift, a glance to the camera and back, a blink
        s.update(sy=[0.84, 0.80, 0.77, 0.79, 0.86, 0.91, 0.90, 0.84, 0.78, 0.75, 0.74, 0.72][n], tilt=[-3, -6, -8, -5, 0, 4, 3, -2, -6, -8, -8, -6][n],
                 turn=[0.7, 0.55, 0.3, 0.1, 0.1, 0.3, 0.55, 0.7, 0.7, 0.7, 0.7, 0.7][n], gx=[1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1][n], closed=(n == 4))
    elif n < 18:
        sy = {12: 0.84, 13: 0.82, 14: 0.77, 15: 0.74, 16: 0.72, 17: 0.72}[n]
        s.update(sy=sy, tilt=-5.0)
    elif n < 28:                                  # the hop: poses 18..27 (k = 0..9), contact is pose 28
        k = n - 18
        p = k / 10.0
        s.update(p=p, arc=4 * p * (1 - p) * 2.4, sy=HOP_SY[k], tilt=HOP_TILT[k], air=(0 < k), hopk=k, smear=(k == 2),
                 expr="shocked" if 2 <= k <= 6 else "determined")
    elif n < 34:
        sy, tilt = LAND[n]
        s.update(p=1.0, sy=sy, tilt=tilt, land=True, expr="impact" if n <= 29 else "happy")
    else:
        s.update(p=1.0, land=True, sy=1.0, tilt=0.0, expr="happy")
        if n >= 44:
            s["turn"] = {44: 0.5, 45: 0.5, 46: 0.25, 47: 0.25}.get(n, 0.0)
            s["tilt"] = -4.0 if 48 <= n < 54 else 0.0
        else:
            s["turn"] = 0.7
    if n >= 12:
        s["gx"] = 1 if n < 46 else 0
    if n in (4, 40, 41, 56):
        s["closed"] = True
    if 28 <= n <= 29:
        s["closed"] = s["half"] = False
    s["sx"] = 1.0 / math.sqrt(max(0.5, s["sy"]))
    s["orbit"] = ease((t - 1.1) / 2.2)
    s["frame"] = int(round(t * FPS))
    return s


def all_states():
    return [state(i / FPS) for i in range(NF)]


if __name__ == "__main__":
    st = all_states()
    print([ (i, s["sy"], s["expr"]) for i, s in enumerate(st) if i in (139, 140, 141, 144, 145)])
