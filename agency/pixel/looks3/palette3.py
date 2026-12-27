"""palette3.py - the one palette of look test 3 (M1, M2, M3). The look-test-2 palette plus hue-shifted ramps and, for every lit tone that can
fall in shadow, a SHADOW version made by one rule: darker (x0.70), hue turned toward violet (-42 deg), saturation x0.92+0.06. So a cast
shadow is never grey or black, it is the surface colour's own cooler, deeper twin. Exported to palette3.json for the three.js option."""
import colorsys, json, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks2"))
from palette2 import P as P2, hexc  # noqa: E402

EXTRA = {
    # near sand, lit -> shaded (warm, sun-side first); far sand is paler and cooler
    "sa0": "#f2b57a", "sa1": "#c8825a", "sa2": "#8c5650", "sa3": "#583844",
    "fs0": "#e0a47c", "fs1": "#b87a68", "fs2": "#946068",
    # golden hour: sky, clouds, haze, sun, sea, foam, foreground (warm-dark sand and silhouetted rock)
    "dsk0": "#1c2a5e", "dsk1": "#3b3f80", "dsk2": "#7c5a94", "dsk3": "#c8708c", "dsk4": "#f09870", "dsk5": "#ffd08a",
    "dcl0": "#ffd19a", "dcl1": "#b9789a", "dch0": "#8a6a96", "dch1": "#5e5486", "dhz1": "#58507e", "dhz2": "#7c6590",
    "dsun0": "#fff3c0", "dsun1": "#ffd27a", "dgl0": "#c6a0a8", "dgl1": "#ffe0a8", "foam": "#ffe9c4",
    "ds0": "#2c8c8e", "ds1": "#2a7490", "ds2": "#24587e", "ds3": "#274a78", "ds4": "#3c5486", "ds5": "#7a6a94", "ds6": "#d49a84", "dstr": "#5f8fb0", "dcrest": "#d9a890",
    "fg0": "#7a4a3c", "fg1": "#5a3632", "fg2": "#40262a", "fg3": "#2c1b20", "fg4": "#1d1218",
    "fgr0": "#1d1620", "fgr1": "#2a2030", "fgr2": "#3a2c3c", "fgr3": "#52404a", "fgrim": "#d89a60",
    # kettle (copper): cool deep shade, shade, mid, light, warm rim, specular
    "k0": "#3a1c22", "k1": "#a8472a", "k2": "#e2702c", "k3": "#ffa040", "k4": "#ffd070", "krim": "#ffe9a8", "kspec": "#fff7df",
    "kfill": "#8a3a34",            # cool fill on the side away from the sun
    "kout": "#2a1424", "kout2": "#5a2a22",
    # stone: cool deep shade -> warm lit
    "r0": "#3a3550", "r1": "#554e68", "r2": "#716982", "r3": "#968a98", "r4": "#c0a898", "rrim": "#f6c88a", "rfill": "#5a5c86",
    # foreground grass: dark framing layer with a warm rim
    "gr0": "#16342f", "gr1": "#23503c", "gr2": "#3b8745", "gr3": "#86c85a", "grrim": "#d6ef82",
    # dust, spray
    "d0": "#fcf2d6", "d1": "#e9cfa2", "d2": "#c9a38a",
    "w0": "#d8c4a8", "w1": "#b3a094",    # stone dust
}
P = {k: tuple(v) for k, v in P2.items()}
P.update({k: hexc(v) for k, v in EXTRA.items()})

P.update({"wet0": hexc("#4a3238"), "wet1": hexc("#6b4a48"), "wet2": hexc("#936a58"), "wetref": hexc("#d9a080")})

# lit tones that get a shadow twin (name -> twin name)
LIT = ["sa0", "sa1", "sa2", "sa3", "fs0", "fs1", "fs2", "cream", "sand3", "sand2", "sand1", "wet0", "wet1", "wet2", "wetref", "r0", "r1", "r2", "r3", "r4",
       "st0", "st1", "st2", "st3", "st4", "d0", "d1", "d2", "w0", "w1", "pink", "coral1", "coral0", "orange", "yellow", "earth2", "earth3", "earth4",
       "green1", "green2", "sg1", "sg2", "white", "k2", "k3", "gr2", "gr3", "lime"]


def shadow_of(c):
    h, s, v = colorsys.rgb_to_hsv(*(x / 255 for x in c))
    h = (h - 42 / 360.0) % 1.0
    s = min(1.0, s * 0.92 + 0.06)
    v = v * 0.70
    return tuple(int(round(x * 255)) for x in colorsys.hsv_to_rgb(h, s, v))


SH = {}
for n in LIT:
    nm = n + "_s"
    P[nm] = shadow_of(P[n])
    SH[n] = nm

P.update({"r0_s": hexc("#3a3750"), "r1_s": hexc("#4a4660"), "r2_s": hexc("#625d72"), "r3_s": hexc("#82788a"), "r4_s": hexc("#a89aa0")})   # stone shadows stay dark cool stone, never near-black

# deepest twin (contact / ambient occlusion) and a half-way twin (a shadow that has lifted off the ground) for the ground and stone tones
import colorsys as _cs
GROUND = ["r2", "r3", "r4", "sa0", "sa1", "sa2", "sa3", "fs0", "fs1", "fs2", "wet0", "wet1", "wet2", "st1", "st2", "st3", "st4", "cream", "sand3", "sand2", "sand1"]
for n in GROUND:
    P[n + "_ss"] = shadow_of(shadow_of(P[n]))
    P[n + "_m"] = tuple(int(round((a_ + b_) / 2)) for a_, b_ in zip(P[n], P[n + "_s"]))

# foreground frame: sand tone -> warm-dark sand tone (two depths): the band stays sand (texture kept), only darker and warmer
FG1 = {"sa0": "fg0", "sa1": "fg1", "sa2": "fg2", "sa3": "fg3", "fs0": "fg1", "fs1": "fg2", "fs2": "fg3"}
FG2 = {"sa0": "fg2", "sa1": "fg3", "sa2": "fg4", "sa3": "fg4", "fs0": "fg3", "fs1": "fg4", "fs2": "fg4"}

NAMES = sorted(P)
LIST = [P[k] for k in NAMES]
INDEX = {n: i for i, n in enumerate(NAMES)}


def export():
    (HERE / "palette3.json").write_text(json.dumps({"names": NAMES, "rgb": [list(c) for c in LIST], "shadow": SH}), encoding="utf-8")


if __name__ == "__main__":
    export()
    print(len(P), "colours")
