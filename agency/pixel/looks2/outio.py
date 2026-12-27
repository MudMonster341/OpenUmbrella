"""outio.py - encode, stills and crops shared by the four look options. Output dir: agency/workspace/looks2/"""
import subprocess, time, json
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "agency" / "workspace" / "looks2"
OUT.mkdir(parents=True, exist_ok=True)
KEY_T = 2.46          # landing frame (pose 29, the impact squash)
FACE_T = 4.30         # the look toward camera
CROP = 360


def up(img, scale):
    return np.repeat(np.repeat(img, scale, axis=0), scale, axis=1)


class Writer:
    def __init__(self, name, W, H, fps=60):
        self.name, self.W, self.H = name, W, H
        cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-",
               "-vf", "scale=1080:1920:flags=neighbor", "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-pix_fmt", "yuv420p", "-profile:v", "high",
               "-movflags", "+faststart", str(OUT / f"{name}.mp4")]
        self.p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        self.t0 = time.time()
        self.n = 0

    def write(self, rgb):
        assert rgb.shape == (self.H, self.W, 3) and rgb.dtype == np.uint8, (rgb.shape, rgb.dtype)
        self.p.stdin.write(rgb.tobytes())
        self.n += 1

    def close(self):
        self.p.stdin.close(); self.p.wait()
        return time.time() - self.t0


def save_still(name, rgb, scale, face_xy_by_key):
    """full-size still and native crops. face_xy_by_key: {'key': (x, y), 'face': (x, y)} in grid px; rgb dict by key"""
    pass


def full(rgb, scale):
    return Image.fromarray(up(rgb, scale))


def crop(img_full, cx, cy):
    x0 = int(min(max(cx - CROP // 2, 0), img_full.width - CROP)); y0 = int(min(max(cy - CROP // 2, 0), img_full.height - CROP))
    return img_full.crop((x0, y0, x0 + CROP, y0 + CROP))


def write_timing(name, info):
    f = OUT / "timings.json"
    d = json.loads(f.read_text()) if f.exists() else {}
    d[name] = info
    f.write_text(json.dumps(d, indent=1))
