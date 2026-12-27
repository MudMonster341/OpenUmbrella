"""sheet.py - contact sheet of one look video (my own sanity check): python sheet.py L3 [t0 t1 t2 ...]  -> agency/workspace/looks2/_sheets/<name>_sheet.png"""
import sys, subprocess, io
from pathlib import Path
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parent))
import outio as O

name = sys.argv[1]
ts = [float(x) for x in sys.argv[2:]] or [0.2, 1.2, 1.55, 1.8, 2.0, 2.3, 2.46, 2.6, 2.9, 3.4, 4.0, 4.6]
tiles = []
for t in ts:
    p = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", str(O.OUT / f"{name}.mp4"), "-frames:v", "1", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True)
    tiles.append(Image.open(io.BytesIO(p.stdout)).convert("RGB"))
w, h = 270, 480
cols = 6
rows = (len(tiles) + cols - 1) // cols
im = Image.new("RGB", (w * cols, h * rows))
for i, t in enumerate(tiles):
    im.paste(t.resize((w, h), Image.NEAREST), ((i % cols) * w, (i // cols) * h))
d = O.OUT / "_sheets"; d.mkdir(exist_ok=True)
im.save(d / f"{name}_sheet.png")
print(d / f"{name}_sheet.png")
