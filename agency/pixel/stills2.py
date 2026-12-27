"""stills2.py - v2 stills at given times (seconds). python agency/pixel/stills2.py kettle 0 4.0 5.0 ..."""
import sys, importlib
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ROOT = HERE.parent.parent
name = sys.argv[1]
mod = importlib.import_module(name + "2")
R = getattr(mod, name.capitalize())()
out = ROOT / "agency" / "workspace" / "pixel" / name / "v2" / "stills"
out.mkdir(parents=True, exist_ok=True)
print("build", round(R.build_time, 1), "s")
for ts in sys.argv[2:]:
    t = float(ts)
    i = int(round(t * 60))
    R.frame(i).convert("RGB").resize((1080, 1920), 0).save(out / f"t{t:06.2f}.png")
    print("wrote", t)
