"""luma3.py - value structure on the art grid (the critic's method: Y = 0.299 R + 0.587 G + 0.114 B on the native 270x480 frames).
Reports median, p10, p90 over all 300 frames' pooled pixels and for the key frames, and the kettle's mean luma and saturation against the rest of the frame.
python luma3.py <frames.bin> <label>"""
import sys, json, colorsys
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks2"))
import checks3 as C

raw = np.fromfile(sys.argv[1], np.uint8).reshape(-1, 480, 270, 3)
Y = lambda a: (0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]) / 255.0
res = {}
sel = raw[::10]
y = Y(sel.astype(np.float32))
res["all_frames_every10th"] = dict(median=round(float(np.median(y)), 3), p10=round(float(np.percentile(y, 10)), 3), p90=round(float(np.percentile(y, 90)), 3), share_below_0_35=round(float((y < 0.35).mean()), 3))
for f in (0, 60, 112, 142, 258):
    if f < len(raw):
        yy = Y(raw[f].astype(np.float32)); k = np.isin(C._keys(raw[f]), C.KET_K)
        mx = raw[f].max(2).astype(float); mn = raw[f].min(2).astype(float); sat = (mx - mn) / np.maximum(mx, 1)
        res[f"f{f}"] = dict(median=round(float(np.median(yy)), 3), p10=round(float(np.percentile(yy, 10)), 3), p90=round(float(np.percentile(yy, 90)), 3),
                            kettle_mean_Y=round(float(yy[k].mean()), 3) if k.any() else None, rest_mean_Y=round(float(yy[~k].mean()), 3),
                            kettle_mean_sat=round(float(sat[k].mean()), 3) if k.any() else None, rest_mean_sat=round(float(sat[~k].mean()), 3), kettle_width_share=round(float(k.any(0).sum() / 270.0), 3))
print(json.dumps(res, indent=1))
Path(sys.argv[1]).with_name(f"luma_{sys.argv[2]}.json").write_text(json.dumps(res, indent=1))
