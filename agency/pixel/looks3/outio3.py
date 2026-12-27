"""outio3.py - encode, stills and crops for look test 3. Output dir: agency/workspace/looks3/. Frames are written as raw rgb at the native art grid and
upscaled by ffmpeg with nearest neighbour to 1080x1920 (an exact integer factor: 4 for 270x480, 6 for 180x320)."""
import subprocess, time, json
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "agency" / "workspace" / "looks3" / "fix6"
OUT.mkdir(parents=True, exist_ok=True)
LAND_F, LOOK_F = 142, 258                      # key frames: the impact squash (contact is 140) and the look to the camera
SHEET = [("determined, looking at the rock", 60), ("determined, blink (closed)", 205), ("half-lid", 197), ("shocked, in the air", 112), ("impact, contact f140", 140),
         ("impact squash f142", 142), ("happy", 170), ("happy, half-lid", 258 - 60 + 0), ("looking to the camera", 258), ("happy blink", 282), ("happy, after the blink", 300 - 1)]
SHEET = [("determined, looking at the rock", 60), ("determined, half-lid", 197), ("determined, blink", 205), ("shocked, in the air", 112), ("impact, contact f140", 140),
         ("impact f142", 142), ("happy, first frame", 150), ("happy, looking at the rock", 190), ("happy, to the camera", 258), ("happy, half-lid", 277), ("happy, blink", 282), ("happy, end", 299)]
CROP = 360


def up(img, scale):
    return np.repeat(np.repeat(img, scale, axis=0), scale, axis=1)


class Writer:
    def __init__(self, name, W, H, fps=60):
        self.name, self.W, self.H = name, W, H
        cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(fps), "-i", "-",
               "-vf", "scale=1080:1920:flags=neighbor", "-c:v", "libx264", "-preset", "medium", "-crf", "14", "-pix_fmt", "yuv420p", "-profile:v", "high",
               "-movflags", "+faststart", str(OUT / f"{name}_silent.mp4")]
        self.p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        self.n = 0

    def write(self, rgb):
        assert rgb.shape == (self.H, self.W, 3) and rgb.dtype == np.uint8, (rgb.shape, rgb.dtype)
        self.p.stdin.write(rgb.tobytes())
        self.n += 1

    def close(self):
        self.p.stdin.close(); self.p.wait()


def mux(name, wav):
    """silent video + beach_hop_5s.wav -> <name>.mp4 (video stream copied)"""
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(OUT / f"{name}_silent.mp4"), "-i", str(wav), "-map", "0:v", "-map", "1:a", "-c:v", "copy",
                    "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", str(OUT / f"{name}.mp4")], check=True)


def full(rgb, scale):
    return Image.fromarray(up(rgb, scale))


def crop(img_full, cx, cy, size=CROP):
    x0 = int(min(max(cx - size // 2, 0), img_full.width - size)); y0 = int(min(max(cy - size // 2, 0), img_full.height - size))
    return img_full.crop((x0, y0, x0 + size, y0 + size))


def write_json(name, info):
    f = OUT / f"{name}.json"
    f.write_text(json.dumps(info, indent=1))
