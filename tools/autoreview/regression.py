#!/usr/bin/env python3
"""regression.py - the user-note regression set (docs/PRODUCTION_GRADE.md 3.6, build item 1).

    python tools/autoreview/regression.py             # sampled, cached
    python tools/autoreview/regression.py --full      # every frame, where an instrument here samples
    python tools/autoreview/regression.py --selftest  # planted faults on small synthetic inputs

A REPORTER: it warns and never blocks (exit 0 whatever it finds; only --selftest can exit 1). It runs the instruments that
exist today on renders the user (or the critic) has judged, and says which judgements they reproduce. Renders are only read.

Plug-in point: INSTRUMENTS maps a name to function(path) -> {"verdict": "pass"|"fail"|"warn"|"n/a", "value": str}.
FRAME_INSTRUMENTS get the case's "frames" folder instead of its mp4. If tools/autoreview/gradechecks.py exists, a dict named
INSTRUMENTS, REGISTRY or CHECKS in it is merged in; a name matches a case's instrument when equal or a prefix before "_".

A case is a HIT only when an instrument listed for ITS criterion flags it. Flags from other instruments are shown apart.

Sampled mode: V4, OP1, M1 and I1 read three WINDOW_S-second windows (start, middle, end) of a longer film, and
straight_edge reads every EDGE_STEPth frame. A fault outside the sample is missed, so a sampled "pass" is weak evidence, and
a sampled M1/I1 flag may not come from the moment the note was about. V1, P3, face_tone and the sound checks are not sampled.
Cost, measured 2026-12-27 with a 3D render running beside it: cold cache 1410 s (M1 is most of it), warm cache 1 s.
"""
from __future__ import annotations

import os
os.environ.setdefault("OMP_NUM_THREADS", "1"); os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import argparse, glob, hashlib, json, subprocess, sys, tempfile, time
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
CASES = HERE / "regression.json"
CACHE = ROOT / "agency" / "workspace" / "regression_cache" / "cache.json"
LOOKS3 = ROOT / "agency" / "pixel" / "looks3"
sys.path.insert(0, str(HERE))
import autoreview as ar  # noqa: E402
import oneoff           # noqa: E402

WINDOW_S = 4             # sampled mode reads three windows of this length (start, middle, end)
EDGE_STEP = 6
EDGE_LIMIT = 0.35       # checks3.straight_edge docstring: "a ruler line is 0.35+"
MIN_FPS = 50            # autoreview V1
FULL = False


def result(flag, value):
    return {"verdict": "fail" if flag else "pass", "value": value}


NA = lambda why: {"verdict": "n/a", "value": why}


# ---------------------------------------------------------------- instruments built from checks that already exist
def windows(path):
    """[(start, length)] to read: the whole film in --full or when short, else three windows"""
    dur = oneoff.probe(path)["vdur"]
    if FULL or dur <= 3 * WINDOW_S: return [(0.0, None)]
    return [(0.0, WINDOW_S), ((dur - WINDOW_S) / 2, WINDOW_S), (dur - WINDOW_S, WINDOW_S)]


def decode(path, w, h, fps=None, seconds=None, start=0.0):
    vf = (f"fps={fps}," if fps else "") + f"scale={w}:{h}:flags=area,format=gray"
    cmd = ["ffmpeg", "-v", "error", "-threads", "1", "-filter_threads", "1"] + (["-ss", f"{start:.3f}"] if start else []) + (["-t", str(seconds)] if seconds else []) + ["-i", str(path), "-an", "-vf", vf, "-f", "rawvideo", "-"]
    r = subprocess.run(cmd, capture_output=True)
    a = np.frombuffer(r.stdout, np.uint8).reshape(-1, h, w)
    if r.returncode or not len(a): raise RuntimeError("ffmpeg could not decode the picture")
    return a


def v1(path):
    fps = oneoff.probe(path)["fps"]
    return result(fps < MIN_FPS, f"{fps:.2f} fps (>= {MIN_FPS})")


def v4(path):
    n = sum(len(oneoff.black_times(decode(path, 108, 192, fps=30, seconds=t, start=a))) for a, t in windows(path))
    return result(n > 0, f"{n} frames under luma 20")


def op1(path):
    n = 0
    for a, t in windows(path):
        fr = decode(path, oneoff.W, oneoff.H, fps=30, seconds=t, start=a)
        mps = oneoff.motion_per_second(oneoff.changed_share(fr, lag=3), 30)
        n += sum(1 for x, y in oneoff.runs([v < oneoff.ALIVE for v in mps], 1) if y - x >= 2)
    return result(n > 0, f"{n} dead stretches of 2 s+")


def p3(path):
    fps = oneoff.probe(path)["fps"]
    mps = ar.motion_per_second(decode(path, 54, 96, seconds=6).astype(np.float32), fps)[:5]
    if not len(mps): return NA("shorter than 1 s")
    return result(mps.min() < ar.PACE["hook_floor"], f"lowest second of the first 5: {mps.min():.2f} (floor {ar.PACE['hook_floor']})")


def sound(measure):
    def run(path):
        if not oneoff.probe(path)["has_audio"]: return NA("no audio stream")
        with tempfile.TemporaryDirectory() as d:
            wav = Path(d) / "a.wav"
            subprocess.run(["ffmpeg", "-v", "error", "-threads", "1", "-i", str(path), "-vn", str(wav)], check=True)
            return measure(wav)
    return run


def _oa1(w):
    i = oneoff.loudness(w)[0]; return result(abs(i + 14) > 1, f"{i} LUFS (-14 +/- 1)")


def _oa2(w):
    tp = oneoff.loudness(w)[2]; return result(tp > -1.0, f"{tp} dBFS true peak (<= -1)")


def _oa4(w):
    s = oneoff.silences(w); return result(bool(s), f"{len(s)} silences of 0.5 s+")


def _looks3():
    for p in (LOOKS3, LOOKS3.parent, LOOKS3.parent / "looks2"):
        if str(p) not in sys.path: sys.path.insert(0, str(p))
    import checks3, facekit
    return checks3, facekit


def _frames(work):
    work = Path(work); info = work / "M3_info.json"; raw = work / "M3_frames.bin"
    if not (info.is_file() and raw.is_file()): return None
    infos = json.loads(info.read_text())["infos"]
    return infos, np.memmap(raw, np.uint8, "r").reshape(-1, 480, 270, 3)


def _sprite(fk, key):
    p = key.split("|")
    return fk.for_state(p[0], bool(int(p[1])), bool(int(p[2])), int(p[3]), int(p[4]))


def straight_edge(work):
    f = _frames(work)
    if f is None: return NA("no raw frames")
    infos, raw = f
    if not all(i.get("bm") for i in infos): return NA("these frames carry no body mask")
    C, fk = _looks3(); worst = 0.0; step = 1 if FULL else EDGE_STEP
    for k in range(0, len(raw), step):
        inf = infos[k]; spr = _sprite(fk, inf["key"]); cx, cy = inf["face"]
        xs = [p[0] for p in spr["px"]]; ys = [p[1] for p in spr["px"]]
        keep = (max(0, cy + min(ys) - 1), cy + max(ys) + 2, max(0, cx + min(xs) - 1), cx + max(xs) + 2)     # as run_m3.py
        worst = max(worst, C.straight_edge(np.array(raw[k]), C.unpack_mask(inf["bm"]), skip=keep)[0])
    return result(worst >= EDGE_LIMIT, f"longest straight tone edge {worst:.3f} of body width (< {EDGE_LIMIT}), every {step} frame(s)")


def face_tone(work):
    f = _frames(work)
    if f is None: return NA("no raw frames")
    if not all(i.get("bm") for i in f[0]): return NA("these frames carry no body mask")
    _looks3(); import run_face_tone
    r = run_face_tone.run(work)[0]
    return result(r["frames_failing"] > 0, f"{r['frames_failing']}/{r['frames']} frames fail, longest run {r['max_run']} px (<= 3)")


INSTRUMENTS = {"V1": v1, "V4": v4, "OP1": op1, "P3": p3, "OA1": sound(_oa1), "OA2": sound(_oa2), "OA4": sound(_oa4),
               "straight_edge": straight_edge, "face_tone": face_tone}
FRAME_INSTRUMENTS = {"straight_edge", "face_tone"}
PLUGIN_NOTE = ""


_GRADE = {}


def grade_reports(path):
    """gradechecks.analyze() for the whole file (--full) or for the three sample windows (stream copies; starts snap to keyframes)"""
    import gradechecks
    if (path, FULL) not in _GRADE:
        with tempfile.TemporaryDirectory() as d:
            out = []
            for i, (a, t) in enumerate(windows(path)):
                clip = path
                if t is not None:
                    clip = str(Path(d) / f"w{i}.mp4")
                    subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{a:.3f}", "-i", path, "-t", str(t), "-an", "-c", "copy", clip], check=True)
                out.append(gradechecks.analyze(clip))
        _GRADE[(path, FULL)] = out
    return _GRADE[(path, FULL)]


def m1(path):
    shots = [s for r in grade_reports(path) for s in r["shots"] if s["m1_p95"] is not None]
    if not shots: return NA("no shot long enough")
    bad = [s for s in shots if s["m1_warn"]]
    v = (f"{len(bad)}/{len(shots)} shots over the bar, worst p95 {max(s['m1_p95'] for s in shots):.2f}, "
         f"worst 2 s window {max(s['m1_window_p95'] or 0 for s in shots):.2f}")
    return {"verdict": "warn" if bad else "pass", "value": v}


def i1(path):
    shots = [s for r in grade_reports(path) for s in r["shots"]]
    bad = [s for s in shots if not s["i1_production"]]
    hard = [s for s in bad if not s["i1_postable"]]
    v = (f"{len(bad)}/{len(shots)} shots fail Production ({len(hard)} also Postable); lowest p2 {min(s['p2'] for s in shots):.0f}, "
         f"highest p98 {max(s['p98'] for s in shots):.0f}")
    return {"verdict": "warn" if bad else "pass", "value": v}


def load_plugins():
    global PLUGIN_NOTE
    if not (HERE / "gradechecks.py").is_file():
        PLUGIN_NOTE = "gradechecks.py: not present"; return
    try:
        import gradechecks
        try:
            import cv2; cv2.setNumThreads(1)
        except ImportError:
            pass
        if callable(getattr(gradechecks, "analyze", None)):
            INSTRUMENTS.update(M1=m1, I1=i1); PLUGIN_NOTE = "gradechecks.py: analyze() plugged in as M1 and I1 (its own bars)"; return
        found = [getattr(gradechecks, n) for n in ("INSTRUMENTS", "REGISTRY", "CHECKS") if isinstance(getattr(gradechecks, n, None), dict)]
        names = []
        for d in found:
            for k, fn in d.items():
                if callable(fn) and k not in INSTRUMENTS: INSTRUMENTS[k] = fn; names.append(k)
        PLUGIN_NOTE = f"gradechecks.py: merged {names}" if names else "gradechecks.py: present but exposes no INSTRUMENTS/REGISTRY/CHECKS dict of functions; NOTHING merged"
    except Exception as e:  # another agent's half-written file must not stop the report
        PLUGIN_NOTE = f"gradechecks.py: import FAILED ({type(e).__name__}: {e})"


# ---------------------------------------------------------------- cache and running
def code_hash(name=""):
    """changes when an instrument's code can have changed: this file's instrument section and the modules that instrument calls"""
    own = Path(__file__).read_text(encoding="utf-8")
    h = hashlib.sha1(own[own.index("# ---------------------------------------------------------------- instruments built"):own.index("# ---------------------------------------------------------------- cache and")].encode())
    if name in FRAME_INSTRUMENTS: files = [LOOKS3 / n for n in ("checks3.py", "facekit.py", "palette3.py", "run_face_tone.py")]
    elif name.split("_")[0].upper() in ("M1", "I1"): files = [HERE / "gradechecks.py"]
    else: files = [HERE / "autoreview.py", HERE / "oneoff.py"]
    for f in files:
        if f.is_file(): h.update(f.read_bytes())
    return h.hexdigest()[:12]


def stamp(path):
    p = Path(path)
    files = sorted(p.glob("M3_[fi]*")) if p.is_dir() else [p]
    return ";".join(f"{f.name}:{f.stat().st_size}:{f.stat().st_mtime_ns}" for f in files)


class Runner:
    def __init__(self, instruments, cache_path=None):
        self.ins = instruments; self.path = cache_path; self.cache = {}
        if cache_path and cache_path.is_file():
            try: self.cache = json.loads(cache_path.read_text(encoding="utf-8"))
            except ValueError: print("cache unreadable: rebuilding")

    def names(self, wanted):
        return [n for n in self.ins if n == wanted or n.split("_")[0].upper() == wanted.upper()]

    def run(self, name, path):
        key = f"{name}|{path}|{stamp(path)}|{'full' if FULL else 'sampled'}|{code_hash(name)}"
        if key in self.cache: return self.cache[key]
        t0 = time.time()
        try:
            r = self.ins[name](str(path))
            r = {"verdict": str(r["verdict"]), "value": str(r.get("value", "")), "s": round(time.time() - t0, 1)}
            if r["verdict"] not in ("pass", "fail", "warn", "n/a"): raise ValueError(f"unknown verdict {r['verdict']!r}")
        except Exception as e:                              # a crashed instrument is an error, never a pass, and is not cached
            return {"verdict": "error", "value": f"{type(e).__name__}: {e}"[:200]}
        self.cache[key] = r
        if self.path:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            self.path.write_text(json.dumps(self.cache), encoding="utf-8")
        return r


def resolve(pattern, root):
    hits = sorted(glob.glob(str(Path(root) / pattern)))
    return hits[0] if hits else None


def judge(case, runner, root):
    """-> (outcome, {name: result} for the criterion). Outcomes: hit, miss, ok, false alarm, no instrument, missing, error."""
    video = resolve(case["path"], root)
    frames = resolve(case["frames"], root) if case.get("frames") else None
    names = [n for w in case["instruments"] for n in runner.names(w)]
    if video is None or (any(n in FRAME_INSTRUMENTS for n in names) and frames is None):
        return "missing", {}
    res = {n: runner.run(n, frames if n in FRAME_INSTRUMENTS else video) for n in names}
    flagged = any(r["verdict"] in ("fail", "warn") for r in res.values())
    ran = any(r["verdict"] in ("pass", "fail", "warn") for r in res.values())
    errored = any(r["verdict"] == "error" for r in res.values())
    if case["expect"] == "fail":
        out = "hit" if flagged else "error" if errored else "miss" if ran else "no instrument"
    else:
        out = "false alarm" if flagged else "error" if errored else "ok" if ran else "no instrument"
        unmet = [w for w in case["instruments"] if not any(res[n]["verdict"] in ("pass", "fail", "warn") for n in runner.names(w))]
        if out == "ok" and unmet: res["not run"] = {"verdict": "n/a", "value": "no instrument for " + ", ".join(unmet)}
    return out, res


def general(case, runner, root):
    """every whole-video instrument, for 'also flagged' and the ranking"""
    video = resolve(case["path"], root)
    if video is None: return None
    return {n: runner.run(n, video) for n in runner.ins if n not in FRAME_INSTRUMENTS}


def rank(better, worse):
    """compare the two renders on the instruments that ran on BOTH; fewer flags should mean the better render"""
    if better is None or worse is None: return "missing", ""
    ran = lambda r: r["verdict"] in ("pass", "fail", "warn")
    both = [n for n in better if n in worse and ran(better[n]) and ran(worse[n])]
    if not both: return "no instrument", ""
    a = [n for n in both if better[n]["verdict"] != "pass"]; b = [n for n in both if worse[n]["verdict"] != "pass"]
    state = "ordered" if len(a) < len(b) else "INVERTED" if len(a) > len(b) else "tie"
    return state, f"better flags {a or '-'}, worse flags {b or '-'} (of {len(both)} shared)"


def report(data, runner, root, out=print):
    t0 = time.time(); rows = []; gen = {}
    for c in data["cases"]:
        o, res = judge(c, runner, root)
        k = resolve(c["path"], root)
        if k not in gen: gen[k] = general(c, runner, root)
        rows.append((c, o, res, gen[k]))
    order = ["hit", "miss", "false alarm", "ok", "no instrument", "missing", "error"]
    for o in order:
        sel = [r for r in rows if r[1] == o]
        out(f"\n== {o.upper()} ({len(sel)})")
        for c, _, res, g in sel:
            out(f"  {c['id']:16s} {c['date']}  {c['verdict']}: {c['note']}  [{c['criterion']}]")
            if o == "missing": out(f"      file not found: {c['path']}" + (f" / {c['frames']}" if c.get("frames") else ""))
            for n, r in res.items(): out(f"      {n}: {r['verdict']} - {r['value']}")
            other = [n for n, r in (g or {}).items() if r["verdict"] in ("fail", "warn", "error") and n not in res]
            if other: out("      also flagged, not this criterion: " + ", ".join(f"{n}={g[n]['verdict']}" for n in other))
    out("\n== EXPECTED RANKING (better > worse)")
    by = {c["id"]: g for c, _, _, g in rows}
    for p in data.get("ranking", []):
        s, why = rank(by.get(p["better"]), by.get(p["worse"]))
        out(f"  {s:13s} {p['better']} > {p['worse']} ({p['why']}) {why}")
    known = [(c, o) for c, o, _, _ in rows if c.get("known_miss")]
    if known:
        out("\n== KNOWN MISSES FROM THE STANDARD, as measured in this run")
        for c, o in known:
            out(f"  {'reproduced' if o == 'miss' else 'NOT reproduced (' + o + ')'}: {c['known_miss']}")
    out(f"\n{len(rows)} cases: " + ", ".join(f"{sum(r[1] == o for r in rows)} {o}" for o in order))
    out(f"not in the set: {sum(u['rows'] for u in data.get('unmapped', []))} ledger rows (see 'unmapped' in regression.json)")
    out(f"{PLUGIN_NOTE}. mode: {'full' if FULL else 'sampled (see --help)'}. {time.time() - t0:.0f} s. Reporter only: warns, never blocks.")
    return {c["id"]: o for c, o, _, _ in rows}


# ---------------------------------------------------------------- selftest
def selftest():
    fails = []; ran = []

    def ok(name, cond, detail):
        ran.append(name); print(f"{'PASS' if cond else 'FAIL'}  {name}: {detail}")
        if not cond: fails.append(name)

    with tempfile.TemporaryDirectory(prefix="regression_selftest_") as d:
        d = Path(d)
        def clip(name, src):
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", src, "-pix_fmt", "yuv420p", "-c:v", "libx264", str(d / name)], check=True)
        clip("black.mp4", "color=c=black:s=108x192:r=60:d=2")            # planted: black picture
        clip("good.mp4", "testsrc2=s=108x192:r=60:d=2")                  # nothing V4 or V1 can see
        clip("slow.mp4", "testsrc2=s=108x192:r=30:d=2")                  # planted: 30 fps

        def boom(path): raise RuntimeError("planted crash")
        ins = dict(INSTRUMENTS, boom=boom)
        r = Runner(ins, d / "cache.json")
        case = lambda f, names, expect="fail": {"id": f, "path": f, "date": "-", "verdict": "-", "note": "-", "criterion": "-", "instruments": names, "expect": expect}
        for label, c, want in (("T1 a planted black clip is a HIT", case("black.mp4", ["V4"]), "hit"),
                               ("T2 a planted 30 fps clip is a HIT", case("slow.mp4", ["V1"]), "hit"),
                               ("T3 a rejected render that passes is a MISS", case("good.mp4", ["V4", "V1"]), "miss"),
                               ("T4 an absent file is MISSING, not a pass", case("nope.mp4", ["V4"]), "missing"),
                               ("T5 an absent file expected to pass is MISSING, not ok", case("nope.mp4", ["V4"], "pass"), "missing"),
                               ("T6 an unbuilt criterion is NO INSTRUMENT", case("good.mp4", ["M7"]), "no instrument"),
                               ("T7 a clean accepted clip is ok", case("good.mp4", ["V4"], "pass"), "ok"),
                               ("T8 a flagged accepted clip is a false alarm", case("black.mp4", ["V4"], "pass"), "false alarm"),
                               ("T9 a crashing instrument is an error, not a pass", case("good.mp4", ["boom"], "pass"), "error"),
                               ("T10 a frame check without frames is MISSING", dict(case("good.mp4", ["face_tone"]), frames="nowhere"), "missing"),
                               ("T11 a frame check on an empty folder is NO INSTRUMENT", dict(case("good.mp4", ["face_tone"]), frames="."), "no instrument")):
            got = judge(c, r, d)[0]; ok(label, got == want, f"{got} (want {want})")
        lines = []
        report({"cases": [case("black.mp4", ["V4"]), case("good.mp4", ["V4"]), case("nope.mp4", ["V4"])],
                "ranking": [{"better": "good.mp4", "worse": "black.mp4", "why": "-"}, {"better": "black.mp4", "worse": "good.mp4", "why": "-"},
                            {"better": "good.mp4", "worse": "nope.mp4", "why": "-"}]}, r, d, out=lines.append)
        text = "\n".join(lines)
        ok("T12 the report prints hit, miss and missing apart", all(f"== {s} (1)" in text for s in ("HIT", "MISS", "MISSING")), "one of each")
        states = [l.split()[0] for l in lines if " > " in l and "(-)" in l]
        ok("T13 ranking: right order, inverted order, absent file", states == ["ordered", "INVERTED", "missing"], str(states))
        before = r.run("V4", d / "good.mp4")["verdict"]
        (d / "good.mp4").write_bytes((d / "black.mp4").read_bytes())
        after = r.run("V4", d / "good.mp4")["verdict"]
        ok("T14 the cache is dropped when the file changes", (before, after) == ("pass", "fail"), f"{before} -> {after}")
        # sampled mode: black at 9-11 s of a 20 s clip sits in the middle window; black at 5-6 s sits in no window
        for name, a, b in (("mid.mp4", 9, 11), ("gap.mp4", 5, 6)):
            clip(name, f"testsrc2=s=108x192:r=30:d=20,drawbox=color=black:t=fill:enable='between(t,{a},{b})'")
        got = [r.run("V4", d / n)["verdict"] for n in ("mid.mp4", "gap.mp4")]
        ok("T15 sampling finds a fault inside a window and misses one outside (the documented cost)", got == ["fail", "pass"], str(got))
        load_plugins()
        if "M1" in INSTRUMENTS:
            clip("clipped.mp4", "color=c=white:s=270x480:r=30:d=2,drawbox=x=0:y=0:w=135:h=480:color=black:t=fill")   # planted: p2 0, p98 255
            got = Runner(INSTRUMENTS).run("I1", d / "clipped.mp4")["verdict"]
            ok("T16 the gradechecks plug-in flags a planted clipped frame", got == "warn", got)
        else:
            print(f"SKIP  T16 gradechecks plug-in: {PLUGIN_NOTE}")
    print(f"\n{len(ran) - len(fails)}/{len(ran)} passed")
    return 1 if fails else 0


def main():
    global FULL
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--full", action="store_true"); ap.add_argument("--selftest", action="store_true")
    a = ap.parse_args()
    if a.selftest: return selftest()
    FULL = a.full
    load_plugins()
    report(json.loads(CASES.read_text(encoding="utf-8")), Runner(INSTRUMENTS, CACHE), ROOT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
