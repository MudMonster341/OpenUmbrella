"""kitchen_palette.py - the night palette of the kitchen set (style document kitchen_night_3dpixel section 3): 3 tones per material (d, m, l) plus a rim (r), a highlight (h),
a shadow twin per tone (sd, sm, sl, cool and hard, never grey) and one outline colour (o). Every colour the renderer can output is in this list; the renderer never mixes colours.
Roles only (lead, hothead, elder, diva); no story names."""
import colorsys

H = lambda s: tuple(int(s[i:i + 2], 16) for i in (1, 3, 5))
SH = (14, 18, 46)                      # the night shadow colour the twins lean to


def twin(c, k=0.55, lift=0):
    return tuple(max(0, min(255, int(round(c[i] * (1 - k) + SH[i] * k + (4 if i == 2 else 0) + lift)))) for i in range(3))


# name: (dark, mid, light, rim, highlight, outline)
RAMPS = {
    "wall":    ("#1c2342", "#2e3a66", "#4a5b92", "#6a7db0", "#9fb8e8", "#10162e"),
    "counter": ("#232a4a", "#3a4a7c", "#6477a8", "#8aa0cc", "#d6e4ff", "#12183a"),
    "cab":     ("#161c38", "#232c52", "#36457a", "#4a5b92", "#6477a8", "#0c1026"),
    "floor":   ("#1a2040", "#2a3262", "#3e4c80", "#5568a0", "#7a8fc0", "#0e1230"),
    "wood":    ("#2a2640", "#4c4a72", "#7470a0", "#a09cc8", "#d0cce8", "#14102a"),
    "lead":    ("#a8472a", "#e2702c", "#ffa040", "#ffe9a8", "#fff7df", "#2a1424"),
    "butter":  ("#a08a48", "#ecd488", "#fbeab4", "#fff6d0", "#fffbe8", "#3a2c1c"),
    "mint":    ("#2e5a4e", "#8fd0b0", "#d4f5e4", "#f0fff8", "#ffffff", "#12302c"),
    "orchid":  ("#5a2a5e", "#b04aa0", "#f08ad0", "#ffc4ee", "#fff0fa", "#241030"),
    "steel":   ("#40414a", "#8c8e98", "#d2d4dc", "#f2f3f8", "#ffffff", "#1a1b22"),
    "paper":   ("#7d82a0", "#c9cce0", "#f4f6ff", "#ffffff", "#ffffff", "#3a3e5a"),
    "plant":   ("#12332e", "#2a6a4a", "#6fb070", "#8fd090", "#c0f0c0", "#081a18"),
    "pot":     ("#1e2024", "#3a3d44", "#5a5e68", "#8a90a0", "#d6dae6", "#0c0d10"),
    "clay":    ("#5c3a38", "#a85d56", "#d8938a", "#ffc4b8", "#fff0ea", "#2a1618"),
    "redtab":  ("#7a1e1e", "#d63a2e", "#ff6a5a", "#ffa090", "#ffe0d8", "#2a0a0a"),
}
# lights and glows (not lit by the key: flat steps)
GLOWS = {
    "fglow":  ("#1c4a58", "#2a6a78", "#6fd0d0", "#b8f4f0"),         # dim, mid, bright, hi
    "sglow":  ("#5a1a14", "#a8321e", "#ff6a3a", "#ffa070"),
    "strip":  ("#7a5028", "#c88a3a", "#ffd27a", "#fff0c0"),
    "steam":  ("#9fb8e8", "#d6e4ff", "#f4f6ff", "#ffffff"),
    "sky":    ("#0f1430", "#1a2150", "#2a3470", "#4a5b92"),          # night sky bands, then a faint horizon
}
MISC = {"ink": "#0b0a1a", "moon": "#d6e4ff", "moon_r": "#9fb8e8", "star": "#9fb8e8", "cyan": "#4fd0ff", "devwhite": "#dfe4f2", "devshade": "#6a728c",
        "tabred": "#d63a2e", "magnet": "#ffd23f"}
FACE = ("white", "ink", "earth0", "earth2", "rock4", "oct0", "oct2", "pink")      # the face kit's colour names (values from palette3)

P = {}
ORDER = []


def add(name, rgb):
    if name not in P:
        P[name] = tuple(int(v) for v in rgb); ORDER.append(name)


for rn, (d, m, l, r, h, o) in RAMPS.items():
    tones = [H(d), H(m), H(l)]
    for suf, c in zip("dml", tones):
        add(f"{rn}_{suf}", c)
        add(f"{rn}_s{suf}", twin(c))
    add(f"{rn}_r", H(r)); add(f"{rn}_h", H(h)); add(f"{rn}_o", H(o))
for gn, cols in GLOWS.items():
    for i, c in enumerate(cols):
        add(f"{gn}{i}", H(c))
for k, v in MISC.items():
    add(k, H(v))
add("shade0", SH); add("shade1", twin(H("#2e3a66"), 0.7))
try:
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "looks3")); sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    import palette3 as _p3
    FACEP = {n: tuple(_p3.P[n]) for n in FACE}
except Exception as e:                 # the face kit's colours; the fallback keeps the module importable
    FACEP = {"white": (253, 248, 236), "ink": (11, 10, 26), "earth0": (42, 28, 26), "earth2": (106, 74, 56), "rock4": (196, 190, 220), "oct0": (94, 31, 69), "oct2": (200, 82, 122), "pink": (255, 154, 184)}
for n, c in FACEP.items():
    add("face_" + n, c)
INDEX = {n: i for i, n in enumerate(ORDER)}
LIST = [P[n] for n in ORDER]


def hue_val(c):
    h, s, v = colorsys.rgb_to_hsv(*(x / 255.0 for x in c))
    return h * 360.0, s, v


def export():
    return dict(names=ORDER, rgb=[list(c) for c in LIST])


if __name__ == "__main__":
    print(len(ORDER), "colours")
