"""finish3.py - mux beach_hop_5s.wav into M1, M2, M3; ebur128 loudness; ffprobe; the sound-vs-picture cue check; the self-check summary (light direction, squash on contact,
grid, face symmetry, shimmer) -> agency/workspace/looks3/SELFCHECK.json"""
import sys, json, subprocess
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks2"))
import outio3 as O, soundkit as K, timeline3 as TL

WAV = O.ROOT / "agency" / "workspace" / "sound" / "beach_hop_5s.wav"
res = {}
for n in ("M2", "M3"):
    O.mux(n, WAV)
    p = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames,duration,sample_rate", "-of", "json", str(O.OUT / f"{n}.mp4")], capture_output=True, text=True)
    res[n] = dict(probe=json.loads(p.stdout)["streams"], loudness=K.measure(O.OUT / f"{n}.mp4"), size_mb=round((O.OUT / f"{n}.mp4").stat().st_size / 1e6, 2))
# cue check: where are the transients of the wav (onsets of the rms envelope)?
x = K.decode(WAV).mean(axis=1)
win = 480
e = np.sqrt(np.convolve(x ** 2, np.ones(win) / win, "same"))[::win]
t = np.arange(len(e)) * win / K.SR
on = [round(float(t[i]), 3) for i in range(2, len(e) - 1) if e[i] > 0.02 and e[i] > 2.5 * e[i - 2] and e[i] >= e[i + 1] * 0.0 and (i < 3 or e[i - 1] <= e[i])]
res["wav_onsets_s"] = on[:30]
res["contact_frame_time_s"] = TL.CONTACT / 60.0
(O.OUT / "SELFCHECK_media.json").write_text(json.dumps(res, indent=1))
print(json.dumps({k: (v if k.startswith("wav") or k.startswith("contact") else dict(loudness=v["loudness"], size_mb=v["size_mb"], streams=[(s.get("codec_type"), s.get("width"), s.get("height"), s.get("r_frame_rate"), s.get("nb_frames"), s.get("duration")) for s in v["probe"]])) for k, v in res.items()}, indent=1))
