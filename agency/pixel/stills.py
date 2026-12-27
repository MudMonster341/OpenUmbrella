"""stills.py - one still per beat (frame 20 of each beat, so the caption has landed) plus the first frame. For the sanity pass.
    python agency/pixel/stills.py kettle
"""
import sys
import importlib
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ROOT = HERE.parent.parent
name = sys.argv[1]
extra = [int(x) for x in sys.argv[2:]]
mod = importlib.import_module("reel_" + name)
R = getattr(mod, name.capitalize())()
out = ROOT / "agency" / "workspace" / "pixel" / name / "stills"
out.mkdir(parents=True, exist_ok=True)
frames = [0]
for i, b in enumerate(R.beats):
    frames.append(int(round(b["t"] * 30)) + 22)
    if b.get("payoff") or i in (1,):
        frames.append(int(round(b["t"] * 30)) + 8)
frames += extra
for f in sorted(set(frames)):
    R.frame(f).convert("RGB").resize((1080, 1920), 0).save(out / f"f{f:04d}.png")
    print("wrote", f)
print("build s", round(R.build_time, 1))
