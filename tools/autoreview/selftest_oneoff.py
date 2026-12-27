#!/usr/bin/env python3
"""selftest_oneoff.py: the one-off mode's checks (oneoff.py), each proven on a planted fault (ROADMAP A24, 2026-11-24).

Imported and run by selftest.py (so tools/guards G4 runs it); also runnable alone. A clean 4 s synthetic reel passes; every planted
fault fails exactly the check that names it. Frames are 270x480 so this takes seconds; the logic is the same as at 1080x1920.
"""
from __future__ import annotations

import re, subprocess, sys, wave
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import oneoff as oo  # noqa: E402

SR, FPS, SECS, SIZE = 48000, 30, 4, (270, 480)


def write_wav(path, x):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())


def lufs_of(path):
    c = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    return float(re.search(r"I:\s*(-?[\d.]+) LUFS", c[c.rfind("Summary"):]).group(1))


def clip(tmp, name, moving=lambda f: True, black=(), frozen=(), size=SIZE, gain_db=0.0, clipped=False, gap=None, lead_silence=0.0, fade=True, dark_first=False):
    """a 4 s reel: busy blocks and a 12x12 square moving 2 px a frame (= a 48 px square on a 1080 page: a small thing on a still page)"""
    w, h = size; rng = np.random.default_rng(5); pal = rng.integers(40, 230, (12, 3)).astype(np.uint8)
    base = np.kron(pal[rng.integers(0, 12, (h // 40 + 1, w // 30 + 1))], np.ones((40, 30, 1), np.uint8))[:h, :w].copy()
    frames = []
    for f in range(FPS * SECS):
        im = base.copy(); t = f / FPS; k = f; held = [a for a, b in frozen if a <= t < b]
        if held: k = int(held[0] * FPS)                                    # the square holds still and nothing else moves
        if moving(f) or held:
            x = 10 + (k * 2) % (w - 40); im[h // 2:h // 2 + 12, x:x + 12] = 255
        if any(a <= t < b for a, b in black) or (dark_first and f < 3): im[:] = 0
        frames.append(im.tobytes())
    tt = np.arange(SECS * SR) / SR
    au = (np.sin(2 * np.pi * 220 * tt) + 0.7 * np.sin(2 * np.pi * 330 * tt) + 0.5 * np.sin(2 * np.pi * 495 * tt)) * (0.75 + 0.25 * np.sin(2 * np.pi * 2 * tt))
    if lead_silence: au[:int(lead_silence * SR)] = 0
    if gap: au[int(gap[0] * SR):int(gap[1] * SR)] = 0
    if fade: au[-int(0.4 * SR):] *= np.linspace(1, 0, int(0.4 * SR))
    write_wav(tmp / "x.wav", au * 0.1)
    y = au * 0.1 * 10 ** ((-14 - lufs_of(tmp / "x.wav") + gain_db) / 20)
    write_wav(tmp / "x.wav", np.clip(y * (3.0 if clipped else 1.0), -1, 1))
    out = tmp / f"{name}.mp4"
    pr = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", str(FPS), "-i", "-", "-i", str(tmp / "x.wav"),
                           "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-t", str(SECS), str(out)], stdin=subprocess.PIPE)
    for fb in frames: pr.stdin.write(fb)
    pr.stdin.close(); pr.wait()
    return out


def run_tests(tmp, ok):
    """ok(name, cond, detail) is selftest.py's reporter"""
    beats = {"dur": 4.0, "beats": [{"id": 0, "t": 0.0, "caption": "WATER BOILS AT|*100C*. RIGHT?"}, {"id": 1, "t": 2.0, "caption": "CLIMB. AIR GETS|*THINNER*"}]}

    def verdict(video, b=beats, expect=SIZE):
        r = oo.analyse(video, b, expect); return {c["id"]: c for c in r["checks"]}, r

    clean = clip(tmp, "clean"); cc, cr = verdict(clean)
    blockers = [i for i, c in cc.items() if not c["pass"] and c["blocker"]]
    ok("T12 one-off: a clean small-motion reel passes every blocking check", cr["verdict"] == "PASS" and not blockers,
       f"{cr['verdict']}; blocking failures {blockers or 'none'}; not passing at all: {[i for i, c in cc.items() if not c['pass']]}")
    share = oo.changed_share(oo.decode(clean), 3); mps = oo.motion_per_second(share)
    old = float(np.abs(np.diff(oo.decode(clean)[:30].astype(np.float32), axis=0)).mean())      # the story-reel P2 / filmcheck M1 kind of measure
    ok("T13 the motion instrument sees a 48 px thing on a still page that a whole-frame mean calls dead", mps.min() >= oo.ALIVE and old < 0.5,
       f"changed-pixel share {mps.min():.3%} (alive >= {oo.ALIVE:.2%}); whole-frame mean change {old:.2f} (dead < 0.5)")
    sc, _ = verdict(clip(tmp, "still", moving=lambda f: False))
    ok("T14 a still page fails OP1, OP2, OV5 and OH2", not sc["OP1"]["pass"] and not sc["OP2"]["pass"] and not sc["OV5"]["pass"] and not sc["OH2"]["pass"],
       f"OP1 {sc['OP1']['value']}; OV5 {sc['OV5']['value']}; OH2 {sc['OH2']['value']}")
    lc, _ = verdict(clip(tmp, "late", moving=lambda f: f >= 40))
    ok("T15 motion that starts after the first second fails OH2 only (OP1, OV4 stay clean)", not lc["OH2"]["pass"] and lc["OP1"]["pass"] and lc["OV4"]["pass"],
       f"OH2 {lc['OH2']['value']}; OP1 {lc['OP1']['value']}")
    bc, _ = verdict(clip(tmp, "black", black=[(1.5, 2.0)]))
    ok("T16 a black half second fails OV4", not bc["OV4"]["pass"] and cc["OV4"]["pass"], bc["OV4"]["value"])
    zc, _ = verdict(clip(tmp, "frozen", frozen=[(1.0, 2.0)]))
    ok("T17 a held picture for a second fails OV5 (the clean clip does not)", not zc["OV5"]["pass"] and cc["OV5"]["pass"], f"{zc['OV5']['value']} vs clean {cc['OV5']['value']}")
    dc, _ = verdict(clip(tmp, "dark0", dark_first=True))
    ok("T18 a black first frame fails OH1", not dc["OH1"]["pass"] and cc["OH1"]["pass"], f"{dc['OH1']['value']} vs clean {cc['OH1']['value']}")
    bgc, _ = verdict(clip(tmp, "big", size=(540, 960)))
    ok("T19 the wrong size fails OV1 (and a 270x480 clip fails the real 1080x1920 default)", not bgc["OV1"]["pass"] and not oo.analyse(clean, beats)["checks"][0]["pass"],
       f"{bgc['OV1']['value']} vs expected {SIZE[0]}x{SIZE[1]}")
    qc, _ = verdict(clip(tmp, "quiet", gain_db=-8))
    ok("T20 a reel 8 dB too quiet fails OA1", not qc["OA1"]["pass"] and cc["OA1"]["pass"], f"{qc['OA1']['value']} vs clean {cc['OA1']['value']}")
    lcc, _ = verdict(clip(tmp, "clipped", clipped=True))
    ok("T21 a clipped mix fails OA2 (true peak)", not lcc["OA2"]["pass"] and cc["OA2"]["pass"], f"{lcc['OA2']['value']} vs clean {cc['OA2']['value']}")
    gp = clip(tmp, "gap", gap=(1.0, 2.0)); gc, _ = verdict(gp)
    ok("T22 a 1 s silence fails OA4, unless the beat sheet allows it", not gc["OA4"]["pass"] and verdict(gp, dict(beats, silence_ok=[[1.0, 2.0]]))[0]["OA4"]["pass"], gc["OA4"]["value"])
    lsc, _ = verdict(clip(tmp, "lead", lead_silence=0.6))
    ok("T23 no sound in the first half second fails OA5", not lsc["OA5"]["pass"] and cc["OA5"]["pass"], f"{lsc['OA5']['value']} vs clean {cc['OA5']['value']}")
    nc, _ = verdict(clip(tmp, "nofade", fade=False))
    ok("T24 a sound cut at full level warns on OA6 (the faded clean clip does not)", not nc["OA6"]["pass"] and not nc["OA6"]["blocker"] and cc["OA6"]["pass"],
       f"{nc['OA6']['value']} vs clean {cc['OA6']['value']}")
    nine = dict(beats, beats=[dict(beats["beats"][0], caption="THE WATER ON THIS MOUNTAIN BOILS AT *LESS* THAN YOU THINK 100?"), beats["beats"][1]])
    n9 = verdict(clean, nine)[0]["OT1"]
    ok("T25 a twelve-word beat fails OT1; the clean sheet passes; extra_text is counted", not n9["pass"] and cc["OT1"]["pass"] and oo.beat_words({"caption": "A|*B* C", "extra_text": "D E"}) == 5, n9["value"])
    boxed = dict(beats, beats=[dict(beats["beats"][0], caption_box=[40, 1700, 1000, 150]), dict(beats["beats"][1], caption_box=[100, 800, 880, 200])])
    bx = verdict(clean, boxed, expect=SIZE)[0]["OT2"]
    ok("T26 a caption box in the platform-UI zone or the side margin fails OT2; a safe box does not", not bx["pass"] and "beat 0" in bx["value"] and "beat 1" not in bx["value"]
       and oo.box_problem([100, 800, 880, 200]) is None, bx["value"])
    nohook = dict(beats, beats=[dict(beats["beats"][0], caption="CLIMB WITH ME"), dict(beats["beats"][1], t=3.0, caption="HOW HIGH?")])
    nh = verdict(clean, nohook)[0]["OH3"]
    ok("T27 no number or question by ~1 s fails OH3 (a question at 3 s is too late)", not nh["pass"] and cc["OH3"]["pass"], nh["value"])


if __name__ == "__main__":
    import tempfile
    fails = []
    def ok(name, cond, detail):
        print(f"{'PASS' if cond else 'FAIL'}  {name}: {detail}")
        if not cond: fails.append(name)
    run_tests(Path(tempfile.mkdtemp(prefix="oneoff_selftest_")), ok)
    print(f"ONEOFF SELFTEST {'PASS' if not fails else 'FAIL: ' + ', '.join(fails)}")
    sys.exit(1 if fails else 0)
