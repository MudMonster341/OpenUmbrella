"""synth2.py - v2 sound: cue-driven. The reel module returns cues [(t, type, params)]; music sections come from cfg['music'].
Reuses the instruments of synth_pixel.py (numpy only). Loudness is set afterwards by render2.py."""
import math
import numpy as np
import synth_pixel as S
from synth_pixel import SR, midi, osc, env, noise, lead, bass, kick, hat, snare, crash, blip, tick, whoosh, thump, payoff_hit, wah, whistle, bubbles_burst, place, lowpass_fast, highpass_fast, CH, chords_loop


def creak(vol=0.25):
    n = int(0.16 * SR)
    f = np.linspace(260, 150, n)
    return osc(f, 0.16, "saw") * env(n, 0.01, 0.1, 0.3, 0.03) * vol


def tinkle(vol=0.22):
    return np.concatenate([lead(1760, 0.05, 0.5, vol, d=0.04, s=0.1), lead(2349, 0.07, 0.5, vol, d=0.05, s=0.1)])


def pour(vol=0.12):
    return lowpass_fast(noise(0.3, 4), 2500) * env(int(0.3 * SR), 0.02, 0.2, 0.3, 0.05) * vol


def stopdrop(vol=0.5):
    n = int(0.7 * SR)
    f = np.linspace(180, 36, n)
    return osc(f, 0.7, "sin") * env(n, 0.005, 0.4, 0.0, 0.1) * vol


def jet(vol=0.4):
    n = int(0.5 * SR)
    x = lowpass_fast(noise(0.5, 8), 1200) * env(n, 0.01, 0.15, 0.0, 0.1)
    return x * vol + thump(80, 0.25, 0.3)[: n] * 0 if False else np.pad(x * vol, (0, 0))


def pad_tap(s, vol=0.2):
    return thump(180 + 12 * (s % 3), 0.07, vol)


def music_kettle(buf, cfg):
    bpm = cfg["bpm"]; beat = 60 / bpm; step = beat / 2
    m = cfg["music"]
    roots = [45, 41, 48, 43]; kinds = ["min", "maj", "maj", "maj"]
    for s in range(int(cfg["dur"] / step)):
        t = s * step
        root, kind = chords_loop(roots, kinds, int(t / (beat * 4)))
        ch = CH[kind]; sub = s % 8
        ending = t >= m["end_from"]
        payoff = m["drop_at"] <= t < m["payoff_to"]
        if not ending and sub in (0, 3, 4, 7):
            place(buf, bass(midi(root + (7 if sub in (3, 7) else 0)), step * 0.9, 0.5 if not payoff else 0.35), t, 1.0)
        if t >= m["lead_from"] and (not ending or sub % 2 == 0) and not payoff:
            pat = [0, 1, 2, 3, 2, 1, 2, 1]
            note = root + 24 + ch[pat[sub] % 4]
            place(buf, lead(midi(note), step * 0.85, 0.25 if (s // 8) % 2 == 0 else 0.5, 0.30 if t < m["hat_from"] else 0.38), t, 1.0, pan=-0.15)
            if t >= m["hat_from"] and not ending:
                place(buf, lead(midi(note + 12), step * 0.4, 0.125, 0.10, d=0.06, s=0.0), t + step * 0.5, 1.0, pan=0.25)
        if t >= m["hat_from"] and not ending and not payoff:
            place(buf, hat(0.16, s % 7), t, 1.0, pan=0.2)
        if t >= m["kick_from"] and not ending and not payoff and sub in (0, 4):
            place(buf, kick(0.7), t, 1.0)
        if t >= m["kick_from"] and not ending and not payoff and sub in (2, 6):
            place(buf, snare(0.28, s), t, 1.0)
        if payoff and sub in (0, 4):                 # close-up: slow, small
            place(buf, lead(midi(root + 24 + ch[1]), step * 3.0, 0.5, 0.2, d=0.4, s=0.3, vib=0.01), t, 1.0, pan=0.1)
        if t >= 27.0 and t < m["end_from"] and sub % 2 == 0:       # the ride down: bouncy
            place(buf, lead(midi(root + 24 + ch[(s // 2) % 4]), step * 0.8, 0.25, 0.34), t, 1.0)
            if sub in (0, 4):
                place(buf, kick(0.6), t, 1.0)
    i0, i1 = int((m["drop_at"] - 0.1) * SR), int(m["drop_at"] * SR)
    buf[i0:i1] *= 0.12
    place(buf, lead(midi(76), 1.6, 0.5, 0.28, vib=0.012, d=2.0, s=0.8), 31.2, 1.0)


def music_octopus(buf, cfg):
    bpm = cfg["bpm"]; beat = 60 / bpm; step = beat / 2
    m = cfg["music"]
    roots = [38, 34, 41, 36]; kinds = ["min", "maj", "maj", "maj"]
    for s in range(int(cfg["dur"] / step)):
        t = s * step
        root, kind = chords_loop(roots, kinds, int(t / (beat * 4)))
        ch = CH[kind]; sub = s % 8
        swim = m["drop_at"] <= t < m["payoff_to"]
        if sub == 0:
            for k, off in enumerate((0, 7, 12)):
                n = int(beat * 4 * SR)
                place(buf, osc(midi(root + 12 + off), beat * 4, "sin") * env(n, 0.3, 3.0, 0.7, 0.4) * 0.16, t, 1.0, pan=(k - 1) * 0.3)
        if sub in (0, 4):
            place(buf, bass(midi(root), step * 1.8, 0.42), t, 1.0)
        if t >= m["lead_from"] and sub % 2 == 0:
            pat = [0, 2, 1, 3, 2, 3, 1, 2]
            note = root + 24 + ch[pat[sub] % 4] - (12 if t >= 28 else 0)
            place(buf, lead(midi(note), step * 1.4, 0.125, 0.20, d=0.25, s=0.2), t, 1.0, pan=0.15)
        if t >= 12.5 and sub in (2, 6):
            place(buf, hat(0.10, s), t, 1.0, pan=-0.2)
        if swim and sub in (0, 4):
            place(buf, kick(0.5), t, 1.0)
    a, b = m["riser"]
    n = int((b - a) * SR)
    place(buf, lowpass_fast(noise(b - a, 11), 1800) * (np.linspace(0, 1, n) ** 2) * 0.22, a, 1.0)
    i0, i1 = int((m["drop_at"] - 0.1) * SR), int(m["drop_at"] * SR)
    buf[i0:i1] *= 0.1


def render_cue(buf, t, kind, p):
    if kind == "blip": place(buf, blip(0.42), t, 1.0)
    elif kind == "tick": place(buf, tick(0.5), t, 1.0)
    elif kind == "whoosh": place(buf, whoosh(p.get("d", 0.7), 0.30), t, 1.0)
    elif kind == "thump": place(buf, thump(p.get("f", 120), 0.09, 0.45), t, 1.0)
    elif kind == "creak": place(buf, creak(), t, 1.0)
    elif kind == "tinkle": place(buf, tinkle(), t, 1.0)
    elif kind == "hit": place(buf, payoff_hit(), t, 1.0)
    elif kind == "crash": place(buf, crash(0.35), t, 1.0)
    elif kind == "wah": place(buf, wah(0.35), t, 1.0)
    elif kind == "pour": place(buf, pour(), t, 1.0)
    elif kind == "whistle": place(buf, whistle(p["f"], p["d"], 0.14), t, 1.0)
    elif kind == "ask":
        for k, n in enumerate((72, 76, 79)):
            place(buf, lead(midi(n), 0.09, 0.5, 0.3, d=0.06, s=0.2), t + 0.05 + k * 0.1, 1.0)
    elif kind == "bubble": place(buf, bubbles_burst(0.12, p.get("s", 0)), t, 1.0, pan=((t * 7) % 2) - 1)
    elif kind == "stopdrop": place(buf, stopdrop(), t, 1.0)
    elif kind == "jet": place(buf, jet(), t, 1.0)
    elif kind == "pad": place(buf, pad_tap(p.get("s", 0)), t, 1.0, pan=-0.2 + 0.4 * (p.get("s", 0) % 2))
    elif kind == "gillbeat":
        place(buf, thump(110, 0.12, 0.26), t, 1.0, pan=-0.25); place(buf, thump(110, 0.12, 0.24), t + 0.012, 1.0, pan=0.25)
    elif kind == "bodybeat": place(buf, thump(62, 0.22, 0.55), t, 1.0)


def build(name, cfg, cues):
    n = int((cfg["dur"] + 1.0) * SR)
    music = np.zeros((n, 2), np.float32); sfx = np.zeros((n, 2), np.float32)
    (music_kettle if name == "kettle" else music_octopus)(music, cfg)
    for (t, kind, p) in cues:
        if 0 <= t < cfg["dur"]:
            render_cue(sfx, t, kind, p)
    mix = (music * 0.55 + sfx * 0.95)[: int(cfg["dur"] * SR)]
    f = int(0.6 * SR); mix[-f:] *= np.linspace(1, 0, f)[:, None]
    fi = int(0.02 * SR); mix[:fi] *= np.linspace(0, 1, fi)[:, None]
    pk = np.abs(mix).max()
    if pk > 0.95:
        mix = np.tanh(mix * (0.95 / pk) * 1.1) / np.tanh(1.1) * 0.95
    return mix.astype(np.float32)
