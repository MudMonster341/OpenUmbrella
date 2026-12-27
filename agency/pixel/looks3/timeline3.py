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


ANTIC = {90: (0.64, -7.0), 91: (0.76, -6.4), 92: (0.88, -5.6), 93: (1.00, -4.8), 94: (1.05, -4.5), 95: (1.09, -4.3), 96: (1.13, -4.1)}     # fix6: the crouch-to-stretch is spread over 4 frames (was one: top edge 80 px)
HOP_SY = [1.00, 1.10, 1.20, 1.18, 1.14, 1.08, 1.04, 1.00, 0.97, 0.97]
HOP_TILT = [-4, 6, 12, 12, 9, 5, 0, -4, -7, -8]
LAND = {28: (0.68, 0.0), 29: (0.78, 0.0), 30: (1.08, 3.0), 31: (0.95, 0.0), 32: (1.03, 0.0), 33: (1.0, 0.0)}


# fix5: the take-off is sampled finer. The rise from the sand used to jump 56 art px in one 5-frame step (the take-off was never seen); the hop now runs from frame HOP0 (the
# frame the feet leave the sand) to CONTACT, and from HOP0 to FINE_END the sample times are chosen greedily so that no step moves the kettle more than STEP_PX art px.
HOP0, FINE_END, STEP_PX, PX_PER_UNIT = 93, 140, 12.0, 66.0      # fix6: the fine sampling runs to the contact (the fall used to move 32 px in one 5-frame step)


H_LAG = 0.17


def _hop_y(u):
    uu = u ** 0.9                                    # fix6: the rise is a little quicker than the fall, so the base is above the rock's top rim by f98 (it was drawn over the rock's front face f98-100)
    return u * 0.805 + 4 * uu * (1 - uu) * 2.4 * 0.86


def _sample_map():
    m, f = {}, HOP0
    while f < CONTACT:
        if f < FINE_END:
            g = f + 1
            for h in range(f + 1, min(f + 5, CONTACT) + 1):
                if abs(_hop_y((h - HOP0) / (CONTACT - HOP0)) - _hop_y((f - HOP0) / (CONTACT - HOP0))) * PX_PER_UNIT <= STEP_PX:
                    g = h
            hold = g - f
        else:
            hold = min(5, CONTACT - f)
        for q in range(f, f + hold):
            m[q] = f
        f += hold
    return m


SAMPLE = _sample_map()


def state_raw(t):
    n = pose_index(t)
    s = dict(t=t, n=n, p=0.0, arc=0.0, sy=1.0, tilt=0.0, air=False, smear=False, turn=0.7, gx=1, gy=0, closed=False,
             half=False, expr="neutral", land=False, hopk=-1, breath=math.sin(2 * math.pi * t / 2.6))
    if n < 12:                                   # frame 1 already moves: a breathing crouch with a weight shift and a glance
        # a clearly visible idle from frame 1: a deep breath (squash 0.86 -> 0.78 -> 0.90), a weight shift, a glance to the camera and back, a blink
        s.update(sy=[0.84, 0.80, 0.77, 0.79, 0.86, 0.91, 0.90, 0.84, 0.78, 0.75, 0.74, 0.72][n], tilt=[-3, -6, -8, -5, 0, 4, 3, -2, -6, -8, -8, -6][n],
                 turn=[0.7, 0.55, 0.3, 0.1, 0.1, 0.3, 0.55, 0.7, 0.7, 0.7, 0.7, 0.7][n], gx=[1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1][n], closed=(n == 4), half=(n in (3, 5)))
    elif n < 18:
        sy = {12: 0.84, 13: 0.82, 14: 0.77, 15: 0.74, 16: 0.72, 17: 0.72}[n]
        s.update(sy=sy, tilt=-5.0)
    elif n < 28:                                  # the hop: poses 18..27 (k = 0..9), contact is pose 28
        f = int(round(t * FPS))
        if f < HOP0:                               # still on the sand: the deep load (anticipation squash), then a pop up to a stretch with the feet down
            sy, tilt = ANTIC.get(f, (0.64, -7.0))
            s.update(p=0.0, arc=0.0, sy=sy, tilt=tilt, air=False, hopk=0, smear=False, expr="determined")
        else:
            u = (SAMPLE.get(f, f) - HOP0) / float(CONTACT - HOP0)
            k = min(9, int(u * 10 + 1e-9))
            y = _hop_y(u)
            p = min(1.0, max(0.0, (u - H_LAG) / (1.0 - H_LAG)))      # fix6: the kettle rises almost straight up first, so its base is clear of the rock's front before it travels
            arc = (y - p * 0.805) / 0.86
            sy = max(HOP_SY[k], 1.16 if u < 0.12 else 0.0)
            tl_ = HOP_TILT[k]
            if f in ANTIC:
                sy, tl_ = ANTIC[f]
            s.update(p=p, arc=arc, sy=sy, tilt=tl_, air=True, hopk=k, smear=(k == 2), expr="shocked" if 2 <= k <= 6 else "determined")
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
    if n in (39, 42, 55, 57):
        s["half"] = True
    if n in (4, 40, 41, 56):
        s["closed"] = True
    if 28 <= n <= 29:
        s["closed"] = s["half"] = False
    s["sx"] = 1.0 / math.sqrt(max(0.5, s["sy"]))
    s["orbit"] = ease((t - 1.1) / 2.2)
    s["frame"] = int(round(t * FPS))
    return s


RAMP_WIN = (86, 156)


def _est_step(a, b):
    return 100.0 * abs(a["sy"] - b["sy"]) + 2.2 * abs(a["tilt"] - b["tilt"])        # rough top-edge step in art px


def state(t):
    """fix6: state_raw with in-betweens. Every pose change in 86..156 (except the landing impact) whose estimated edge step is over ~14 px is spread over up to 4 frames (linear from the
    last value of the old pose to the first of the new one); an expression change gets one 'neutral' frame, so no step moves an edge more than ~24 px."""
    f = int(round(t * FPS)); s = _fin(state_raw(t))
    if f < RAMP_WIN[0] or f > RAMP_WIN[1] + 4:
        return s
    for b in range(max(RAMP_WIN[0], f - 4), min(RAMP_WIN[1], f) + 1):
        if b == CONTACT or b - 1 < 0:
            continue
        a0, b0 = _fin(state_raw((b - 1) / FPS)), _fin(state_raw(b / FPS))
        est = _est_step(a0, b0)
        m = 0 if est <= 14 else min(6, int(math.ceil(est / 8.0)))
        if 0 <= f - b < m and not (90 <= b <= 97):
            w = (f - b + 1) / float(m + 1)
            for k in ("sy", "tilt", "sx"):
                s[k] = a0[k] + (b0[k] - a0[k]) * w
    # one neutral frame between two different expressions (a pop of the face otherwise), never into the impact frame
    if f > 0 and f != CONTACT:
        e0 = state_raw((f - 1) / FPS)["expr"]
        if e0 != s["expr"] and RAMP_WIN[0] <= f <= RAMP_WIN[1] and s["expr"] != "impact":
            s["expr"] = "neutral"
    return s


def _fin(s):
    if s["smear"]:                                   # the smear frames (k == 2): the JS used to apply sx 0.80, sy 1.38 itself; now they are plain scale values so they can be blended
        s["sy"], s["sx"], s["smear"] = 1.38, 0.80, False
    return s


def all_states():
    return [state(i / FPS) for i in range(NF)]


if __name__ == "__main__":
    st = all_states()
    print([ (i, s["sy"], s["expr"]) for i, s in enumerate(st) if i in (139, 140, 141, 144, 145)])
