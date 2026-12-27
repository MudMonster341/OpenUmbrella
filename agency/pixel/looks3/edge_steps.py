"""edge_steps.py <M3_checks.json> - per frame step of EVERY kettle bbox edge (top, bottom, left, right) and of the bbox centre, in art px (fix6: the fix5 check measured only the bottom edge).
Returns the max per edge, and the frames that exceed `limit` (the landing impact frame is allowed)."""
import sys, json
from pathlib import Path
def steps(path, limit=24, allow=(140,)):
    d = json.loads(Path(path).read_text()); rows = d["face"]; fr = [r["f"] for r in rows]
    kb = [r["kb"] for r in rows]
    out = {n: [0] * len(kb) for n in ("top", "bottom", "left", "right", "cx", "cy")}
    for i in range(1, len(kb)):
        a, b = kb[i - 1], kb[i]
        out["top"][i] = abs(b[0] - a[0]); out["bottom"][i] = abs(b[1] - a[1]); out["left"][i] = abs(b[2] - a[2]); out["right"][i] = abs(b[3] - a[3])
        out["cx"][i] = abs((b[2] + b[3]) / 2 - (a[2] + a[3]) / 2); out["cy"][i] = abs((b[0] + b[1]) / 2 - (a[0] + a[1]) / 2)
    mx = {n: round(max(v), 1) for n, v in out.items()}
    mx_noimpact = {n: round(max(x for i, x in enumerate(v) if fr[i] not in allow), 1) for n, v in out.items()}
    over = sorted({i for n, v in out.items() for i, x in enumerate(v) if x > limit and fr[i] not in allow})
    return dict(max=mx, max_excluding_impact=mx_noimpact, frames_over=[fr[i] for i in over], worst=[(n, int(max(range(len(v)), key=lambda i: v[i])), v[max(range(len(v)), key=lambda i: v[i])]) for n, v in out.items()], per_frame=out)
if __name__ == "__main__":
    r = steps(sys.argv[1]); print(json.dumps({k: v for k, v in r.items() if k != "per_frame"}))
