# Tone numbers of rendered PNGs (luma 0-255, Rec.709 weights): python measure.py f1.png f2.png ...
import sys, subprocess
for p in sys.argv[1:]:
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
    h = [0] * 256; clip = 0; n = len(raw) // 3
    for r, g, b in zip(raw[0::3], raw[1::3], raw[2::3]):
        h[int(0.2126 * r + 0.7152 * g + 0.0722 * b + 0.5)] += 1
        if r >= 255 or g >= 255 or b >= 255: clip += 1
    def pct(q):
        c = 0
        for i, v in enumerate(h):
            c += v
            if c >= q * n: return i
        return 255
    print(f'{p.replace(chr(92), "/").split("/")[-1]}: p2={pct(0.02)} p50={pct(0.5)} p98={pct(0.98)} clipped={100 * clip / n:.3f}%')
