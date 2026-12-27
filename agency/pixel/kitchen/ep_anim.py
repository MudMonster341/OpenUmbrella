"""ep_anim.py - the choreography of a kitchen-set episode, as a pure function of the frame number: which camera, the lead's pose (hops, squash, lid rattle), the pad (wet, sag, tongue),
the mug, the face, and which 2D effects are live. Round 2: the motion that carries the story (the hop, the spit recoil, the panic shiver, the page fall, the whistle jitter) is drawn
on ONE frame (every frame a new pose); slow things (the sag, the wet) step every 3 frames. Timings and every story word come from the episode's private beats file
(films/universe/<slug>/beats.json); this file names the cast by role only (lead, pad, mug) and holds no story text."""
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "looks3"))
import facekit

FPS = 60
facekit.EXPR.setdefault("panic", dict(facekit.EXPR["surprised"], iris=0.40, brow=(8, 0.0, 1.8), mouth="flat"))   # r2: wide eyes with white showing, small pupils, raised brows; the mouth is replaced by a wavy one in ep_scene
HOP_DY = 36.0                      # art px (camera A units) the lead must rise for the knob to reach the pad's tear tongue
FACE_BW = {"A": 56, "B": 100, "K": 100}   # the face kit's body width per camera: fixed, so the face does not flicker with the squash (B and K: the body is ~105 px wide)


def lerp_pts(t, pts):
    if t <= pts[0][0]:
        return pts[0][1]
    for (t0, v0), (t1, v1) in zip(pts, pts[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * (t - t0) / (t1 - t0)
    return pts[-1][1]


def stepped(f, k):
    return (f // k) * k


_FB = {}


def face_box(bw):
    """union of every expression's pixels, relative to the face centre, grown by 3 px: the box inside which the body must be in ONE tone (stable, so the tone never flickers)"""
    if bw not in _FB:
        x0 = y0 = 999; x1 = y1 = -999
        for e in facekit.EXPR:
            for gx in (-1, 0, 1):
                for (dx, dy, c, l) in facekit.make(bw, e, gx, 0.0)["px"]:
                    x0 = min(x0, dx); x1 = max(x1, dx); y0 = min(y0, dy - 3 if l.startswith("pup") else dy); y1 = max(y1, dy)
        _FB[bw] = [x0 - 3, x1 + 3, y0 - 3, y1 + 3]
    return _FB[bw]


class Ep:
    def __init__(self, beats_path):
        self.B = json.loads(open(beats_path, encoding="utf-8").read())
        self.c = self.B["cues"]
        self.dur = self.B["dur"]; self.nf = int(round(self.dur * FPS))

    # ------------------------------------------------------------------ simple lookups
    def cam(self, t):
        cur = self.B["cams"][0][1]
        for t0, n in self.B["cams"]:
            if t >= t0 - 1e-9: cur = n
        return cur

    def shots(self):
        cs = self.B["cams"]
        return [(t0, (cs[i + 1][0] if i + 1 < len(cs) else self.dur), n) for i, (t0, n) in enumerate(cs)]

    def ox(self, t):
        cur = self.B["ox"][0][1]
        for t0, v in self.B["ox"]:
            if t >= t0 - 1e-9: cur = v
        return cur

    def chip(self, t):
        v = self.B["chip0"]
        for e in self.B["chip"]:
            if t >= e["t"] - 1e-9: v = e["v"]
        return v

    def caption(self, t):
        for i, cp in enumerate(self.B["captions"]):
            if cp["t0"] - 1e-9 <= t < cp["t1"] - 1e-9: return i, cp["lines"]
        return None, None

    def endcard(self, t):
        return t >= self.B["cams"][-1][0] - 1e-9

    # ------------------------------------------------------------------ the lead
    def rattle_level(self, t):
        c = self.c
        if t < c["look_pad_until"]: return 1
        if t < c["heat_on"]: return 0
        if t < c["lid_press"]: return 2
        if t < c["press_end"]: return 0
        if t < c["panic"]: return 2
        if t < c["tear1"]: return 3
        if t < c["plead"][0]: return 1
        if t < 27.6: return 0
        return 1                                                       # end card: frame 0's pose

    def lead(self, f):
        t = f / FPS; c = self.c
        L = dict(dx=0.0, dy=0.0, sx=1.0, sy=1.0, rz=0.0, lid=0.0, lrz=0.0, cap=0.0)
        end = self.endcard(t)
        lvl = self.rattle_level(t); p = [0, 14, 8, 4][lvl]
        g = f - int(round(self.B["cams"][-1][0] * FPS)) if end else f
        if p:
            i = (g // p) % 4; amp = 2.0 if lvl == 3 else 1.0
            L["lid"] = [0, amp, 0, amp][i]; L["lrz"] = [0, 1.0, 0, -1.0][i]
        fp = int(round(c["lid_pop"] * FPS))
        if fp <= f < fp + 18 and not end:
            L["lid"] = [7, 7, 7, 7, 4, 4, 4, 4, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1][f - fp]; L["sy"] = 1.03 if f - fp < 4 else 1.0
        # heating hum: a tremble of the whole body from the moment the base goes red until the lid is pressed (every frame)
        if c["heat_on"] <= t < c["lid_press"]:
            L["rz"] = [0, 0.7, 0, -0.7][f % 4]
        # the whistle: a hard shake while it shrieks
        if c["whistle"][0] <= t < c["lid_press"]:
            L["rz"] = [0.9, -0.9][f % 2]; L["dx"] = [0.0, 1.0][(f // 2) % 2]
        # the lid press: anticipation, then held down (cheeks puffed), the whistle cap pinched
        if c["lid_press"] <= t < c["press_end"]:
            k = f - int(round(c["lid_press"] * FPS))
            L["sy"] = 0.90 if k < 4 else (0.94 if k < 12 else 0.95); L["sx"] = 1.04 if k < 4 else 1.02; L["lid"] = -1.5; L["cap"] = 2.5
            if 4 <= k < 10: L["lid"] = -3.0                                                  # the snap: the lid dips lower for 6 frames
        # strain: the swollen body, every 2 frames
        if c["panic"] <= t < c["tear1"]:
            k = (f // 2) % 4
            L["sy"] = [1.0, 1.03, 1.0, 1.045][k]; L["sx"] = [1.0, 0.985, 1.0, 0.98][k]; L["rz"] = [0.0, 0.6, 0.0, -0.6][(f // 3) % 4]
        # the spit: a recoil and a lean at each pulse, drawn on every frame
        for ts in c["spit"]:
            k = f - int(round(ts * FPS))
            if 0 <= k < 14:
                a = [0.55, 1.0, 1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.25, 0.2, 0.1, 0.05][k]
                L["sy"] = 1.0 + 0.075 * a; L["sx"] = 1.0 - 0.04 * a; L["rz"] = -2.2 * a; L["dx"] = -1.0 * a
        # the page lands on the lid
        k = f - int(round(c["land1"] * FPS))
        if 0 <= k < 12:
            a = [1.0, 1.0, 0.9, 0.8, 0.7, 0.55, 0.4, 0.3, 0.2, 0.12, 0.06, 0.0][k]
            L["lid"] = -2.0 * a; L["sy"] = 1.0 - 0.05 * a
        # the ritual hop: anticipation, stretch (24 frames, eased), a 6-frame apex hold while the tear happens, then a gravity fall (no step over 3 art px), a landing squash
        t_ant = c["hop"][0] - 0.30
        if t_ant <= t < c["hop"][0]:
            L["sy"] = 0.94 if t < c["hop"][0] - 0.15 else 0.86; L["sx"] = 1.04 if t < c["hop"][0] - 0.15 else 1.09
        if c["hop"][0] <= t < c["hop"][1]:
            k = f - int(round(c["hop"][0] * FPS)); u = (k + 1) / float(int(round((c["hop"][1] - c["hop"][0]) * FPS)) + 1)
            L["dy"] = round(HOP_DY * (1 - (1 - min(1.0, u)) ** 1.25), 1); r = min(1.0, (k + 1) / 5.0)
            L["sy"] = 0.86 + (1.10 - 0.86) * r; L["sx"] = 1.09 + (0.95 - 1.09) * r
        if c["hop"][1] <= t < c["rip"][1]:
            L["dy"] = HOP_DY; L["sy"] = 1.10; L["sx"] = 0.95
        if c["rip"][1] <= t < c["land2"]:
            tt = (f - int(round(c["rip"][1] * FPS)) + 1) / FPS; T = c["land2"] - c["rip"][1]
            L["dy"] = round(max(0.0, HOP_DY * (1 - (tt / T) ** 1.25)), 1); L["sy"] = 1.06; L["sx"] = 0.97
        k = f - int(round(c["land2"] * FPS))
        if 0 <= k < 14:
            sy = [0.96, 0.91, 0.86, 0.84, 0.86, 0.89, 0.92, 0.95, 0.97, 0.98, 0.99, 1.0, 1.0, 1.0][k]; L["sy"] = sy; L["sx"] = 1.0 + (1.0 - sy) * 0.62
        return L

    # ------------------------------------------------------------------ the pad
    def pad(self, f):
        t = f / FPS; c = self.c; q = stepped(f, 3) / FPS
        P = dict(wet=0, sag=0.0, pinch=0.0, lift=0.0, tdy=0.0, trz=0.0, tsy=1.0, rise=self.B["chip0"] - self.chip(t))
        if t < c["tear1"]:
            wet = 0
            if t >= c["wet1"]: wet = 1
            if t >= c["wet2"]: wet = 2
            if t >= c["wet3"]: wet = 3
            sag = lerp_pts(q, [(c["sag1"] - 0.01, 0), (c["sag1"], 1), (c["sag2"], 2), (13.0, 3), (c["wet3"], 4), (15.5, 5), (c["sag_end"], 6.5)])
            P.update(wet=wet, sag=round(sag * 2) / 2, pinch=0.02 * sag, lift=0.45 * sag)
            if t >= c["droop"]: P.update(trz=12.0, tsy=0.86, tdy=1.0)
            if t >= c["wet3"]: P.update(trz=22.0, tsy=0.72, tdy=2.0)
        if c["hop"][1] - 0.05 <= t < c["rip"][0] + 0.0:
            P.update(tsy=1.45, tdy=0.0)
        if c["rip"][0] <= t < c["rip"][1]:
            P.update(tsy=1.45)
        return P

    def mug(self, f):
        t = f / FPS; c = self.c
        lv = sum(1 for ts in c["spit"] if t >= ts + 0.36)
        dx = 0
        if c["whistle"][0] + 0.2 <= t < c["lid_press"] + 0.1: dx = [0, 1][(f // 2) % 2]
        return dict(level=lv, dx=dx)

    def glow(self, t):
        hot = t >= self.c["heat_on"] and t < self.c["tear1"]
        return dict(f=2, l=((2 if int(t * 6) % 2 == 0 else 1) if hot else 1), c=2)

    # ------------------------------------------------------------------ the face: (expression, gaze x, gaze y, blink 0/1, cheeks puffed)
    def face(self, f):
        t = f / FPS; c = self.c
        e, gx, gy = "neutral", 0, 0
        for (t0, ee, gxx, gyy) in self.B["face"]:
            if t >= t0 - 1e-9: e, gx, gy = ee, gxx, gyy
        cheeks = c["lid_press"] + 0.12 <= t < c["press_end"]
        if cheeks: e = "determined"
        blink = 0
        if e in ("neutral", "determined", "sad") and any(int(round(tb * FPS)) <= f < int(round(tb * FPS)) + 4 for tb in self.B.get("blinks", [])):
            blink = 1
        return dict(expr=e, gx=gx, gy=gy, blink=blink, cheeks=cheeks)

    # ------------------------------------------------------------------ one frame's 3D job and the 2D effect state
    def job(self, f):
        t = f / FPS
        cam = self.cam(t)
        j = dict(cam=cam, ox=self.ox(t), glow=self.glow(t), steam=False, pk=0.5, lead=self.lead(f), pad=self.pad(f), mug=self.mug(f), t=float(int(t) % 2))
        if cam in FACE_BW: j["fbox"] = face_box(FACE_BW[cam])
        c = self.c
        if cam in ("B", "K") and c["whistle"][0] <= t < c["lid_press"]: j["acol"] = [0, 1][(f // 2) % 2]           # the whole frame shakes a pixel with the whistle
        return j

    def cues(self):
        """the sound/picture events in order: (time, kind). Used by the sound builder, the beat-timing JSON and the report."""
        c = self.c
        ev = [(c["lid_pop"], "lid_pop"), (c["heat_on"], "heat_on"), (c["whistle"][0], "whistle_on"), (c["lid_press"], "lid_press"), (c["whistle"][1], "whistle_off"),
              (c["jet"][0], "jet_on"), (c["droop"], "page_droops")]
        ev += [(ts, "spit") for ts in c["spit"]] + [(ts + 0.36, "mug_plop") for ts in c["spit"]]
        ev += [(c["perf"], "perforation_parts"), (c["tear1"], "tear_1"), (c["land1"], "page_lands_on_lid"), (c["glint"], "gold_glint"), (c["plead"][0], "reluctant_face"),
               (c["hop"][0], "hop_start"), (c["hop"][1], "knob_hooks_tongue"), (c["rip"][1], "tear_2_ritual"), (c["land2"], "landing"), (27.6, "end_card"), (c["comments_icon"], "comments_icon")]
        return sorted(ev)
