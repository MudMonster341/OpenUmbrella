#!/usr/bin/env python3
"""style_measure -- objective style measurements for ingested reference reels.

    python tools/reelkit/style_measure.py [--reels research/reels] [--glob "s8bit-*"]
                                          [--out research/reels/_style] [--no-audio]

Per reel (source.mp4): animation cadence (duplicate-frame runs), pixel-grid
estimate, palette, motion curve + camera-shift estimate, audio (loudness, and a
transcript when a local faster-whisper + the cached model are available).
Writes measure.json, MEASURE.md and sheet.png (4 frames per reel) to --out.

Needs: ffmpeg/ffprobe on PATH, numpy, Pillow (sheet only). Downloads nothing.
Transcription runs this same file as a worker under tools/reelkit/.venv's python
(faster-whisper is installed there) using the model VoiceStudio already cached.

All numbers are estimates; each carries a confidence note in MEASURE.md.
Reference reels are third-party: nothing here copies frames into a committed folder.
"""
from __future__ import annotations
import argparse, glob, json, os, re, statistics, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
GW, GH = 180, 320                 # analysis size for cadence / motion
DUP_EXACT = 0.0                   # mean abs diff (0..255) at analysis size
DUP_NEAR = 0.3
CUT_MAD = 25.0
LAG_S = 0.1                       # motion lag, seconds (fps-independent)


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, **kw)


def probe(path):
    r = run(["ffprobe", "-v", "error", "-show_entries",
             "stream=index,codec_type,width,height,r_frame_rate", "-show_entries",
             "format=duration", "-of", "json", path])
    j = json.loads(r.stdout)
    v = next(s for s in j["streams"] if s["codec_type"] == "video")
    n, d = v["r_frame_rate"].split("/")
    return dict(w=int(v["width"]), h=int(v["height"]), fps=float(n) / float(d),
                dur=float(j["format"]["duration"]),
                has_audio=any(s["codec_type"] == "audio" for s in j["streams"]))


def read_gray(path):
    p = run(["ffmpeg", "-v", "error", "-i", path, "-vf",
             f"scale={GW}:{GH}:flags=area,format=gray", "-fps_mode", "passthrough",
             "-f", "rawvideo", "-pix_fmt", "gray", "-"])
    a = np.frombuffer(p.stdout, np.uint8)
    n = a.size // (GW * GH)
    return a[: n * GW * GH].reshape(n, GH, GW)


def read_rgb_at(path, t, w, h):
    p = run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", path, "-frames:v", "1",
             "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])
    a = np.frombuffer(p.stdout, np.uint8)
    if a.size != w * h * 3:
        return None
    return a.reshape(h, w, 3)


# ---------------------------------------------------------------- cadence
def cadence(g, fps):
    ad = np.abs(g[1:].astype(np.int16) - g[:-1].astype(np.int16))
    d = ad.mean(axis=(1, 2))
    sparse = (ad > 16).mean(axis=(1, 2))                 # share of pixels that really changed
    del ad
    exact = float((d <= DUP_EXACT).mean())
    near = float((d < DUP_NEAR).mean())
    still = sparse < 0.002                               # <0.2% of pixels moved: a held frame (sprite blinks count)
    changed = np.flatnonzero(~still) + 1                 # frame indices that differ from previous
    holds = np.diff(changed) if len(changed) > 1 else np.array([])
    out = dict(frames=int(len(g)), dup_exact_frac=round(exact, 3), dup_near_frac=round(near, 3),
               held_frac=round(float(still.mean()), 3),
               median_changed_px_pct=round(float(np.median(sparse)) * 100, 2),
               hard_cuts=int((d >= CUT_MAD).sum()))
    if len(holds):
        out["median_hold_frames"] = float(np.median(holds))
        out["mean_hold_frames"] = round(float(holds.mean()), 2)
        vals, cnt = np.unique(holds, return_counts=True)
        order = np.argsort(-cnt)[:4]
        out["hold_histogram_top"] = {int(vals[i]): round(float(cnt[i] / len(holds)), 3) for i in order}
        out["effective_drawn_fps"] = round(fps / float(np.median(holds)), 2)
    return out, d


# ---------------------------------------------------------------- pixel grid
def _period_amp(profile, periods):
    x = np.arange(len(profile), dtype=np.float64)
    tot = profile.sum()
    if tot <= 0:
        return np.zeros(len(periods))
    amps = np.empty(len(periods))
    for i, p in enumerate(periods):
        z = (profile * np.exp(-2j * np.pi * x / p)).sum()
        amps[i] = abs(z) / tot
    return amps


def grid_one(img):
    """img: HxWx3 uint8. Returns list of (axis, period_px, amp, best_amp) for x and y."""
    g = img.astype(np.float32).mean(axis=2)
    res = []
    periods = np.arange(2.0, 40.0, 0.02)
    for axis in (0, 1):
        e = np.abs(np.diff(g, axis=axis)).sum(axis=1 - axis)   # edge energy per column/row
        e = e - np.median(e)
        e = np.clip(e, 0, None) ** 2
        amps = _period_amp(e, periods)
        best = amps.max()
        # largest period still nearly as strong as the best (sub-harmonics of the true
        # period have ~0 amplitude, harmonics keep it: so pick the largest strong one)
        strong = np.flatnonzero(amps >= 0.85 * best)
        # take the first peak of the largest cluster
        pick = strong[-1]
        # refine to local max near pick
        lo, hi = max(0, pick - 40), min(len(periods), pick + 40)
        pick = lo + int(np.argmax(amps[lo:hi]))
        res.append((axis, float(periods[pick]), float(amps[pick]), float(best)))
    return res


def pixel_grid(frames_rgb):
    rows = []
    for im in frames_rgb:
        if im is not None:
            rows += grid_one(im)
    if not rows:
        return None
    pers = np.array([r[1] for r in rows])
    amps = np.array([r[2] for r in rows])
    med = float(np.median(pers))
    agree = float((np.abs(pers - med) <= 0.1 * med).mean())
    w = frames_rgb[0].shape[1]
    conf = "high" if (agree >= 0.8 and np.median(amps) > 0.35) else \
           "medium" if (agree >= 0.5 and np.median(amps) > 0.2) else "low"
    return dict(pixel_size_out_px=round(med, 2), implied_art_width_px=round(w / med, 1),
                agreement=round(agree, 2), median_peak_amp=round(float(np.median(amps)), 3),
                confidence=conf, per_frame_axis_periods=[round(float(p), 2) for p in pers])


# ---------------------------------------------------------------- palette
def palette(frames_rgb):
    acc = {}
    total = 0
    for im in frames_rgb:
        if im is None:
            continue
        q = (im >> 3).reshape(-1, 3).astype(np.uint32)       # 5 bits/channel
        key = (q[:, 0] << 10) | (q[:, 1] << 5) | q[:, 2]
        u, c = np.unique(key, return_counts=True)
        for k, n in zip(u.tolist(), c.tolist()):
            acc[k] = acc.get(k, 0) + n
        total += key.size
    if not total:
        return None
    items = sorted(acc.items(), key=lambda kv: -kv[1])
    counts = np.array([n for _, n in items], dtype=np.float64)
    frac = counts / total
    cum = np.cumsum(frac)

    def hexof(k):
        r, g, b = (k >> 10) & 31, (k >> 5) & 31, k & 31
        return "#%02x%02x%02x" % ((r << 3) | 4, (g << 3) | 4, (b << 3) | 4)
    return dict(
        colours_ge_0p1pct=int((frac >= 0.001).sum()),
        colours_ge_0p5pct=int((frac >= 0.005).sum()),
        colours_for_90pct=int(np.searchsorted(cum, 0.90) + 1),
        colours_for_95pct=int(np.searchsorted(cum, 0.95) + 1),
        distinct_5bit_total=len(items),
        top12=[dict(hex=hexof(k), pct=round(float(n / total * 100), 2)) for k, n in items[:12]])


def hex_rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float64)


def palette_distance(a, b):
    A = [(hex_rgb(c["hex"]), c["pct"]) for c in a["top12"]]
    B = [hex_rgb(c["hex"]) for c in b["top12"]]
    tot = sum(w for _, w in A)
    return sum(w * min(np.linalg.norm(c - x) for x in B) for c, w in A) / tot


# ---------------------------------------------------------------- motion
def phase_shift(a, b):
    fa, fb = np.fft.rfft2(a), np.fft.rfft2(b)
    r = fa * np.conj(fb)
    r /= np.abs(r) + 1e-9
    c = np.fft.irfft2(r, s=a.shape)
    iy, ix = np.unravel_index(np.argmax(c), c.shape)
    peak = float(c[iy, ix])
    if iy > a.shape[0] // 2: iy -= a.shape[0]
    if ix > a.shape[1] // 2: ix -= a.shape[1]
    return int(ix), int(iy), peak


def motion(g, fps):
    L = max(1, int(round(fps * LAG_S)))
    n = len(g)
    if n <= L:
        return None
    f = g.astype(np.int16)
    mad = np.abs(f[L:] - f[:-L]).mean(axis=(1, 2))            # index i = frame i vs i+L
    secs = int(np.ceil(n / fps))
    per_sec = []
    for s in range(secs):
        i0, i1 = int(s * fps), min(len(mad), int((s + 1) * fps))
        if i1 > i0:
            per_sec.append(float(mad[i0:i1].mean()))
    arr = np.array(per_sec)
    peaks = np.argsort(-arr)[:3]
    out = dict(lag_s=LAG_S, per_second_mad=[round(float(x), 2) for x in arr],
               median=round(float(np.median(arr)), 2), p90=round(float(np.percentile(arr, 90)), 2),
               peak_seconds=[int(p) for p in sorted(peaks)])
    # global-shift (camera) estimate on a hann-windowed pair every LAG_S
    win = np.outer(np.hanning(GH), np.hanning(GW))
    shifts, raw_sum, res_sum, used = [], 0.0, 0.0, 0
    persec_shift = {}
    for i in range(0, n - L, L):
        a, b = g[i].astype(np.float32), g[i + L].astype(np.float32)
        base = float(np.abs(a - b).mean())
        if base >= CUT_MAD:                                    # a cut, not camera
            continue
        dx, dy, pk = phase_shift(a * win, b * win)
        m = float(np.hypot(dx, dy))
        # residual after undoing the shift (crop borders)
        if m > 0:
            bb = np.roll(b, (dy, dx), axis=(0, 1))
            res = float(np.abs(a - bb)[10:-10, 10:-10].mean())
        else:
            res = base
        res = min(res, base)
        raw_sum += base; res_sum += res; used += 1
        shifts.append(m)
        persec_shift.setdefault(int(i / fps), []).append(m)
    if used:
        sh = np.array(shifts)
        out["camera"] = dict(
            median_shift_px_at_180w=round(float(np.median(sh)), 2),
            p90_shift_px_at_180w=round(float(np.percentile(sh, 90)), 2),
            frac_pairs_shift_ge_1px=round(float((sh >= 1).mean()), 3),
            share_of_motion_explained_by_global_shift=round(1 - res_sum / raw_sum, 3) if raw_sum > 0 else 0.0,
            note="rough: phase correlation on 180x320 gray at 0.1s lag; repetitive pixel art can fool it")
    return out


# ---------------------------------------------------------------- audio
def loudness_curve(path):
    p = run(["ffmpeg", "-v", "error", "-i", path, "-vn", "-ac", "1", "-ar", "16000",
             "-f", "s16le", "-"])
    a = np.frombuffer(p.stdout, np.int16).astype(np.float64) / 32768.0
    if a.size < 16000:
        return None
    secs = a.size // 16000
    rms = np.sqrt((a[: secs * 16000].reshape(secs, 16000) ** 2).mean(axis=1) + 1e-12)
    db = 20 * np.log10(rms)
    return [round(float(x), 1) for x in db]


def find_model():
    base = os.path.join(os.path.expandvars(r"%LOCALAPPDATA%"), "OmniVoice", "hf_cache",
                        "models--deepdml--faster-whisper-large-v3-turbo-ct2", "snapshots")
    if os.path.isdir(base):
        for d in sorted(os.listdir(base)):
            if os.path.exists(os.path.join(base, d, "model.bin")):
                return os.path.join(base, d)
    return None


def venv_python():
    for rel in (r"tools\reelkit\.venv\Scripts\python.exe", "tools/reelkit/.venv/bin/python"):
        p = os.path.join(ROOT, rel)
        if os.path.exists(p):
            return p
    return None


def transcribe_via_venv(path):
    py, model = venv_python(), find_model()
    if not py or not model:
        return dict(status="unavailable", reason="no reelkit venv or cached faster-whisper model")
    r = subprocess.run([py, os.path.abspath(__file__), "--worker", path, model],
                       capture_output=True, text=True)
    try:
        return json.loads(r.stdout.strip().splitlines()[-1])
    except Exception:
        return dict(status="failed", reason=(r.stderr or r.stdout)[-300:])


def worker(path, model_dir):
    from faster_whisper import WhisperModel
    m = WhisperModel(model_dir, device="cpu", compute_type="int8")
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vn", "-ac", "1", "-ar", "16000",
                          "-f", "f32le", "-"], capture_output=True).stdout
    audio = np.frombuffer(raw, np.float32)
    segs, info = m.transcribe(audio, vad_filter=True, word_timestamps=False)
    segs = list(segs)
    words = sum(len(s.text.split()) for s in segs)
    span = sum(s.end - s.start for s in segs)
    out = dict(status="ok", language=info.language, language_prob=round(info.language_probability, 2),
               words=words, speech_seconds=round(span, 1),
               wpm_over_speech=round(words / span * 60, 0) if span > 0 else 0,
               avg_logprob=round(float(np.mean([s.avg_logprob for s in segs])), 2) if segs else None,
               mean_no_speech_prob=round(float(np.mean([s.no_speech_prob for s in segs])), 2) if segs else None,
               segments=[dict(s=round(s.start, 1), e=round(s.end, 1), t=s.text.strip()) for s in segs])
    print(json.dumps(out))


# ---------------------------------------------------------------- sheet
def make_sheet(reels, out_path):
    from PIL import Image, ImageDraw
    W, H, LAB = 180, 320, 70
    sheet = Image.new("RGB", (LAB + 4 * W, len(reels) * H), (20, 20, 20))
    dr = ImageDraw.Draw(sheet)
    for r, (slug, path, dur, w, h) in enumerate(reels):
        dr.text((4, r * H + 4), slug, fill=(255, 255, 255))
        for c, frac in enumerate((0.10, 0.35, 0.60, 0.85)):
            im = read_rgb_at(path, dur * frac, w, h)
            if im is None:
                continue
            t = Image.fromarray(im).resize((W, int(round(W * h / w))), Image.NEAREST)
            sheet.paste(t.crop((0, 0, W, H)), (LAB + c * W, r * H))
    sheet.save(out_path)


# ---------------------------------------------------------------- main
def main():
    if len(sys.argv) >= 4 and sys.argv[1] == "--worker":
        return worker(sys.argv[2], sys.argv[3])
    ap = argparse.ArgumentParser()
    ap.add_argument("--reels", default=os.path.join(ROOT, "research", "reels"))
    ap.add_argument("--glob", default="s8bit-*")
    ap.add_argument("--out", default=os.path.join(ROOT, "research", "reels", "_style"))
    ap.add_argument("--no-audio", action="store_true")
    ap.add_argument("--no-sheet", action="store_true")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    dirs = sorted(glob.glob(os.path.join(a.reels, a.glob)),
                  key=lambda p: int(re.findall(r"\d+", os.path.basename(p))[-1]))
    results, sheet_in = {}, []
    for d in dirs:
        slug = os.path.basename(d)
        src = os.path.join(d, "source.mp4")
        if not os.path.exists(src):
            continue
        print(slug, flush=True)
        r = dict(slug=slug)
        try:
            pr = probe(src)
            r["video"] = pr
            g = read_gray(src)
            r["cadence"], _ = cadence(g, pr["fps"])
            r["motion"] = motion(g, pr["fps"])
            del g
            frames = [read_rgb_at(src, pr["dur"] * f, pr["w"], pr["h"]) for f in (0.1, 0.3, 0.5, 0.7, 0.9)]
            r["grid"] = pixel_grid(frames)
            r["palette"] = palette(frames)
            sheet_in.append((slug, src, pr["dur"], pr["w"], pr["h"]))
            if pr["has_audio"] and not a.no_audio:
                r["audio"] = dict(loudness_db_per_second=loudness_curve(src))
                r["audio"]["transcript"] = transcribe_via_venv(src)
            else:
                r["audio"] = dict(has_audio=pr["has_audio"])
        except Exception as ex:                                   # report, never hide
            r["error"] = repr(ex)
            print("  FAILED:", ex, flush=True)
        results[slug] = r
    # palette comparison across reels
    ok = [s for s in results if results[s].get("palette")]
    dist = {}
    for s in ok:
        ds = [palette_distance(results[s]["palette"], results[t]["palette"]) for t in ok if t != s]
        dist[s] = round(float(np.mean(ds)), 1) if ds else None
        results[s]["palette_mean_dist_to_other_reels"] = dist[s]
    with open(os.path.join(a.out, "measure.json"), "w") as f:
        json.dump(results, f, indent=1)
    write_md(results, os.path.join(a.out, "MEASURE.md"))
    if not a.no_sheet:
        make_sheet(sheet_in, os.path.join(a.out, "sheet.png"))
    print("done")


def write_md(res, path):
    L = ["# Style measurements (auto-generated by tools/reelkit/style_measure.py)", "",
         "30 fps reels (s8bit-1..3, Instagram copies) and 60 fps reels (4..15, YouTube copies) are not directly comparable.", "",
         "| reel | fps | dur s | near-dup (MAD<0.3) | held (<0.2% px moved) | median hold (fr) | drawn fps | cuts | pixel px (conf) | art w | colours 95% | motion med/p90 | cam shift med px | audio |",
         "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for s, r in res.items():
        if "error" in r:
            L.append(f"| {s} | FAILED: {r['error']} |"); continue
        c, g, p, m, a = r["cadence"], r.get("grid") or {}, r.get("palette") or {}, r.get("motion") or {}, r.get("audio", {})
        t = a.get("transcript", {})
        au = ("none" if a.get("has_audio") is False else
              f"{t.get('words','?')}w @ {t.get('wpm_over_speech','?')}wpm" if t.get("status") == "ok" else "audio, speech undetermined")
        L.append("| {} | {:g} | {:.1f} | {} | {} | {} | {} | {} | {} ({}) | {} | {} | {}/{} | {} | {} |".format(
            s, r["video"]["fps"], r["video"]["dur"], c["dup_near_frac"], c["held_frac"],
            c.get("median_hold_frames", "-"), c.get("effective_drawn_fps", "-"), c["hard_cuts"],
            g.get("pixel_size_out_px", "-"), g.get("confidence", "-"), g.get("implied_art_width_px", "-"),
            p.get("colours_for_95pct", "-"), m.get("median", "-"), m.get("p90", "-"),
            (m.get("camera") or {}).get("median_shift_px_at_180w", "-"), au))
    L += ["", "## Top 12 colours per reel (5-bit quantised, bin centre)", ""]
    for s, r in res.items():
        if r.get("palette"):
            L.append(f"- **{s}** (mean palette distance to others {r.get('palette_mean_dist_to_other_reels')}): " +
                     " ".join(f"{c['hex']}({c['pct']}%)" for c in r["palette"]["top12"]))
    L += ["", "## Notes", "- Cadence uses mean abs diff at 180x320 grey; near-dup = MAD<0.3/255 (noise-sensitive); held = <0.2% of pixels changed by >16 levels. Hold = frames between non-held frames.",
          "- Pixel size: Fourier peak of edge-energy profile per axis over 5 frames; confidence from cross-frame agreement and peak strength.",
          "- Palette: pooled 5 frames, 5 bits/channel; compression noise merges into neighbouring bins, so colour counts are upper-ish estimates.",
          "- Motion: mean abs diff between frames 0.1 s apart; camera shift by phase correlation (rough)."]
    open(path, "w", encoding="utf-8").write("\n".join(L) + "\n")


if __name__ == "__main__":
    main()
