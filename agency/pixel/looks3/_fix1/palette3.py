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
    "sa0": "#f8e9c2", "sa1": "#efcb92", "sa2": "#d8a676", "sa3": "#b87f5e",
    "fs0": "#f3ecd2", "fs1": "#e6d8b6", "fs2": "#d3c3a4",
    # kettle (copper): cool deep shade, shade, mid, light, warm rim, specular
    "k0": "#3a1c22", "k1": "#7c3228", "k2": "#b8602e", "k3": "#ec9a4a", "k4": "#ffcf80", "krim": "#ffe9a8", "kspec": "#fff7df",
    "kfill": "#6a2e30",            # cool fill on the side away from the sun
    "kout": "#2a1424", "kout2": "#5a2a22",
    # stone: cool deep shade -> warm lit
    "r0": "#45415a", "r1": "#5f5b74", "r2": "#7d7688", "r3": "#a2989e", "r4": "#cdbfb2", "rrim": "#eed8b8", "rfill": "#66698e",
    # foreground grass: dark framing layer with a warm rim
    "gr0": "#16342f", "gr1": "#23503c", "gr2": "#3b8745", "gr3": "#86c85a", "grrim": "#d6ef82",
    # dust, spray
    "d0": "#fcf2d6", "d1": "#e9cfa2", "d2": "#c9a38a",
    "w0": "#d8c4a8", "w1": "#b3a094",    # stone dust
}
P = {k: tuple(v) for k, v in P2.items()}
P.update({k: hexc(v) for k, v in EXTRA.items()})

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

NAMES = sorted(P)
LIST = [P[k] for k in NAMES]
INDEX = {n: i for i, n in enumerate(NAMES)}


def export():
    (HERE / "palette3.json").write_text(json.dumps({"names": NAMES, "rgb": [list(c) for c in LIST], "shadow": SH}), encoding="utf-8")


if __name__ == "__main__":
    export()
    print(len(P), "colours")
