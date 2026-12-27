"""render.py - render one pixel_mascot reel: frames (360x640 art grid, x3 nearest) + procedural sound -> mp4, contact sheet, stills.

    python agency/pixel/render.py kettle
    python agency/pixel/render.py octopus
    python agency/pixel/render.py kettle --start 3 --end 6      # a span only (silent preview, no loudness pass)

Outputs go to agency/workspace/pixel/<reel>/ (gitignored): <reel>.mp4, contact.png, stills/, audio_*.wav, render.log.
No installs: Pillow, numpy, scipy, ffmpeg were already present.
"""
import argparse
import importlib
import json
import re
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ROOT = HERE.parent.parent
from pixel_engine import to_frame_bytes  # noqa: E402
import synth_pixel as SY  # noqa: E402

FPS = 30


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def loudnorm(src, dst, target=-14.0):
    p = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(src), "-af", f"loudnorm=I={target}:TP=-1.5:LRA=7:print_format=json", "-f", "null", "-"])
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", p.stderr, re.S)
    j = json.loads(m.group(0))
    af = (f"loudnorm=I={target}:TP=-1.5:LRA=7:measured_I={j['input_i']}:measured_TP={j['input_tp']}:measured_LRA={j['input_lra']}"
          f":measured_thresh={j['input_thresh']}:offset={j['target_offset']}:linear=true,alimiter=limit=0.6:level=disabled")
    run(["ffmpeg", "-y", "-hide_banner", "-i", str(src), "-af", af, "-ar", "48000", str(dst)])
    return j


def measure_lufs(path):
    p = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"])
    m = re.findall(r"I:\s+(-?[\d.]+) LUFS", p.stderr)
    tp = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", p.stderr)
    return (float(m[-1]) if m else None), (float(tp[-1]) if tp else None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("reel")
    ap.add_argument("--start", type=float, default=0.0)
    ap.add_argument("--end", type=float, default=None)
    ap.add_argument("--no-audio", action="store_true")
    a = ap.parse_args()
    name = a.reel
    mod = importlib.import_module("reel_" + name)
    R = getattr(mod, name.capitalize())()
    out = ROOT / "agency" / "workspace" / "pixel" / name
    out.mkdir(parents=True, exist_ok=True)
    (out / "stills").mkdir(exist_ok=True)
    span = a.end is not None or a.start > 0
    f0 = int(round(a.start * FPS))
    f1 = int(round((a.end if a.end is not None else R.dur) * FPS))
    t_start = time.time()
    mp4 = out / (f"{name}_span.mp4" if span else f"{name}.mp4")
    audio_args, lufs_info = [], None
    if not span and not a.no_audio:
        raw = SY.build(name, R.cfg)
        SY.write_wav(out / "audio_raw.wav", raw)
        lufs_info = loudnorm(out / "audio_raw.wav", out / "audio_norm.wav")
        audio_args = ["-i", str(out / "audio_norm.wav"), "-c:a", "aac", "-b:a", "120k", "-ar", "48000", "-shortest"]
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1080x1920", "-r", str(FPS), "-i", "-"] + audio_args + \
          ["-c:v", "libx264", "-preset", "medium", "-crf", "17", "-maxrate", "8M", "-bufsize", "16M", "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart", str(mp4)]
    pr = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    sheet_frames = {}
    sheet_at = set(int(round(x * (f1 - f0) / 12.0)) + f0 for x in range(12)) if not span else set()
    beat_frames = {int(round(b["t"] * FPS)) + 22: i for i, b in enumerate(R.beats)}
    for f in range(f0, f1):
        img = R.frame(f)
        pr.stdin.write(to_frame_bytes(img))
        if f in sheet_at:
            sheet_frames[f] = img.convert("RGB")
        if f in beat_frames or f == 0:
            img.convert("RGB").resize((1080, 1920), Image.NEAREST).save(out / "stills" / f"beat{beat_frames.get(f, 0)}_f{f:04d}.png")
    pr.stdin.close()
    pr.wait()
    wall = time.time() - t_start
    if sheet_frames:
        tiles = [sheet_frames[k].resize((180, 320), Image.NEAREST) for k in sorted(sheet_frames)]
        sheet = Image.new("RGB", (180 * 6, 320 * 2))
        for i, t in enumerate(tiles):
            sheet.paste(t, ((i % 6) * 180, (i // 6) * 320))
        sheet.save(out / "contact.png")
    info = {"reel": name, "mp4": str(mp4), "wall_s": round(wall, 1), "frames": f1 - f0}
    pr_ = run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate,duration,bit_rate", "-of", "json", str(mp4)])
    info["ffprobe"] = json.loads(pr_.stdout)["streams"]
    if audio_args:
        info["lufs_in"] = lufs_info
        info["lufs_out"], info["true_peak"] = measure_lufs(mp4)
    info["size_mb"] = round(mp4.stat().st_size / 1e6, 2)
    (out / "render.json").write_text(json.dumps(info, indent=1), encoding="utf-8")
    print(json.dumps(info, indent=1))


if __name__ == "__main__":
    main()
