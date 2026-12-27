"""run_light_checks.py <workdir> - the fix5 checks (specular in the face box, body values, highlight blobs, take-off step) on the raw frames of an M3 run (<out>/_m3work).
   python run_light_checks.py agency/workspace/looks3/fix4/_m3work [out.json]"""
import sys, json
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks2"))
import checks3 as C, facekit
W, H = 270, 480
def run(work):
    work = Path(work)
    meta = json.loads((work / "M3_info.json").read_text()); infos = meta["infos"]
    raw = np.fromfile(work / "M3_frames.bin", np.uint8).reshape(-1, H, W, 3)
    rows, bot = [], []
    for k, (img, inf) in enumerate(zip(raw, infos)):
        p = inf["key"].split("|")
        spr = facekit.for_state(p[0], bool(int(p[1])), bool(int(p[2])), int(p[3]), int(p[4]))
        r = C.light_checks(img, inf["face"][0], inf["face"][1], spr, C.unpack_mask(inf["bm"]))
        kb = C.kettle_bbox(img); r["f"] = k; r["bottom"] = kb[1] if kb else None; r["top"] = kb[0] if kb else None
        ys, xs = np.nonzero(C.unpack_mask(inf["bm"])); r["body_cy"] = float(ys.mean()) if len(ys) else None
        rows.append(r)
    sf = [r["spec_in_face"] for r in rows]
    bv = [r["body_values"] for r in rows]; hb = [r["highlight_blobs"] for r in rows]
    steps = [abs(rows[i]["body_cy"] - rows[i - 1]["body_cy"]) for i in range(1, len(rows))]
    bst = [abs(rows[i]["bottom"] - rows[i - 1]["bottom"]) for i in range(1, len(rows))]
    # take-off window frames 85..120
    win = range(84, 121)
    s2 = [(i, round(steps[i - 1], 1), abs(rows[i]["bottom"] - rows[i - 1]["bottom"])) for i in win]
    return dict(frames=len(rows), spec_in_face_frames_bad=int(sum(1 for v in sf if v)), spec_in_face_total=int(sum(sf)), spec_in_face_bad_list=[i for i, v in enumerate(sf) if v][:40],
                body_values_max=max(bv), body_values_mean=round(float(np.mean(bv)), 2), body_values_hist={int(v): int(bv.count(v)) for v in sorted(set(bv))},
                highlight_blobs_max=max(hb), highlight_blobs_hist={int(v): int(hb.count(v)) for v in sorted(set(hb))}, frames_not_exactly_one_blob=int(sum(1 for v in hb if v != 1)),
                shade_regions_hist={int(v): int(sum(1 for r in rows if r["tone_regions"]["k1"] == v)) for v in sorted({r["tone_regions"]["k1"] for r in rows})}, light_regions_hist={int(v): int(sum(1 for r in rows if r["tone_regions"]["k3"] == v)) for v in sorted({r["tone_regions"]["k3"] for r in rows})}, body_highlights_hist={int(v): int(sum(1 for r in rows if r['body_highlights'] == v)) for v in sorted({r['body_highlights'] for r in rows})}, shade_px_on_lit_edge_max=max(r['shade_px_on_lit_edge'] for r in rows), shade_px_on_lit_edge_frames_over_10=int(sum(1 for r in rows if r['shade_px_on_lit_edge'] > 10)), rim_in_face_frames=int(sum(1 for r in rows if r["rim_in_face"])),
                takeoff_max_bodycentre_step=round(max(steps[i - 1] for i in win), 1), takeoff_max_bottom_step=max(abs(rows[i]["bottom"] - rows[i - 1]["bottom"]) for i in win),
                overall_max_bottom_step=max(bst), takeoff_steps=s2), rows
if __name__ == "__main__":
    res, rows = run(sys.argv[1])
    if len(sys.argv) > 2: Path(sys.argv[2]).write_text(json.dumps(dict(summary=res, rows=rows)))
    print(json.dumps({k: v for k, v in res.items() if k not in ("takeoff_steps",)}, indent=0))
    print("takeoff steps (frame, body-centre step, bottom step):", [s for s in res["takeoff_steps"] if s[2] or s[1] > 1])
