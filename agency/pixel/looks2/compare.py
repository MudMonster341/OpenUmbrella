"""compare.py - compare.png (4 key stills, same height, labelled) and crops.png (native 360x360 crops: landing and look-to-camera)."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw
sys.path.insert(0, str(Path(__file__).resolve().parent))
import outio as O

LAB = {"L1": "L1  2D  216x384  (5x)", "L2": "L2  2D  180x320  (6x)", "L3": "L3  3D->pixel  216x384  (5x)", "L4": "L4  sprite stack  216x384  (5x)"}
Hh = 960
tiles = []
for k in ("L1", "L2", "L3", "L4"):
    im = Image.open(O.OUT / f"{k}_key.png").convert("RGB")
    im = im.resize((int(im.width * Hh / im.height), Hh), Image.LANCZOS)
    tiles.append((k, im))
pad, top = 12, 44
sheet = Image.new("RGB", (sum(t.width for _, t in tiles) + pad * 5, Hh + top + pad), (24, 24, 32))
d = ImageDraw.Draw(sheet)
x = pad
for k, t in tiles:
    sheet.paste(t, (x, top))
    d.text((x + 4, 14), LAB[k], fill=(255, 255, 255))
    x += t.width + pad
sheet.save(O.OUT / "compare.png")
cs = Image.new("RGB", (4 * 372 + 12, 2 * 372 + 40), (24, 24, 32))
d = ImageDraw.Draw(cs)
for i, k in enumerate(("L1", "L2", "L3", "L4")):
    d.text((12 + i * 372, 6), LAB[k], fill=(255, 255, 255))
    for j, w in enumerate(("key", "face")):
        cs.paste(Image.open(O.OUT / f"{k}_crop_{w}.png").convert("RGB"), (12 + i * 372, 24 + j * 372))
cs.save(O.OUT / "crops.png")
print("ok")
