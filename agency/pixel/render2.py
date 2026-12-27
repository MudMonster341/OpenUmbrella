"""render2.py - render a v2 reel at 60 fps. Output: agency/workspace/pixel/<reel>/v2/<reel>_v2.mp4 (v1 is not touched).
    python agency/pixel/render2.py kettle        python agency/pixel/render2.py octopus
    --start S --end E   a span only (silent), for previews
"""
import argparse, importlib, json, subprocess, sys, time
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ROOT = HERE.parent.parent
from pixel_engine import to_frame_bytes  # noqa: E402
import synth2 as SY  # noqa: E402
from render import measure_lufs, run  # noqa: E402


def loudnorm(src, dst):
    """one pass loudnorm, a 15 kHz low-pass (square waves make AAC overshoot) and a limiter; measured result about -14 LUFS, true peak under -2 dBTP"""
    r = run(["ffmpeg", "-y", "-hide_banner", "-v", "error", "-i", str(src), "-af", "loudnorm=I=-13.6:TP=-1.5:LRA=7:linear=false,lowpass=f=15000,alimiter=limit=0.6:level=disabled", "-ar", "48000", str(dst)])
    return {"filter": "loudnorm I=-13.6, lowpass 15000, alimiter 0.6"}


FPS = 60


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("reel"); ap.add_argument("--start", type=float, default=0.0); ap.add_argument("--end", type=float, default=None)
    a = ap.parse_args()
    name = a.reel
    R = getattr(importlib.import_module(name + "2"), name.capitalize())()
    out = ROOT / "agency" / "workspace" / "pixel" / name / "v2"
    out.mkdir(parents=True, exist_ok=True)
    span = a.end is not None or a.start > 0
    f0, f1 = int(round(a.start * FPS)), int(round((a.end if a.end is not None else R.dur) * FPS))
    mp4 = out / (f"{name}_v2_span.mp4" if span else f"{name}_v2.mp4")
    t_start = time.time()
    audio_args, info = [], {}
    if not span:
        raw = SY.build(name, R.cfg, R.cues())
        SY.S.write_wav(out / "audio_raw.wav", raw)
        info["lufs_in"] = loudnorm(out / "audio_raw.wav", out / "audio_norm.wav")
        audio_args = ["-i", str(out / "audio_norm.wav"), "-c:a", "aac", "-b:a", "120k", "-ar", "48000", "-shortest"]
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1080x1920", "-r", str(FPS), "-i", "-"] + audio_args + \
          ["-c:v", "libx264", "-preset", "medium", "-crf", "18", "-maxrate", "9M", "-bufsize", "18M", "-pix_fmt", "yuv420p", "-profile:v", "high", "-movflags", "+faststart", str(mp4)]
    pr = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    sheet, sheet_at = {}, set(int(round(x * (f1 - f0) / 12.0)) + f0 for x in range(12)) if not span else set()
    for f in range(f0, f1):
        img = R.frame(f)
        pr.stdin.write(to_frame_bytes(img))
        if f in sheet_at:
            sheet[f] = img.convert("RGB")
    pr.stdin.close(); pr.wait()
    wall = time.time() - t_start
    if sheet:
        tiles = [sheet[k].resize((180, 320), Image.NEAREST) for k in sorted(sheet)]
        im = Image.new("RGB", (180 * 6, 320 * 2))
        for i, t in enumerate(tiles):
            im.paste(t, ((i % 6) * 180, (i // 6) * 320))
        im.save(out / "contact.png")
    info.update(reel=name, mp4=str(mp4), wall_s=round(wall, 1), frames=f1 - f0)
    p = run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate,duration,bit_rate", "-of", "json", str(mp4)])
    info["ffprobe"] = json.loads(p.stdout)["streams"]
    if audio_args:
        info["lufs_out"], info["true_peak"] = measure_lufs(mp4)
    info["size_mb"] = round(mp4.stat().st_size / 1e6, 2)
    (out / "render.json").write_text(json.dumps(info, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in info.items() if k != "lufs_in"}, indent=1))


if __name__ == "__main__":
    main()
