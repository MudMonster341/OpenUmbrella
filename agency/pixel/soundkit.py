"""soundkit.py - our sound kit: an index of the CC0 sound packs plus a cue-list mixer.

    import soundkit as K
    kit = K.Kit()                                   # scans external_tools/assets/audio (cached in agency/workspace/sound/index.json)
    kit.find(["swish"])                             # -> list of index rows whose tags contain every given tag
    mix = K.render(cues, dur, seed=7, beds=[...], music=...)     # stereo float32 48 kHz, loudness-normalised
    K.write_wav(path, mix); K.measure(path)          # measure -> {"lufs": .., "true_peak": .., "lra": ..}

Cue list: [(t_seconds, cue_type, params_dict), ...]; cue types:
    caption-swap  readout-tick  hop-takeoff  land-thud  whoosh  payoff-hit  sparkle
    ambience-bed  (params: kind=beach|sea|wind|mountain, t1=end time, gain_db)   music-bed (see render())
Each hero sound is 2-3 layers, each layer in its own frequency band (a procedural sub layer under the thuds and hits is ours,
nothing else is synthesised). The pick among the candidates is made by a seeded RNG, so a render is repeatable.
Everything under external_tools/assets/audio/ is CC0 (see docs/REPO_REGISTRY.md section "Sound packs").
Decoding goes through ffmpeg; downloaded files are only ever read as audio data, never executed.
"""
import json, math, os, re, subprocess, sys
from pathlib import Path
import numpy as np
from scipy import signal
from scipy.ndimage import minimum_filter1d, uniform_filter1d

SR = 48000
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
AUDIO = ROOT / "external_tools" / "assets" / "audio"
INDEX = ROOT / "agency" / "workspace" / "sound" / "index.json"
EXT = {".ogg", ".wav", ".flac", ".mp3"}


# ------------------------------------------------------------------ decoding and measuring
def decode(path, max_s=None):
    """-> float32 array (n, 2) at 48 kHz"""
    cmd = ["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(SR)]
    if max_s:
        cmd += ["-t", str(max_s)]
    p = subprocess.run(cmd + ["-"], capture_output=True)
    return np.frombuffer(p.stdout, np.float32).reshape(-1, 2).copy()


def write_wav(path, x):
    import wave
    x = np.clip(x, -1, 1)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())


def measure(path):
    """ffmpeg ebur128 (true peak on) -> integrated LUFS, true peak dBTP, LRA"""
    p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True)
    s = p.stderr.split("Summary:")[-1]
    g = lambda pat: float(re.search(pat, s).group(1))
    return {"lufs": g(r"I:\s+(-?[\d.]+) LUFS"), "true_peak": g(r"Peak:\s+(-?[\d.]+) dBFS"), "lra": g(r"LRA:\s+(-?[\d.]+) LU")}


def db(x):
    return 20 * math.log10(max(x, 1e-9))


# ------------------------------------------------------------------ the index
def _tags(rel):
    parts = re.split(r"[^a-z0-9]+", rel.lower().rsplit(".", 1)[0].replace("_", " "))
    out = set()
    for w in parts:
        w = re.sub(r"\d+$", "", w) if len(w) > 3 else w
        if w and not w.isdigit():
            out.add(w)
            if w.endswith("s") and len(w) > 4:
                out.add(w[:-1])
    return sorted(out)


class Kit:
    def __init__(self, rebuild=False):
        self.rows = []
        cache = {}
        if INDEX.exists() and not rebuild:
            cache = {r["path"]: r for r in json.loads(INDEX.read_text(encoding="utf-8"))}
        rows = []
        for p in sorted(AUDIO.rglob("*")):
            if p.suffix.lower() not in EXT or any(q.startswith("_") for q in p.relative_to(AUDIO).parts) or "__MACOSX" in p.parts:
                continue
            rel = p.relative_to(AUDIO).as_posix()
            mt = int(p.stat().st_mtime)
            if rel in cache and cache[rel].get("mtime") == mt:
                rows.append(cache[rel]); continue
            x = decode(p)
            if len(x) == 0:
                continue
            mono = x.mean(axis=1)
            rms = float(np.sqrt(np.mean(mono ** 2)))
            rows.append({"path": rel, "name": p.stem, "dur": round(len(x) / SR, 3), "peak_db": round(db(float(np.abs(x).max())), 1),
                         "rms_db": round(db(rms), 1), "tags": _tags(rel)})
            rows[-1]["mtime"] = mt
        INDEX.parent.mkdir(parents=True, exist_ok=True)
        INDEX.write_text(json.dumps(rows, indent=0), encoding="utf-8")
        self.rows = rows
        self._cache = {}

    def find(self, tags, min_dur=0.0, max_dur=99.0, any_of=False):
        tags = [t.lower() for t in tags]
        f = any if any_of else all
        return [r for r in self.rows if f(t in r["tags"] or t in r["path"].lower() for t in tags) and min_dur <= r["dur"] <= max_dur]

    def load(self, row):
        k = row["path"]
        if k not in self._cache:
            self._cache[k] = decode(AUDIO / k)
        return self._cache[k]


# ------------------------------------------------------------------ DSP helpers
def band(x, lo=None, hi=None, order=4):
    if lo and hi:
        sos = signal.butter(order, [lo, hi], "bandpass", fs=SR, output="sos")
    elif lo:
        sos = signal.butter(order, lo, "highpass", fs=SR, output="sos")
    elif hi:
        sos = signal.butter(order, hi, "lowpass", fs=SR, output="sos")
    else:
        return x
    return signal.sosfilt(sos, x, axis=0).astype(np.float32)


def trim_onset(x, thresh_db=-45, max_s=None):
    pk = np.abs(x).max()
    if pk <= 0:
        return x
    idx = np.nonzero(np.abs(x).max(axis=1) > pk * 10 ** (thresh_db / 20))[0]
    x = x[max(0, idx[0] - 24):] if len(idx) else x
    return x[: int(max_s * SR)] if max_s else x


def pitch(x, semis):
    if abs(semis) < 0.01:
        return x
    r = 2 ** (semis / 12.0)
    n = int(len(x) / r)
    return np.stack([np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x[:, c]) for c in range(2)], axis=1).astype(np.float32)


def fade(x, a=0.004, b=0.02):
    x = x.copy()
    na, nb = min(int(a * SR), len(x) // 2), min(int(b * SR), len(x) // 2)
    if na: x[:na] *= np.linspace(0, 1, na)[:, None]
    if nb: x[-nb:] *= np.linspace(1, 0, nb)[:, None]
    return x


def env_peak_time(x):
    e = uniform_filter1d(np.abs(x).max(axis=1), int(0.02 * SR))
    return float(np.argmax(e)) / SR


def add(buf, x, t, gain_db=0.0, pan=0.0):
    i = int(round(t * SR))
    if i >= len(buf) or i + len(x) <= 0:
        return
    g = 10 ** (gain_db / 20)
    l, r = g * math.cos((pan + 1) * math.pi / 4) * math.sqrt(2), g * math.sin((pan + 1) * math.pi / 4) * math.sqrt(2)
    y = x * np.array([l, r], np.float32)
    a = max(0, -i); b = min(len(y), len(buf) - i)
    buf[i + a: i + b] += y[a:b]


def sub_thump(f0=95, f1=42, dur=0.28, decay=0.09):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = f1 + (f0 - f1) * np.exp(-t / 0.03)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) * np.exp(-t / decay)
    return np.stack([y, y], axis=1).astype(np.float32)


# ------------------------------------------------------------------ cue recipes
# Each layer: tags (all must match; first list that finds something is used), band (lo, hi), gain_db, dt (offset s), semis (pitch), max_s.
# "synth": "sub" = our own procedural low layer under the file layers.
RECIPES = {}


def recipe(name, layers):
    RECIPES[name] = layers


def _pick(kit, rng, layer):
    for tl in layer["tags"]:
        rows = kit.find(tl, min_dur=layer.get("min_dur", 0.0), max_dur=layer.get("max_dur", 99.0))
        if rows:
            return rows[int(rng.integers(len(rows)))]
    return None


def make_cue(kit, rng, cue, params):
    """-> (stereo array of the layered hero sound, offset of its main event inside the array in s, chosen file names)"""
    out = np.zeros((int(2.5 * SR), 2), np.float32)
    names = []
    pre = params.get("pre", 0.0)
    ev = 0.0
    for L in RECIPES[cue]:
        if L.get("synth") == "sub":
            y = sub_thump(**L.get("args", {}))
            names.append("synth:sub")
        else:
            row = _pick(kit, rng, L)
            if row is None:
                continue
            y = kit.load(row)
            y = trim_onset(y, max_s=L.get("max_s"))
            y = pitch(y, L.get("semis", 0.0) + float(rng.uniform(-0.4, 0.4)))
            y = band(y, *L.get("band", (None, None)))
            y = fade(y, 0.003, L.get("tail", 0.04))
            names.append(row["path"])
        if L.get("align_peak"):         # a whoosh: its loudest moment lands on the event
            dt = -env_peak_time(y) + L.get("dt", 0.0)
        else:
            dt = L.get("dt", 0.0)
        ev = max(ev, -dt)
        gain = L.get("gain_db", 0.0) + float(rng.uniform(-0.8, 0.8))
        y = y * np.float32(10 ** (gain / 20))
        L_ = {"y": y, "dt": dt, "pan": L.get("pan", 0.0)}
        out = _stash(out, L_)
    return out, names


def _stash(out, L):
    """layers are summed onto a canvas that has 1 s of room before the event"""
    PRE = int(1.0 * SR)
    y, dt = L["y"], L["dt"]
    i = PRE + int(round(dt * SR))
    need = i + len(y)
    if need > len(out):
        out = np.pad(out, ((0, need - len(out)), (0, 0)))
    pan = L["pan"]
    l, r = math.cos((pan + 1) * math.pi / 4) * math.sqrt(2), math.sin((pan + 1) * math.pi / 4) * math.sqrt(2)
    out[i:i + len(y)] += y * np.array([l, r], np.float32)
    return out



# ------------------------------------------------------------------ recipes (picked from file names; nobody has listened to them yet)
# tags: a list of tag-lists; the first list that matches any file is used. Path fragments such as "interface-sounds" also match.
recipe("caption-swap", [
    dict(tags=[["interface-sounds", "switch"]], band=(1200, 9000), gain_db=-6, max_s=0.25, tail=0.05),
    dict(tags=[["ui-sfx", "rollover"]], band=(250, 3500), gain_db=-9, max_s=0.25),
    dict(tags=[["casino-audio", "card-slide"]], band=(900, 7000), gain_db=-13, max_s=0.3, dt=0.0),
])
recipe("readout-tick", [
    dict(tags=[["interface-sounds", "tick"]], band=(1800, 9000), gain_db=-8, max_s=0.15),
    dict(tags=[["ui-sfx", "click"]], band=(400, 2600), gain_db=-12, max_s=0.12),
])
recipe("hop-takeoff", [
    dict(tags=[["rpg-audio", "cloth"]], band=(250, 4500), gain_db=-3, max_s=0.35),
    dict(tags=[["swishes", "swish"]], band=(1500, 10000), gain_db=-8, max_s=0.4, semis=2.0, dt=0.02),
    dict(tags=[["digital-sfx", "phasejump"], ["digital-sfx", "pepsound"]], band=(700, 6000), gain_db=-12, max_s=0.35, dt=0.04),
])
recipe("land-thud", [
    dict(synth="sub", args=dict(f0=95, f1=44, dur=0.3, decay=0.09), gain_db=-4),
    dict(tags=[["rpg-audio", "footstep"]], band=(90, 2200), gain_db=-4, max_s=0.35, semis=-2.0),
    dict(tags=[["interface-sounds", "drop"], ["casino-audio", "chip-lay"]], band=(1500, 8000), gain_db=-14, max_s=0.2),
])
recipe("whoosh", [
    dict(tags=[["swishes", "swish"]], band=(350, 9000), gain_db=-6, max_s=0.9, align_peak=True, dt=-0.05, semis=-3.0, tail=0.2),
    dict(tags=[["rpg-audio", "cloth"], ["rpg-audio", "clothbelt"]], band=(200, 2500), gain_db=-11, max_s=0.8, align_peak=True, dt=-0.07, tail=0.2),
    dict(tags=[["sci-fi-sounds", "thrusterfire"]], band=(2500, 12000), gain_db=-22, max_s=0.9, align_peak=True, dt=-0.04, tail=0.25),
])
recipe("payoff-hit", [
    dict(synth="sub", args=dict(f0=70, f1=32, dur=0.7, decay=0.22), gain_db=-2),
    dict(tags=[["sci-fi-sounds", "lowfrequency"]], band=(35, 600), gain_db=-5, max_s=1.2, tail=0.25),
    dict(tags=[["sci-fi-sounds", "impactmetal"], ["rpg-audio", "metalpot"]], band=(700, 7000), gain_db=-9, max_s=0.8, tail=0.2),
    dict(tags=[["digital-sfx", "powerup"]], band=(2500, 14000), gain_db=-20, max_s=0.9, dt=0.03, tail=0.2),
])
recipe("sparkle", [
    dict(tags=[["digital-sfx", "powerup"]], band=(1800, 14000), gain_db=-10, max_s=0.9, tail=0.2),
    dict(tags=[["interface-sounds", "confirmation"]], band=(1200, 10000), gain_db=-12, max_s=0.6, tail=0.15),
    dict(tags=[["interface-sounds", "glass"]], band=(3000, 14000), gain_db=-16, max_s=0.5, tail=0.15, pan=0.2),
])


# ------------------------------------------------------------------ beds (ambience), music, ducking, master
def ambience(kit, rng, kind, dur, names):
    """a bed of `dur` seconds. sea/beach: the short CC0 wave clips laid end to end with overlaps (random order, +-1.5 dB) over a quiet
    band-limited hiss of our own; wind/mountain: a long wind file, looped with an equal-power crossfade, random start."""
    n = int(dur * SR)
    out = np.zeros((n + 4 * SR, 2), np.float32)
    if kind in ("beach", "sea"):
        rows = kit.find(["wave"])
        hiss = band(rng.standard_normal((n + 4 * SR, 2)).astype(np.float32), 300, 2500) * 0.02
        out += hiss
        t = 0.0
        while t < dur:
            row = rows[int(rng.integers(len(rows)))]
            w = band(kit.load(row), 60, 9000)
            w = fade(w, 0.4, 0.6)
            add(out, w, t, float(rng.uniform(-1.5, 1.5)), float(rng.uniform(-0.3, 0.3)))
            names.append(row["path"])
            t += max(1.2, len(w) / SR * 0.55)
        return out[:n]
    rows = kit.find(["wind1-synth"], min_dur=20) or kit.find(["wind"], min_dur=5)
    row = rows[int(rng.integers(len(rows)))]
    names.append(row["path"])
    src = band(kit.load(row), 90, 5500)
    pos, start = 0, int(rng.integers(0, max(1, len(src) // 3)))
    src = np.roll(src, -start, axis=0)
    xf = int(1.5 * SR)
    while pos < n:
        seg = src.copy()
        k = min(xf, len(seg) // 2)
        if pos > 0:
            seg[:k] *= np.sin(np.linspace(0, np.pi / 2, k))[:, None]
            out[pos:pos + k] *= np.cos(np.linspace(0, np.pi / 2, k))[:, None]
        m = min(len(seg), len(out) - pos)
        out[pos:pos + m] += seg[:m]
        pos += len(seg) - xf
    return out[:n]


AMBIENCE_TAGS = {"beach": [["wave"], ["ocean"]], "sea": [["wave"], ["ocean"]], "wind": [["wind"]], "mountain": [["wind"]]}


def duck_curve(n, hits, depth_db=7.5, attack=0.012, hold=0.10, release=0.45):
    """gain curve (linear) for the music: dips `depth_db` at each hit and recovers"""
    g = np.zeros(n, np.float32)
    for t, d in hits:
        i = int(t * SR)
        a, h, r = int(attack * SR), int(hold * SR), int(release * SR)
        seg = np.concatenate([np.linspace(0, 1, a), np.ones(h), np.linspace(1, 0, r) ** 1.5]) * (d if d else depth_db)
        i0 = max(0, i - a)
        seg = seg[: max(0, n - i0)]
        g[i0:i0 + len(seg)] = np.maximum(g[i0:i0 + len(seg)], seg[: len(g[i0:i0 + len(seg)])])
    return 10 ** (-g / 20)


def chiptune(cfg, dur):
    """the procedural music of synth2.py, kept as an option for the music bed (44.1 kHz there, resampled here)"""
    sys.path.insert(0, str(HERE))
    import synth2 as SY
    from scipy.signal import resample_poly
    buf = np.zeros((int((cfg["dur"] + 1.0) * SY.SR), 2), np.float32)
    (SY.music_kettle if cfg.get("name", "kettle") == "kettle" else SY.music_octopus)(buf, cfg)
    y = resample_poly(buf, SR, SY.SR, axis=0).astype(np.float32)
    n = int(dur * SR)
    return y[:n] if len(y) >= n else np.pad(y, ((0, n - len(y)), (0, 0)))


def limiter(x, ceiling_db=-2.0, look=0.004, rel=0.06):
    """look-ahead peak limiter (sample peak); true peak is checked afterwards by ffmpeg"""
    c = 10 ** (ceiling_db / 20)
    pk = np.abs(x).max(axis=1)
    g = np.minimum(1.0, c / np.maximum(pk, 1e-9))
    w = int(look * SR)
    g = minimum_filter1d(g, 2 * w + 1)
    g = uniform_filter1d(g, 2 * w + 1)
    # release smoothing: never rises faster than `rel`
    r = np.exp(-1.0 / (rel * SR))
    out = np.empty_like(g)
    cur = 1.0
    for i in range(len(g)):                      # one pass, vectorising this is not worth it for 30 s
        cur = g[i] if g[i] < cur else r * cur + (1 - r) * g[i]
        out[i] = cur
    out = np.minimum(out, g)
    return (x * out[:, None]).astype(np.float32)


def master(mix, target=-14.0, tp_max=-1.5, tmp=None):
    """gain to the loudness target, limit, measure with ffmpeg ebur128, correct, repeat (3 passes at most)"""
    tmp = Path(tmp or (INDEX.parent / "_master_tmp.wav"))
    x = band(mix, 28, None, 2)
    ceil = -2.5
    gain_db = 0.0
    best = None
    for k in range(6):
        write_wav(tmp, limiter(x * 10 ** (gain_db / 20), ceil))
        m = measure(tmp)
        best = (m, gain_db, ceil)
        if abs(m["lufs"] - target) <= 0.4 and m["true_peak"] <= tp_max:
            break
        if m["true_peak"] > tp_max:
            ceil -= (m["true_peak"] - tp_max) + 0.3
        gain_db += target - m["lufs"]
    m, gain_db, ceil = best
    y = limiter(x * 10 ** (gain_db / 20), ceil)
    pre = db(float(np.abs(x * 10 ** (gain_db / 20)).max()))
    return y, m, {"gain_db": round(gain_db, 2), "ceiling_db": round(ceil, 2), "peak_before_limiter_db": round(pre, 1), "max_limiter_reduction_db": round(max(0.0, pre - ceil), 1)}


HIT_DUCK = {"land-thud": 7.0, "payoff-hit": 9.0, "hop-takeoff": 5.0}


def render(cues, dur, seed=7, music=None, music_gain_db=-10.0, beds=(), kit=None, target=-14.0, hit_over_back_db=13.0, verbose=False):
    """cues: [(t, type, params)]. beds: ambience via cues of type 'ambience-bed' (params kind, t1, gain_db) or the `beds` list of the same tuples.
    music: None | ('chiptune', cfg) | path to an audio file. Returns (stereo float32 48k, report dict)."""
    kit = kit or Kit()
    rng = np.random.default_rng(seed)
    n = int((dur + 0.5) * SR)
    sfx = np.zeros((n, 2), np.float32)
    bed = np.zeros((n, 2), np.float32)
    used = []
    hits = []
    for (t, kind, p) in sorted(list(cues) + list(beds), key=lambda c: c[0]):
        p = dict(p or {})
        if kind == "ambience-bed":
            t1 = min(p.get("t1", dur), dur)
            names = []
            a = ambience(kit, rng, p.get("kind", "beach"), t1 - t, names)
            f = int(min(1.0, (t1 - t) / 3) * SR)
            a[:f] *= np.linspace(0, 1, f)[:, None]; a[-f:] *= np.linspace(1, 0, f)[:, None]
            r = float(np.sqrt(np.mean(a ** 2))) or 1.0                      # gain_db is the bed's RMS level (dBFS) before the master gain
            a = np.tanh(a / (2.5 * r)) * 2.5 * r                             # tame wave crests so the hits stay the loudest thing
            a = a / (float(np.sqrt(np.mean(a ** 2))) or 1.0)
            add(bed, a, t, p.get("gain_db", -28.0))
            used.append((t, kind, names)); continue
        if kind == "music-bed":
            continue
        y, names = make_cue(kit, rng, kind, p)
        add(sfx, y, t - 1.0 + p.get("dt", 0.0), p.get("gain_db", 0.0), p.get("pan", 0.0))
        used.append((t, kind, names))
        if kind in HIT_DUCK:
            hits.append((t, HIT_DUCK[kind]))
    mus = np.zeros((n, 2), np.float32)
    if music is not None:
        if isinstance(music, tuple):
            m = chiptune(music[1], dur + 0.5)
        else:
            m = decode(music)[:n]
        m = m[:n]
        mus[:len(m)] = m
        pk = np.abs(mus).max() or 1.0
        mus = mus / pk * 10 ** (music_gain_db / 20)          # music peaks at music_gain_db before the master gain
        mus *= duck_curve(n, hits)[:, None]
    back = bed + mus
    rms_back = float(np.sqrt(np.mean(back[: int(dur * SR)] ** 2)))
    pk_sfx = float(np.abs(sfx).max())
    if rms_back > 1e-6 and pk_sfx > 0:
        # balance: the loudest hit sits `hit_over_back_db` above the backdrop's RMS, so the master limiter only has to shave a few dB
        sfx = sfx * (rms_back * 10 ** (hit_over_back_db / 20) / pk_sfx)
    mix = sfx + back
    mix = mix[: int(dur * SR)]
    fi, fo = int(0.03 * SR), int(0.5 * SR)
    mix[:fi] *= np.linspace(0, 1, fi)[:, None]; mix[-fo:] *= np.linspace(1, 0, fo)[:, None]
    out, m, info = master(mix, target, tp_max=-2.0)
    rep = {"loudness": m, "master": info, "used": used}
    return out, rep


if __name__ == "__main__":
    k = Kit(rebuild="--rebuild" in sys.argv)
    print(len(k.rows), "files indexed;", round(sum(r["dur"] for r in k.rows) / 60, 1), "min")

