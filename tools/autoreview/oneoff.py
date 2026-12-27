#!/usr/bin/env python3
"""oneoff.py — the auto-reviewer's one-off mode: a loose mp4 plus its beat-sheet JSON. No films/<slug> folder, no story-reel plan,
no narrator, no voice stems. Deterministic: same file, same verdict.

    python tools/autoreview/autoreview.py --one-off agency/workspace/pixel/kettle/v2/kettle_v2_newsound.mp4 \
        --beats agency/pixel/beats/kettle_v2.json          # report written next to the mp4: <name>_autoreview.md / .json

Written 2026-11-24 for ROADMAP A24 (the chain's autoreview stage had nothing to run on a one-off reel; rule 7's first gate).
Runs every check that needs no plan and no voice:

  picture  OV1 size, OV2 frame rate, OV3 duration, OV4 black frames, OV5 frozen picture
  motion   OP1 no dead stretch, OP2 no dead second, OP3 per-second motion table (the instrument below)
  sound    OA1 loudness, OA2 true peak, OA3 loudness range, OA4 silences, OA5 sound at the start, OA6 the end, OA7 sound and picture length
  text     OT1 at most 7 words on screen per beat (GOAL T1), OT2 caption safe areas (only if the beat sheet gives a box)
  hook     OH1 something on screen at frame 0, OH2 motion in the first second, OH3 a number or a question by ~1 s

The motion instrument. filmcheck M1 and the story-reel P2 take the mean absolute change of the whole picture, downscaled to 54x96.
A small thing moving on a still page changes a few hundred pixels out of 130 000 and averages to ~0.2: both call that second
dead (the film-critic's finding on the kettle reels; ROADMAP "filmcheck M1 for 2D styles"). This one decodes to 270x480, compares
frames 0.1 s apart (a pixel-art sprite stepping at 12 fps still differs across 0.1 s), and counts the SHARE OF PIXELS THAT CHANGED
(a change of 12 grey levels or more). The per-second value is the median over the second's pairs, so one caption popping in does
not make a still second look alive and one cut does not make a calm one look busy. Dead = under 0.05% of pixels (65 px).

What it does NOT see: it takes the beat sheet's captions as the text on screen (no OCR), so text drawn by the film that is not in
the sheet is not counted (add an `extra_text` string to a beat to count it); a shimmering background hides a frozen subject; and it
says nothing about whether the reel is good (faces, motion quality, taste: the user and the film-critic).

Beat sheet fields used (all optional but `beats`): dur, beats[].t, .caption ('|' = line break, '*' = emphasis), .extra_text, .caption_box
[x, y, w, h] in 1080x1920 pixels (or a top-level caption_box), silence_ok [[t0, t1]], post.* (ready.py).
"""
from __future__ import annotations

import json, re, subprocess
from pathlib import Path

import numpy as np

W, H = 270, 480                       # decode size for every picture measure
LAG_S = 0.1                           # frames compared this far apart
CHANGED = 12                          # grey levels that count as a changed pixel
ALIVE = 0.0005                        # share of changed pixels a living second must show (65 px of 129 600)
FROZEN_PX = 5                         # a pair of consecutive frames with this few changed pixels (|d| >= 3) is identical
SAFE = {"side": 0.05, "top": 0.08, "bottom": 0.18}   # fractions of the frame; bottom ~18% is covered by the platform UI (GOAL T4); side/top are ours
MAX_WORDS = 7                         # GOAL T1


def sh(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")


# ---------------------------------------------------------------------------------------------- measures (each has a planted-fault test in selftest.py)
def probe(video):
    r = json.loads(sh(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate,duration", "-show_entries", "format=duration",
                       "-of", "json", str(video)]).stdout)
    v = next(s for s in r["streams"] if s["codec_type"] == "video"); a = next((s for s in r["streams"] if s["codec_type"] == "audio"), None)
    n, d = map(int, v["r_frame_rate"].split("/"))
    return {"w": v["width"], "h": v["height"], "fps": n / d, "vdur": float(v.get("duration") or r["format"]["duration"]),
            "adur": float(a["duration"]) if a and a.get("duration") else None, "has_audio": a is not None}


def decode(video, fps=30):
    """every frame at 30 fps, 270x480 grey, uint8: (n, 480, 270)"""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-vf", f"fps={fps},scale={W}:{H}:flags=area,format=gray", "-f", "rawvideo", "-"],
                         capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, H, W)


def changed_share(frames, lag=3, thr=CHANGED):
    """share of pixels that changed by >= thr grey levels between frame i and frame i+lag, one value per i"""
    return np.array([float((np.abs(frames[i + lag].astype(np.int16) - frames[i].astype(np.int16)) >= thr).mean()) for i in range(len(frames) - lag)])


def motion_per_second(share, fps=30):
    """median changed-share over each whole second's frame pairs"""
    return np.array([float(np.median(share[int(s * fps):int((s + 1) * fps)])) for s in range(len(share) // fps)])


def runs(flags, fps=30):
    """[(t0, t1)] of consecutive True flags, in seconds"""
    out, i, n = [], 0, len(flags)
    while i < n:
        if flags[i]:
            j = i
            while j < n and flags[j]: j += 1
            out.append((i / fps, j / fps)); i = j
        else:
            i += 1
    return out


def frozen_runs(frames, fps=30, min_s=0.5):
    """stretches where the WHOLE picture is identical from frame to frame for at least min_s"""
    same = np.array([int((np.abs(frames[i + 1].astype(np.int16) - frames[i].astype(np.int16)) >= 3).sum()) <= FROZEN_PX for i in range(len(frames) - 1)])
    return [(a, b) for a, b in runs(same, fps) if b - a >= min_s]


def black_times(frames, fps=30, floor=20):
    return [round(i / fps, 2) for i, f in enumerate(frames) if f.mean() < floor]


def caption_words(caption):
    """'WATER BOILS AT|*100°C*. RIGHT?' -> 5 words (a number with its unit is one word)"""
    return re.findall(r"\S+", (caption or "").replace("|", " ").replace("*", ""))   # '*' is emphasis only: no gap, so '*IT*?' is one word


def beat_words(beat):
    return len(caption_words(beat.get("caption"))) + len(caption_words(beat.get("extra_text")))


def box_problem(box, w=1080, h=1920):
    """why a caption box [x, y, w, h] is not in the safe area, or None"""
    x, y, bw, bh = box; why = []
    if x < SAFE["side"] * w: why.append(f"left edge {x:.0f} px inside the {SAFE['side'] * w:.0f} px side margin")
    if x + bw > (1 - SAFE["side"]) * w: why.append(f"right edge {x + bw:.0f} px past {(1 - SAFE['side']) * w:.0f}")
    if y < SAFE["top"] * h: why.append(f"top {y:.0f} px above {SAFE['top'] * h:.0f}")
    if y + bh > (1 - SAFE["bottom"]) * h: why.append(f"bottom {y + bh:.0f} px below {(1 - SAFE['bottom']) * h:.0f} (platform UI)")
    return "; ".join(why) or None


def loudness(video):
    r = sh(["ffmpeg", "-hide_banner", "-nostats", "-i", str(video), "-af", "ebur128=peak=true", "-f", "null", "-"]).stderr
    tail = r[r.rfind("Summary"):]
    g = lambda k: float(re.search(k + r":\s*(-?[\d.]+)", tail).group(1))
    return g("I"), g("LRA"), g("Peak")


def silences(video, floor_db=-50, min_s=0.5):
    r = sh(["ffmpeg", "-hide_banner", "-nostats", "-i", str(video), "-af", f"silencedetect=noise={floor_db}dB:d={min_s}", "-f", "null", "-"]).stderr
    st = [float(x) for x in re.findall(r"silence_start: (-?[\d.]+)", r)]; en = [float(x) for x in re.findall(r"silence_end: (-?[\d.]+)", r)]
    dur = sh(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(video)]).stdout
    total = float(dur or 0)
    return [(max(0.0, s), en[i] if i < len(en) else total) for i, s in enumerate(st)]


def audio_mono(video):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-ac", "1", "-ar", "48000", "-f", "s16le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float64) / 32768, 48000


def rms_db(x):
    return 20 * np.log10(max(float(np.sqrt((x ** 2).mean())) if len(x) else 0.0, 1e-9))


# ---------------------------------------------------------------------------------------------- the review
def analyse(video, beats, expect=(1080, 1920)):
    """-> {"verdict", "checks": [...], "per_second": [...], "beats": [...]}; beats is the parsed beat-sheet dict ({} if none)"""
    R = []
    chk = lambda cid, name, ok, value, limit, source, blocker=True: R.append(
        {"id": cid, "name": name, "pass": bool(ok), "value": value, "limit": limit, "source": source, "blocker": blocker})
    info = probe(video); fr = decode(video); fps = 30; n = len(fr); bl = beats.get("beats", []); dur_sheet = beats.get("dur")
    share = changed_share(fr, lag=round(LAG_S * fps)); mps = motion_per_second(share, fps)
    ig = "docs/INSTAGRAM_SPECS.md; ig_check.py"

    # picture
    chk("OV1", "Size", (info["w"], info["h"]) == tuple(expect), f"{info['w']}x{info['h']}", f"{expect[0]}x{expect[1]}", "GOAL.md; " + ig)
    chk("OV2", "Frame rate", info["fps"] >= 30, f"{info['fps']:.2f} fps", ">= 30 (Meta 24-60)", ig)
    chk("OV2b", "Frame rate for smooth motion", info["fps"] >= 50, f"{info['fps']:.2f} fps", ">= 50",
        "the user 2026-11-16: 'it feels stop motion at points, maybe we need higher fps' (story reels are 60 fps)", blocker=False)
    ok_len = 3.0 <= info["vdur"] <= 90.0 and (dur_sheet is None or abs(info["vdur"] - dur_sheet) <= 0.1)
    chk("OV3", "Duration", ok_len, f"{info['vdur']:.2f} s" + (f" vs beat sheet {dur_sheet} s" if dur_sheet is not None else " (no dur in the beat sheet)"),
        "3-90 s, and within 0.1 s of the beat sheet's dur", ig + "; the picture is cut to the beat sheet")
    dark = black_times(fr, fps)
    chk("OV4", "No black frames", not dark, f"darkest {min(f.mean() for f in fr):.1f}" + (f"; {len(dark)} frames under 20 from {dark[0]} s" if dark else ""),
        "mean luma >= 20 on every frame", "ERR-0014 (NaN normals blacked out 1.0-1.4 s)")
    frz = frozen_runs(fr, fps)
    chk("OV5", "No frozen picture", not frz, "; ".join(f"{a:.1f}-{b:.1f} s" for a, b in frz[:5]) or "none",
        "no 0.5 s stretch where the whole frame is identical", "reel-builder skill: 'no frozen beats'; filmcheck M1 (whole frame)")

    # motion: the instrument that sees a small thing moving on a still page
    dead = [i for i, v in enumerate(mps) if v < ALIVE]
    stretch = [(a, b) for a, b in runs([v < ALIVE for v in mps], 1) if b - a >= 2]
    chk("OP1", "No dead stretch of 2 s or more", not stretch, "; ".join(f"{a:.0f}-{b:.0f} s" for a, b in stretch) or f"{len(dead)} dead seconds, longest run under 2 s",
        f"no 2 s run under {ALIVE:.2%} of pixels changing", "ROADMAP 'filmcheck M1 for 2D styles' + A24: M1 and P2 cannot see a small element moving on a still page; this counts changed pixels (270x480, 0.1 s apart)")
    chk("OP2", "Something moves every second", not dead, f"{len(dead)}/{len(mps)} dead seconds" + (f" at {dead[:8]} s" if dead else f"; quietest {mps.min():.2%}, median {np.median(mps):.2%}"),
        f"every second >= {ALIVE:.2%} of pixels changing", "same as OP1; the story-reel P2 (warns there too)", blocker=False)

    # sound
    if not info["has_audio"]:
        chk("OA0", "Has sound", False, "no audio stream", "one AAC track", "ig_check.py: 'a reel with no sound is not ours'")
    else:
        I, LRA, TP = loudness(video)
        chk("OA1", "Loudness", abs(I + 14) <= 1, f"{I} LUFS", "-14 +/- 1", "GOAL.md")
        chk("OA2", "True peak", TP <= -1.0, f"{TP} dBFS", "<= -1.0", "GOAL.md")
        chk("OA3", "Loudness range", LRA <= 5, f"{LRA} LU", "<= 5", "GOAL.md (written for narrated reels; a music drop on purpose can exceed it, so a warning here)", blocker=False)
        ok_s = beats.get("silence_ok", []); sil = [(a, b) for a, b in silences(video) if not any(a >= x0 - 0.05 and b <= x1 + 0.05 for x0, x1 in ok_s)]
        chk("OA4", "No silence of half a second or more", not sil, "; ".join(f"{a:.2f}-{b:.2f} s" for a, b in sil[:5]) or "none under -50 dBFS for 0.5 s",
            "no 0.5 s run under -50 dBFS (unless the beat sheet's silence_ok lists it)", "the user 2026-11-16: 'we shouldn't have more than half a second gap ... the gaps give the user a way to scroll'")
        x, sr = audio_mono(video); head = rms_db(x[:int(0.5 * sr)]); tail = rms_db(x[-int(0.05 * sr):])
        chk("OA5", "Sound from the first half second", head > -45, f"{head:.1f} dBFS over 0-0.5 s", "> -45 dBFS", "virality skill: hook; GOAL 'hook in frame 1'")
        chk("OA6", "The end is faded, not cut", tail <= -30, f"last 50 ms {tail:.1f} dBFS", "<= -30 dBFS (a cut at full level clicks)", "ERR-0017 era sound review: abrupt ends; provisional", blocker=False)
        if info["adur"] is not None:
            chk("OA7", "Picture and sound the same length", abs(info["vdur"] - info["adur"]) <= 1 / info["fps"] + 0.02, f"video {info['vdur']:.3f} s, audio {info['adur']:.3f} s",
                "within a frame", "MEMORY: never -shortest, check both")

    # text, from the beat sheet (no OCR)
    if bl:
        over = [f"beat {b.get('id', i)} at {b.get('t', 0):.1f} s: {beat_words(b)} words" for i, b in enumerate(bl) if beat_words(b) > MAX_WORDS]
        chk("OT1", "At most 7 words on screen per beat", not over, "; ".join(over) or f"most {max(beat_words(b) for b in bl)} words over {len(bl)} beats",
            f"<= {MAX_WORDS} (captions + extra_text per beat; text not in the sheet is not counted)", "GOAL T1 (the user, 2026-11-15): strictly; caption words only, never OCR'd")
        boxes = [(b.get("id", i), b.get("caption_box") or beats.get("caption_box")) for i, b in enumerate(bl)]; boxes = [(i, bx) for i, bx in boxes if bx]
        if boxes:
            bad = [f"beat {i}: {box_problem(bx)}" for i, bx in boxes if box_problem(bx)]
            chk("OT2", "Captions inside the safe area", not bad, "; ".join(bad) or f"{len(boxes)} boxes inside", f"x {SAFE['side']:.0%} margins, top {SAFE['top']:.0%}, bottom {SAFE['bottom']:.0%} clear",
                "GOAL T4 (bottom ~18% is covered by the platform UI)")
        else:
            chk("OT2", "Captions inside the safe area", True, "n/a: the beat sheet gives no caption_box", "-", "GOAL T4; give each beat a caption_box to measure it", blocker=False)
    else:
        chk("OT1", "At most 7 words on screen per beat", False, "no beats in the beat sheet", "a beat list", "GOAL T1")

    # the hook
    f0 = fr[0].astype(np.float32)
    chk("OH1", "Something on screen at frame 0", float(f0.std()) >= 10 and float(f0.mean()) >= 20, f"luma {f0.mean():.0f}, spread {f0.std():.0f}",
        "spread >= 10 and mean >= 20 (not black, not a flat colour)", "GOALS G3 'hook in frame 1'; virality skill hook #1")
    chk("OH2", "Motion in the first second", len(mps) > 0 and mps[0] >= ALIVE, f"{mps[0]:.2%} of pixels" if len(mps) else "no full second", f">= {ALIVE:.2%}",
        "virality skill hook #1 (the first second moves); measured with the changed-pixel instrument, so small motion counts")
    early = [b for b in bl if b.get("t", 99) <= 1.2 and (re.search(r"\d", b.get("caption", "")) or "?" in b.get("caption", ""))]
    chk("OH3", "A number or a question by about 1 s", bool(early), (f"beat {early[0].get('id', '?')} at {early[0]['t']:.1f} s: {early[0]['caption'].replace('|', ' ').replace('*', '')}" if early
        else "no beat at or before 1.2 s with a digit or '?'"), "a caption with a digit or '?' at t <= 1.2 s", "virality skill: the claim or question lands by ~1.2-1.6 s; GOALS G3 'a number readout'")

    fails = [r for r in R if not r["pass"] and r["blocker"]]
    per_second = [{"s": i, "changed_share": round(float(v), 5), "alive": bool(v >= ALIVE)} for i, v in enumerate(mps)]
    bt = []
    for i, b in enumerate(bl):
        t0 = b.get("t", 0); t1 = bl[i + 1]["t"] if i + 1 < len(bl) else info["vdur"]
        a, z = int(t0 * fps), max(int(t0 * fps) + 1, int(t1 * fps) - round(LAG_S * fps))
        bt.append({"id": b.get("id", i), "t": t0, "words": beat_words(b), "caption": (b.get("caption") or "").replace("|", " ").replace("*", ""),
                   "motion": round(float(np.median(share[a:z])), 5) if z > a and a < len(share) else None})
    return {"video": Path(video).name, "verdict": "FAIL" if fails else "PASS", "checks": R, "per_second": per_second, "beats": bt, "info": info}


def write_report(res, out_md: Path, out_json: Path | None = None):
    R = res["checks"]; fails = [r for r in R if not r["pass"] and r["blocker"]]; warns = [r for r in R if not r["pass"] and not r["blocker"]]
    L = [f"# Auto-review, one-off mode: {res['video']}", "",
         f"**{res['verdict']}**: {len(R) - len(fails) - len(warns)} passed, {len(fails)} blocking failures, {len(warns)} warnings. Generated by "
         "`tools/autoreview/oneoff.py`; deterministic. A pass means none of the KNOWN faults are present; it says nothing about whether the reel is good "
         "(the user and the film-critic judge that). Text is read from the beat sheet, not from the pixels.", "",
         "| | ID | Check | Measured | Limit | Why this check exists |", "|---|---|---|---|---|---|"]
    for r in R:
        L.append(f"| {'PASS' if r['pass'] else ('FAIL' if r['blocker'] else 'WARN')} | {r['id']} | {r['name']} | {r['value']} | {r['limit']} | {r['source']} |")
    L += ["", "## Motion per second (share of pixels changed 0.1 s apart; alive >= %.2f%%)" % (ALIVE * 100), "", "| s | " + " | ".join(str(p["s"]) for p in res["per_second"]) + " |",
          "|" + "---|" * (len(res["per_second"]) + 1), "| % | " + " | ".join(f"{p['changed_share'] * 100:.2f}" for p in res["per_second"]) + " |"]
    L += ["", "## Beats", "", "| Beat | t | Words | Motion % | Caption |", "|---|---|---|---|---|"]
    L += [f"| {b['id']} | {b['t']:.2f} | {b['words']} | {'-' if b['motion'] is None else format(b['motion'] * 100, '.2f')} | {b['caption']} |" for b in res["beats"]]
    out_md.write_text("\n".join(L) + "\n", encoding="utf-8")
    (out_json or out_md.with_suffix(".json")).write_text(json.dumps(res, indent=1), encoding="utf-8")


def run(video, beats_path, out_dir=None, quiet=False, expect=(1080, 1920)):
    video = Path(video).resolve(); beats = json.loads(Path(beats_path).read_text(encoding="utf-8")) if beats_path else {}
    res = analyse(video, beats, expect)
    out = Path(out_dir).resolve() if out_dir else video.parent
    md = out / f"{video.stem}_autoreview.md"; write_report(res, md)
    for r in res["checks"]:
        if quiet and r["pass"]: continue
        print(f"{'PASS' if r['pass'] else ('FAIL' if r['blocker'] else 'WARN')}  {r['id']:5s} {r['name']}: {r['value']}")
    print(f"{res['verdict']} -> {md}")
    return res, md
