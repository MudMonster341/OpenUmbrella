"""palette2.py - the one palette shared by the four look-test options (L1..L4), so only the LOOK differs.
Built from the project palette (pixel_engine.PAL_HEX) plus a few depth tones for a daytime beach (sky ramp, haze, wet sand,
warm stone, sage grass). Exported to palette2.json for the three.js option."""
import json, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from pixel_engine import C  # noqa: E402


def hexc(s):
    s = s.lstrip("#")
    return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))


EXTRA = {
    # sky, dark -> light, then the warm horizon
    "sky0": "#2f86c4", "sky1": "#4aa3d8", "sky2": "#7cc4e4", "sky3": "#a8dcea", "sky4": "#cdeee8", "skyw": "#f6f0d6",
    # far things: lose saturation, gain lightness, lean toward the sky hue
    "haze0": "#7fa6c6", "haze1": "#9fbfd6", "haze2": "#bcd5e0",
    # sea: far pale -> deep -> shallow turquoise
    "seaf0": "#a9d8e6", "seaf1": "#86c6dd", "seaf2": "#55a9cf", "seam": "#2d82b4", "seashal": "#4fcfc4", "seashal2": "#9fe9d6",
    # wet sand
    "wet0": "#6e5446", "wet1": "#8f735e", "wet2": "#b09378", "wetref": "#c9d8d6",
    # warm grey stone
    "st0": "#3a3238", "st1": "#5e5560", "st2": "#857b82", "st3": "#b0a6a6", "st4": "#d9cfc6",
    # hazy sage grass (far)
    "sg0": "#6f9a7a", "sg1": "#9cc08a", "sg2": "#bcd8a0", "lime": "#c3e86c",
}
P = {k: tuple(v) for k, v in C.items()}
P.update({k: hexc(v) for k, v in EXTRA.items()})

NAMES = sorted(P)
LIST = [P[k] for k in NAMES]


def export():
    (HERE / "palette2.json").write_text(json.dumps({"names": NAMES, "rgb": LIST}), encoding="utf-8")


if __name__ == "__main__":
    export()
    print(len(P), "colours")
