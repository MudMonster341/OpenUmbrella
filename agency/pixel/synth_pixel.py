"""synth_pixel.py - procedural chiptune music and sound effects for the pixel_mascot reels (numpy only, no samples, no packs).

build(name, cfg) -> float32 stereo array at 44.1 kHz, peak-limited. Loudness is set afterwards by render.py (ffmpeg loudnorm, -14 LUFS).
Cues are read from the beat sheet: a blip on every caption swap, a tick on every readout change, a big hit at the payoff,
a question motif on the ending. Octopus heartbeats are keyed to the same pulse times the picture uses.
"""
import math
import numpy as np

SR = 44100


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12.0)


def osc(freq, dur, kind="square", duty=0.5):
    n = int(dur * SR)
    if np.isscalar(freq):
        ph = (freq * np.arange(n) / SR) % 1.0
    else:
        ph = (np.cumsum(freq[:n]) / SR) % 1.0
    if kind == "square":
        return np.where(ph < duty, 1.0, -1.0).astype(np.float32)
    if kind == "tri":
        return (4 * np.abs(ph - 0.5) - 1).astype(np.float32)
    if kind == "saw":
        return (2 * ph - 1).astype(np.float32)
    return np.sin(2 * np.pi * ph).astype(np.float32)


def env(n, a=0.003, d=0.12, s=0.0, r=0.02):
    """attack / exponential decay to sustain s / release; times in seconds"""
    t = np.arange(n) / SR
    e = np.minimum(1.0, t / max(a, 1e-4))
    e = e * (s + (1 - s) * np.exp(-t / max(d, 1e-4)))
    rr = int(r * SR)
    if rr > 0 and n > rr:
        e[-rr:] *= np.linspace(1, 0, rr)
    return e.astype(np.float32)


def noise(dur, seed=0):
    return np.random.default_rng(seed).uniform(-1, 1, int(dur * SR)).astype(np.float32)


def lowpass(x, fc):
    a = math.exp(-2 * math.pi * fc / SR)
    y = np.empty_like(x)
    acc = 0.0
    # simple one-pole, vectorised enough for short sounds
    for i in range(len(x)):
        acc = (1 - a) * x[i] + a * acc
        y[i] = acc
    return y


def lowpass_fast(x, fc):
    """one-pole low-pass using lfilter-free cumulative trick via FFT-free recursion in chunks (fast enough for seconds of audio)"""
    from scipy.signal import lfilter
    a = math.exp(-2 * math.pi * fc / SR)
    return lfilter([1 - a], [1, -a], x).astype(np.float32)


def highpass_fast(x, fc):
    return x - lowpass_fast(x, fc)


def place(buf, sig, t, gain=1.0, pan=0.0):
    i = int(round(t * SR))
    if i < 0 or i >= len(buf):
        return
    j = min(len(buf), i + len(sig))
    a = (pan + 1) * math.pi / 4
    seg = sig[: j - i] * gain
    buf[i:j, 0] += seg * math.cos(a) * 1.414
    buf[i:j, 1] += seg * math.sin(a) * 1.414


# ---------------------------------------------------------------- instruments
def lead(freq, dur, duty=0.25, vol=0.5, vib=0.0, d=0.18, s=0.25):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = freq * (1 + vib * np.sin(2 * np.pi * 5.5 * t)) if vib else freq
    return osc(f, dur, "square", duty) * env(n, 0.004, d, s, 0.03) * vol


def bass(freq, dur, vol=0.6):
    n = int(dur * SR)
    return osc(freq, dur, "tri") * env(n, 0.004, 0.25, 0.5, 0.03) * vol


def kick(vol=0.9):
    n = int(0.22 * SR)
    f = 130 * np.exp(-np.arange(n) / SR * 22) + 45
    return osc(f, 0.22, "sin") * env(n, 0.001, 0.09, 0.0, 0.01) * vol


def hat(vol=0.18, seed=1, open_=False):
    d = 0.16 if open_ else 0.035
    n = int(d * SR)
    return highpass_fast(noise(d, seed), 6000) * env(n, 0.0005, d / 3, 0.0, 0.005) * vol


def snare(vol=0.4, seed=2):
    n = int(0.16 * SR)
    return (highpass_fast(noise(0.16, seed), 1500) * 0.8 + osc(190, 0.16, "tri") * 0.4) * env(n, 0.001, 0.05, 0.0, 0.01) * vol


def crash(vol=0.5, seed=3, dur=1.1):
    n = int(dur * SR)
    return highpass_fast(noise(dur, seed), 3000) * env(n, 0.002, 0.35, 0.0, 0.05) * vol


# ---------------------------------------------------------------- sfx
def blip(vol=0.45):
    a = lead(988, 0.045, 0.5, vol, d=0.03, s=0.3)
    b = lead(1319, 0.06, 0.5, vol, d=0.04, s=0.2)
    return np.concatenate([a, b])


def tick(vol=0.5):
    n = int(0.03 * SR)
    c = osc(2200, 0.03, "square") * env(n, 0.0005, 0.006, 0.0, 0.002) * 0.7
    l = osc(330, 0.03, "tri") * env(n, 0.0005, 0.012, 0.0, 0.002)
    return (c + l) * vol


def whoosh(dur=0.8, vol=0.35, up=True):
    n = int(dur * SR)
    x = noise(dur, 5)
    t = np.linspace(0, 1, n)
    out = np.zeros(n, np.float32)
    for fc, amp in ((500, 1.0), (1500, 0.6)):
        out += lowpass_fast(x, fc) * amp
    shape = np.sin(np.pi * t) ** 1.5
    return out * shape * vol


def thump(freq=70, dur=0.2, vol=0.7):
    n = int(dur * SR)
    f = freq * (1 + 0.8 * np.exp(-np.arange(n) / SR * 30))
    return osc(f, dur, "sin") * env(n, 0.002, dur / 3, 0.0, 0.02) * vol


def payoff_hit():
    n = int(0.9 * SR)
    t = np.arange(n) / SR
    f = 90 * np.exp(-t * 2.2) + 32
    body = osc(f, 0.9, "sin") * env(n, 0.001, 0.35, 0.0, 0.08)
    burst = lowpass_fast(noise(0.5, 7), 2500)
    burst = np.pad(burst * env(len(burst), 0.001, 0.12, 0.0, 0.03), (0, n - len(burst)))
    return body * 0.9 + burst * 0.6


def wah(vol=0.4):
    """a short sad two-note slide, kettle payoff"""
    out = []
    for f0, f1, d in ((440, 392, 0.28), (392, 330, 0.5)):
        n = int(d * SR)
        f = np.linspace(f0, f1, n)
        vib = 1 + 0.02 * np.sin(2 * np.pi * 6 * np.arange(n) / SR)
        out.append(osc(f * vib, d, "square", 0.5) * env(n, 0.01, d, 0.5, 0.05) * vol)
    return np.concatenate(out)


def whistle(freq, dur, vol=0.18):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = freq * (1 + 0.012 * np.sin(2 * np.pi * 9 * t))
    return (osc(f, dur, "sin") * 0.8 + osc(f * 2, dur, "sin") * 0.2) * env(n, 0.03, dur, 0.9, 0.08) * vol


def bubbles_burst(vol=0.2, seed=0):
    n = int(0.08 * SR)
    f = 400 + 900 * np.linspace(0, 1, n) ** 2 + seed * 37
    return osc(f, 0.08, "sin") * env(n, 0.002, 0.03, 0.0, 0.01) * vol


# ---------------------------------------------------------------- music
def chords_loop(roots, kinds, bar_idx):
    i = bar_idx % len(roots)
    return roots[i], kinds[i]


CH = {"min": [0, 3, 7, 12], "maj": [0, 4, 7, 12]}


def music_kettle(buf, cfg):
    bpm = cfg["bpm"]
    beat = 60 / bpm
    step = beat / 2
    roots = [45, 41, 48, 43]           # A F C G (bass octave)
    kinds = ["min", "maj", "maj", "maj"]
    dur = cfg["dur"]
    nsteps = int(dur / step)
    for s in range(nsteps):
        t = s * step
        bar = int(t / (beat * 4))
        root, kind = chords_loop(roots, kinds, bar)
        ch = CH[kind]
        sub = s % 8
        # sections
        has_lead = t >= 3.5
        has_hat = t >= 8.0
        has_kick = t >= 13.0
        payoff = 23.0 <= t
        ending = t >= 28.0
        if 22.88 <= t < 23.0 and False:
            continue
        # bass: root on 1, 5th on off-beat
        if not ending or sub in (0, 4):
            if sub in (0, 3, 4, 7):
                place(buf, bass(midi(root + (7 if sub in (3, 7) else 0)), step * 0.9, 0.5), t, 1.0)
        if has_lead and (not ending or sub % 2 == 0):
            pat = [0, 1, 2, 3, 2, 1, 2, 1]
            note = root + 24 + ch[pat[sub] % 4]
            if payoff and not ending:
                note += 0
            vol = 0.30 if t < 8 else 0.38
            place(buf, lead(midi(note), step * 0.85, 0.25 if (s // 8) % 2 == 0 else 0.5, vol), t, 1.0, pan=-0.15)
            if t >= 8.0 and not ending:
                place(buf, lead(midi(note + 12), step * 0.4, 0.125, 0.10, d=0.06, s=0.0), t + step * 0.5, 1.0, pan=0.25)
        if has_hat and not ending:
            place(buf, hat(0.16, s % 7), t, 1.0, pan=0.2)
            if sub in (3, 7):
                place(buf, hat(0.12, 9, True), t + step * 0.5, 1.0)
        if has_kick and not ending and sub in (0, 4):
            place(buf, kick(0.7), t, 1.0)
        if has_kick and not ending and sub in (2, 6):
            place(buf, snare(0.28, s), t, 1.0)
        if t < 3.5 and sub in (0, 4):               # hook: only bass and a soft tick pulse, so the picture carries it
            place(buf, hat(0.08, 3), t + step * 0.25, 1.0)
    # drop: a gap before the payoff hit, then everything lands
    i0, i1 = int(22.9 * SR), int(23.0 * SR)
    buf[i0:i1] *= 0.15
    # ending: unresolved question, rising held note over the last bar
    place(buf, lead(midi(76), 1.6, 0.5, 0.28, vib=0.012, d=2.0, s=0.8), 30.0, 1.0)
    place(buf, lead(midi(79), 1.9, 0.5, 0.26, vib=0.012, d=2.0, s=0.8), 31.2, 1.0)


def music_octopus(buf, cfg):
    bpm = cfg["bpm"]
    beat = 60 / bpm
    step = beat / 2
    roots = [38, 34, 41, 36]           # D Bb F C
    kinds = ["min", "maj", "maj", "maj"]
    dur = cfg["dur"]
    nsteps = int(dur / step)
    for s in range(nsteps):
        t = s * step
        bar = int(t / (beat * 4))
        root, kind = chords_loop(roots, kinds, bar)
        ch = CH[kind]
        sub = s % 8
        swim = 23.0 <= t < 28.0
        if sub == 0:
            # pad: three sine notes held for the bar
            for k, off in enumerate((0, 7, 12)):
                n = int(beat * 4 * SR)
                sig = osc(midi(root + 12 + off), beat * 4, "sin") * env(n, 0.3, 3.0, 0.7, 0.4) * 0.16
                place(buf, sig, t, 1.0, pan=(k - 1) * 0.3)
        if sub in (0, 4):
            place(buf, bass(midi(root), step * 1.8, 0.42), t, 1.0)
        if t >= 3.5 and sub % 2 == 0:
            pat = [0, 2, 1, 3, 2, 3, 1, 2]
            note = root + 24 + ch[pat[sub] % 4] - (12 if 28.0 <= t else 0)
            place(buf, lead(midi(note), step * 1.4, 0.125, 0.20, d=0.25, s=0.2), t, 1.0, pan=0.15)
        if t >= 13.0 and sub in (2, 6):
            place(buf, hat(0.10, s), t, 1.0, pan=-0.2)
        if swim and sub in (0, 4):
            place(buf, kick(0.45), t, 1.0)
    # tension riser into the payoff (18 -> 22.9)
    n = int(4.9 * SR)
    ramp = np.linspace(0, 1, n) ** 2
    r = lowpass_fast(noise(4.9, 11), 1800) * ramp * 0.22
    place(buf, r, 18.0, 1.0)
    i0, i1 = int(22.9 * SR), int(23.0 * SR)
    buf[i0:i1] *= 0.1


def heartbeats(buf, cfg):
    from reel_octopus import pulse_times
    pt = pulse_times(cfg, None)
    for t in pt["gill"]:
        place(buf, thump(110, 0.12, 0.28), t, 1.0, pan=-0.25)
        place(buf, thump(110, 0.12, 0.26), t + 0.012, 1.0, pan=0.25)
    for t in pt["body"]:
        place(buf, thump(62, 0.22, 0.6), t, 1.0, pan=0.0)


def sfx_common(buf, cfg, kind):
    beats = cfg["beats"]
    for i, b in enumerate(beats):
        t0 = b["t"]
        tcap = t0 + b.get("cap_delay", 0.0)
        if i > 0:
            place(buf, tick(0.5), t0, 1.0)
        place(buf, blip(0.42), tcap, 1.0)
        sf = b.get("sfx")
        if sf == "step" and kind == "kettle":
            place(buf, whoosh(0.8, 0.30), t0, 1.0)
            for k, lt in enumerate((0.33, 0.67, 0.98)):
                place(buf, thump(150 - k * 15, 0.09, 0.45), t0 + lt, 1.0)
        if sf == "step" and kind == "octopus":
            place(buf, whoosh(0.5, 0.18), t0, 1.0)
            for k in range(3):
                place(buf, bubbles_burst(0.18, k), t0 + 0.1 + k * 0.07, 1.0, pan=-0.3 + 0.3 * k)
        if sf == "payoff":
            place(buf, payoff_hit(), t0, 1.0)
            place(buf, crash(0.35), t0, 1.0)
            if kind == "kettle":
                place(buf, wah(0.35), t0 + 0.45, 1.0)
            else:
                place(buf, whoosh(0.9, 0.45), t0 + 0.05, 1.0)
                place(buf, thump(48, 0.5, 0.5), t0 + 0.2, 1.0)
        if sf == "ask":
            for k, n in enumerate((72, 76, 79)):
                place(buf, lead(midi(n), 0.09, 0.5, 0.3, d=0.06, s=0.2), t0 + 0.05 + k * 0.1, 1.0)
        if sf == "hook" and kind == "kettle":
            place(buf, whistle(1750, 0.5), 0.1, 1.0)
        if kind == "kettle" and sf in ("hook", "step"):
            temp = b["temp"]
            place(buf, whistle(1000 + (temp - 60) * 18, 0.35, 0.12), t0 + 0.9 if sf == "step" else 0.75, 1.0)
    if kind == "kettle":
        # boiling: bubbling noise that thins out as the boiling point drops
        for t in np.arange(0.0, cfg["dur"], 0.11):
            i = max(j for j, b in enumerate(beats) if b["t"] <= t)
            temp = beats[i]["temp"]
            if np.random.default_rng(int(t * 100)).random() < (temp - 60) / 55:
                place(buf, bubbles_burst(0.07, int(t * 10) % 9), t, 1.0, pan=0.0)
    else:
        for t in np.arange(1.0, cfg["dur"], 1.7):
            place(buf, bubbles_burst(0.10, int(t * 10) % 9), t, 1.0, pan=((t * 7) % 2) - 1)


def build(name, cfg):
    n = int((cfg["dur"] + 1.0) * SR)
    music = np.zeros((n, 2), np.float32)
    sfx = np.zeros((n, 2), np.float32)
    if name == "kettle":
        music_kettle(music, cfg)
    else:
        music_octopus(music, cfg)
        heartbeats(sfx, cfg)
    sfx_common(sfx, cfg, name)
    mix = music * 0.55 + sfx * 0.95
    mix = mix[: int(cfg["dur"] * SR)]
    # fade out the last 0.6 s so a loop is clean; keep the final question note hanging until then
    f = int(0.6 * SR)
    mix[-f:] *= np.linspace(1, 0, f)[:, None]
    fi = int(0.02 * SR)
    mix[:fi] *= np.linspace(0, 1, fi)[:, None]      # the first blip starts at sample 0; AAC rings (+5 dB overshoot measured) without this
    pk = np.abs(mix).max()
    if pk > 0.95:
        mix = np.tanh(mix * (0.95 / pk) * 1.1) / np.tanh(1.1) * 0.95
    return mix.astype(np.float32)


def write_wav(path, x):
    import wave
    y = (np.clip(x, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(y.tobytes())
