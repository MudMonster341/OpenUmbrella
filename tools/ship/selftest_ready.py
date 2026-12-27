#!/usr/bin/env python3
"""selftest_ready.py: ready.py proven on planted faults (agency/GOALS.md G2, 2026-11-24). ~20 s.

    python tools/ship/selftest_ready.py

The caption logic is tested as pure functions; the packager is run on small synthetic reels (made by tools/autoreview/selftest_oneoff.py)
in a temp folder, never in agency/ready/.
"""
from __future__ import annotations

import json, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "ship")); sys.path.insert(0, str(ROOT / "tools" / "autoreview"))
import ready  # noqa: E402
import selftest_oneoff as so  # noqa: E402

fails, n = [], 0


def ok(name, cond, detail):
    global n
    n += 1; print(f"{'PASS' if cond else 'FAIL'}  {name}: {detail}")
    if not cond: fails.append(name)


BEATS = {"title": "T", "dur": 4.0, "beats": [{"id": 0, "t": 0.0, "caption": "WATER BOILS AT|*100C*. RIGHT?"}, {"id": 1, "t": 1.5, "caption": "CLIMB. AIR GETS|*THINNER*"},
                                             {"id": 2, "t": 2.5, "caption": "NOW JUST *83C*"}, {"id": 3, "t": 3.2, "caption": "WORTH *IT*?"}],
         "sources": ["A research note."]}
POST = {"caption": {"hook": "Hook line?", "lines": ["One.", "Two."], "question": "Worth it?"}, "hashtags": ["#a", "#b", "c", "#d", "#e"], "first_comment": "A fact."}


def main():
    tmp = Path(tempfile.mkdtemp(prefix="ready_selftest_"))
    p = ready.compose_post(dict(BEATS, post=POST))
    ls = p["caption"].splitlines()
    ok("R1 a full post block gives hook, lines, question, hashtags, no flags", not p["flags"] and not p["draft"] and ls[0] == "Hook line?" and ls[-3] == "Worth it?" and ls[-1] == "#a #b #c #d #e",
       f"flags {p['flags']}; {p['caption']!r}")
    d = ready.compose_post(BEATS)
    ok("R2 no post block: a marked DRAFT from the beat captions, no hashtags invented, all flagged",
       d["draft"] and d["caption"].startswith(ready.DRAFT_MARK) and d["hashtags"] == [] and any("NO HASHTAGS" in f for f in d["flags"]) and any("DRAFT caption" in f for f in d["flags"])
       and any("DRAFT first comment" in f for f in d["flags"]) and "WATER BOILS AT 100C. RIGHT?" in d["caption"], f"flags {d['flags']}")
    few = ready.compose_post(dict(BEATS, post=dict(POST, hashtags=["#a", "#a"])))
    many = ready.compose_post(dict(BEATS, post=dict(POST, hashtags=[f"#t{i}" for i in range(14)])))
    ok("R3 duplicate, too few and too many hashtags are flagged", any("duplicate" in f for f in few["flags"]) and any("2 hashtags" in f for f in few["flags"]) and any("14 hashtags" in f for f in many["flags"]),
       f"{few['flags']} / {many['flags']}")
    s = ready.compose_post(dict(BEATS, post=dict(POST, caption="Hook\nBody\nQuestion?")))
    t = ready.compose_post(dict(BEATS, post=dict(POST, caption=dict(POST["caption"], lines=["a", "b", "c", "d"], question="No question."))))
    ok("R4 a one-string caption is split; four body lines and a non-question ending are flagged", not s["flags"] and any("4 body lines" in f for f in t["flags"]) and any("not a question" in f for f in t["flags"]),
       f"{s['flags']} / {t['flags']}")
    ct, named = ready.cover_time(dict(BEATS, post={"cover_t": 99}), 4.0)
    ok("R5 the cover time is the named one (clamped inside the film), else the 1.0 s hook frame", abs(ct - 3.9) < 1e-6 and named and ready.cover_time(BEATS, 4.0) == (1.0, False), f"{ct}")

    bj = tmp / "beats.json"; bj.write_text(json.dumps(dict(BEATS, post=POST)), encoding="utf-8")
    clean = so.clip(tmp, "clean")                                                          # 270x480: valid for Instagram's aspect, but not 1080x1920
    code, out = ready.package(clean, bj, "t1", date="2026-01-01", root=tmp / "ready")
    cl = (out / "CHECKLIST.md").read_text(encoding="utf-8")
    ok("R6 an auto-review FAIL (a 270x480 reel fails OV1) refuses to finish and the checklist says NOT READY", code == 1 and "NOT READY" in cl and "OV1" in cl and not (out / "cover.png").exists(), f"exit {code}")
    code, out = ready.package(clean, bj, "t2", force=True, date="2026-01-01", root=tmp / "ready")
    cl = (out / "CHECKLIST.md").read_text(encoding="utf-8")
    ok("R7 --force makes the folder and the checklist says FORCED loudly with the failure named", code == 0 and "!!! FORCED !!!" in cl and "OV1" in cl and (out / "cover.png").exists()
       and (out / "cover_grid_1080x1350.png").exists() and (out / "t2_ig.mp4").exists() and (out / "caption.txt").exists(), f"exit {code}; files {sorted(f.name for f in out.iterdir())}")
    sq = so.clip(tmp, "square", size=(400, 400))
    code, out = ready.package(sq, bj, "t3", force=True, date="2026-01-01", root=tmp / "ready")
    cl = (out / "CHECKLIST.md").read_text(encoding="utf-8")
    ok("R8 an Instagram file that fails ig_check is refused even with --force", code == 1 and "ig_check failed" in cl and "NOT READY" in cl and not (out / "cover.png").exists(), f"exit {code}")
    silent = tmp / "noaudio.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=270x480:r=30:d=4", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(silent)], check=True)
    code, out = ready.package(silent, bj, "t4", force=True, date="2026-01-01", root=tmp / "ready")
    ok("R9 a reel with no sound is refused at the encode, even with --force", code == 1 and "NOT READY" in (out / "CHECKLIST.md").read_text(encoding="utf-8"), f"exit {code}")
    box = dict(BEATS, post=POST, caption_box=[100, 100, 800, 150])
    bj2 = tmp / "beats2.json"; bj2.write_text(json.dumps(box), encoding="utf-8")
    code, out = ready.package(clean, bj2, "t5", force=True, date="2026-01-01", root=tmp / "ready")
    ok("R10 a caption box outside the grid crop is flagged on the cover", "cut by the grid crop" in (out / "CHECKLIST.md").read_text(encoding="utf-8"), f"exit {code}")
    print(f"READY SELFTEST {'PASS' if not fails else 'FAIL'}: {n if not fails else len(fails)} {'tests pass' if not fails else 'failed: ' + ', '.join(fails)}")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
