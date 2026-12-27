"""ep_sound.py - the sound of a kitchen-set episode: no narrator. A quiet music-box bed (ours, procedural), the CC0 kit's caption blip / tick / hop / thud / payoff hit / sparkle
(agency/pixel/soundkit.py, packs all CC0), and a set of procedural effects of our own for the things the packs do not have (no water, steam, paper or whistle files exist in them):
relay tick and hum, lid pops and rattles, the whistle, steam hiss and a rolling boil, the spit and the plop, drips, the paper rips. Every time comes from the animation's cue
times (ep_anim.Ep), so a retimed beat moves its sound. Target -14 LUFS, true peak at or below -1.5 dBFS. NOBODY HAS LISTENED TO THIS: it is measured, not judged."""
import sys
from pathlib import Path
import numpy as np
from scipy import signal

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import soundkit as K

SR = K.SR
G = dict(whistle=-17.0, hum=-14.0, hiss=-22.0, boil=-23.0, spit=-16.0, plop=-14.0, drip=-24.0, tink=-17.0, music=-8.0, syn_peak=-6.0, kit_peak=-9.0)   # r2: tuned so the whistle no longer jumps 16 dB over the rest (LRA 15.2 -> about 4 LU)


def tt(d): return np.arange(int(d * SR)) / SR


def env_ad(n, a, d):
    e = np.ones(n, np.float32); na = max(1, int(a * SR)); e[:na] = np.linspace(0, 1, na); nd = max(1, int(d * SR)); e[-nd:] *= np.linspace(1, 0, min(nd, n)) ** 1.5
    return e


def noise(rng, d): return rng.standard_normal(int(d * SR)).astype(np.float32)


def bp(x, lo, hi):
    sos = signal.butter(3, [lo, hi], "bandpass", fs=SR, output="sos"); return signal.sosfilt(sos, x).astype(np.float32)


def lp(x, hi):
    sos = signal.butter(3, hi, "lowpass", fs=SR, output="sos"); return signal.sosfilt(sos, x).astype(np.float32)


def put(buf, y, t, gain_db=0.0, pan=0.0):
    K.add(buf, np.stack([y, y], axis=1) if y.ndim == 1 else y, t, gain_db, pan)


def tone(f0, f1, d, harm=(1.0,), vib=0.0, vibhz=6.0):
    t = tt(d); f = np.linspace(f0, f1, len(t)) * (1 + vib * np.sin(2 * np.pi * vibhz * t)); ph = 2 * np.pi * np.cumsum(f) / SR
    return sum(h * np.sin((k + 1) * ph) for k, h in enumerate(harm)).astype(np.float32)


def whistle(rng, d, t_press):
    """a kettle shriek: 2.5-3.1 kHz glide with vibrato and 2 harmonics plus breath; at t_press the pitch drops and it is pinched shut over 0.4 s"""
    n = int(d * SR); t = np.arange(n) / SR
    f = 2500 + 520 * (1 - np.exp(-t / 0.5)) - np.where(t > t_press, 900 * np.minimum(1, (t - t_press) / 0.35), 0)
    f = f * (1 + 0.012 * np.sin(2 * np.pi * 6.5 * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) + 0.35 * np.sin(2 * ph) + 0.12 * np.sin(3 * ph)
    y = y + 0.25 * bp(noise(rng, d), 2200, 4200)
    env = np.minimum(1, t / 0.05) * np.where(t > t_press, np.clip(1 - (t - t_press) / 0.4, 0, 1), 1.0)
    return (y * env).astype(np.float32)


def music(dur, ducks):
    """a quiet music box: a four-chord loop in A minor at 84 bpm, plucked arpeggio (triangle + sine) and a soft bass; ducked by `ducks` [(t0, t1, dB)]"""
    n = int(dur * SR); out = np.zeros(n, np.float32)
    beat = 60.0 / 84.0; chords = [(57, [0, 3, 7, 12]), (53, [0, 4, 7, 12]), (48, [0, 4, 7, 12]), (55, [0, 4, 7, 11])]      # A min, F, C, G (root midi, intervals)
    pat = [0, 2, 1, 3, 2, 1, 3, 2]
    t0 = 0.0; k = 0
    while t0 < dur:
        root, iv = chords[(k // 8) % 4]; semi = root + 12 + iv[pat[k % 8]]
        f = 440.0 * 2 ** ((semi - 69) / 12.0); d = 0.9
        t = tt(d); y = (0.7 * signal.sawtooth(2 * np.pi * f * t, 0.5) + 0.3 * np.sin(2 * np.pi * 2 * f * t)) * np.exp(-t * 5.5)
        y = lp(y.astype(np.float32), 3200) * (0.9 + 0.1 * (k % 2))
        i = int(t0 * SR); m = min(len(y), n - i)
        if m > 0: out[i:i + m] += y[:m]
        if k % 8 == 0:
            fb = 440.0 * 2 ** ((root - 12 - 69) / 12.0); tb = tt(2.2); b = np.sin(2 * np.pi * fb * tb) * np.exp(-tb * 1.4) * 0.8
            i = int(t0 * SR); m = min(len(b), n - i)
            if m > 0: out[i:i + m] += b[:m]
        t0 += beat / 2; k += 1
    g = np.ones(n, np.float32)
    for (a, b_, dbv) in ducks:
        i0, i1 = int(a * SR), int(min(b_, dur) * SR); r = int(0.15 * SR)
        g[i0:i1] = np.minimum(g[i0:i1], 10 ** (dbv / 20))
        if i0 - r >= 0: g[i0 - r:i0] = np.minimum(g[i0 - r:i0], np.linspace(1, 10 ** (dbv / 20), r))
        if i1 + r <= n: g[i1:i1 + r] = np.minimum(g[i1:i1 + r], np.linspace(10 ** (dbv / 20), 1, r))
    out *= g
    return out / (np.abs(out).max() or 1.0)


def build(ep, wav_path):
    c = ep.c; dur = ep.dur; rng = np.random.default_rng(11)
    kit = K.Kit(); n = int((dur + 0.5) * SR)
    kitbuf = np.zeros((n, 2), np.float32); syn = np.zeros((n, 2), np.float32); used = []
    # ---- kit cues (CC0 packs)
    krng = np.random.default_rng(7)
    def kc(t, kind, g=0.0, **p):
        y, names = K.make_cue(kit, krng, kind, p); K.add(kitbuf, y, t - 1.0, g, p.get("pan", 0.0)); used.append((round(t, 3), kind, names))
    for cp in ep.B["captions"]: kc(cp["t0"] if cp["t0"] > 0.05 else 0.12, "caption-swap", -6)
    for e in ep.B["chip"]: kc(e["t"], "readout-tick", -4)
    kc(c["tear1"], "payoff-hit", -3)
    kc(c["land1"], "land-thud", -14)
    kc(c["hop"][0], "hop-takeoff", -4)
    kc(c["land2"], "land-thud", -6)
    kc(c["glint"], "sparkle", -14)
    kc(c["comments_icon"], "readout-tick", -8)
    # ---- procedural effects (ours)
    def sfx(t, y, g, pan=0.0, name=""):
        put(syn, y, t, g, pan); used.append((round(t, 3), "synth:" + name, []))
    # lid pop with its puff
    d = 0.5; y = (noise(rng, d) * 0.5).astype(np.float32); y = bp(y, 900, 7000) * env_ad(len(y), 0.004, 0.4)
    y[: int(0.03 * SR)] += tone(220, 90, 0.03, (1.0,)) * 1.2
    sfx(c["lid_pop"], y, -8, 0, "lid_pop_puff")
    # relay tick and the base's hum (rising, then steady under the whole boil)
    tick = bp(noise(rng, 0.02), 700, 4500) * env_ad(int(0.02 * SR), 0.0005, 0.015); sfx(c["heat_on"], tick, -7, 0.3, "relay_tick")
    hd = c["tear1"] - c["heat_on"] + 0.5; th = tt(hd); f = 58 + 22 * (1 - np.exp(-th / 6.0))
    hum = (np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.5 * np.sin(4 * np.pi * np.cumsum(f) / SR) + 0.25 * np.sin(6 * np.pi * np.cumsum(f) / SR)).astype(np.float32)
    hum *= np.minimum(1, th / 1.5) * np.minimum(1, (hd - th) / 0.5) * (0.6 + 0.4 * np.minimum(1, th / 8)); sfx(c["heat_on"] + 0.03, hum, G["hum"], 0, "base_hum")
    # lid rattle: a tink on each upward step of the lid
    prev = 0.0; last_t = -1
    for f in range(1, ep.nf):
        L = ep.lead(f); lid = L["lid"]; tsec = f / 60.0
        lvl = ep.rattle_level(tsec)
        if lvl >= 1 and lid > prev and lid <= 2.0 and tsec - last_t > (0.5 if lvl == 1 else 0.16) and not (c["lid_pop"] <= tsec < c["lid_pop"] + 0.4):
            y = (tone(1500 + 120 * lvl, 1100, 0.025, (1.0, 0.3)) * env_ad(int(0.025 * SR), 0.0005, 0.02) + 0.4 * bp(noise(rng, 0.025), 1800, 6000) * env_ad(int(0.025 * SR), 0.0005, 0.02))
            sfx(tsec, y.astype(np.float32)[: int(0.03 * SR)], G["tink"] + 2 * lvl, -0.2, "lid_tink"); last_t = tsec
        prev = lid
    # whistle (7.2 -> pinched shut at the press, gone by 9.0)
    wd = c["whistle"][1] - c["whistle"][0] + 0.15
    sfx(c["whistle"][0], whistle(rng, wd, c["lid_press"] - c["whistle"][0]), G["whistle"], 0.1, "whistle")
    # the squeak and the muffled thump of pressing the lid down
    sfx(c["lid_press"], tone(700, 420, 0.07, (1.0, 0.4)) * env_ad(int(0.07 * SR), 0.003, 0.05), -12, 0, "lid_press_squeak")
    # the seam jet: a steady hiss growing over a second, wider and louder at the boil; a low rolling boil under it
    jd = c["jet"][1] - c["jet"][0]; hs = bp(noise(rng, jd + 0.4), 2200, 8500); th = tt(jd + 0.4)
    hs *= np.minimum(1, th / 1.2) * (0.55 + 0.45 * (0.5 + 0.5 * np.sin(2 * np.pi * 0.7 * th))) * (0.7 + 0.5 * np.clip((th - (c["panic"] - c["jet"][0])) / 2.0, 0, 1)); hs *= np.minimum(1, (jd + 0.4 - th) / 0.3)
    sfx(c["jet"][0], hs.astype(np.float32), G["hiss"], 0, "steam_hiss")
    bd = c["tear1"] - c["panic"]; bb = lp(noise(rng, bd), 420); thb = tt(bd); bb *= (0.5 + 0.5 * np.abs(np.sin(2 * np.pi * 3.1 * thb + np.cumsum(rng.standard_normal(len(thb))) * 0.003))) * np.minimum(1, thb / 2)
    sfx(c["panic"], bb.astype(np.float32), G["boil"], 0, "rolling_boil")
    # the spit: a spurt, then a plop in the mug 0.36 s later (the mug fills: pitch of the plop rises with the level)
    for i, ts in enumerate(c["spit"]):
        y = bp(noise(rng, 0.36), 1200, 7000) * env_ad(int(0.36 * SR), 0.01, 0.2) * 0.9; sfx(ts, y.astype(np.float32), G["spit"], 0.35, "spit")
        pl = (tone(520 + 80 * i, 170 + 30 * i, 0.16, (1.0, 0.3)) * env_ad(int(0.16 * SR), 0.002, 0.14) + 0.5 * bp(noise(rng, 0.08), 900, 5000)[: int(0.16 * SR)].mean() * 0).astype(np.float32)
        pl[: int(0.06 * SR)] += (bp(noise(rng, 0.06), 800, 5000) * env_ad(int(0.06 * SR), 0.001, 0.05) * 0.6).astype(np.float32)
        sfx(ts + 0.36, pl, G["plop"], 0.4, "plop")
    # drips off the soaked page onto the lid
    for k in range(3):
        tc = 13.9 + k * 0.17
        while tc < c["tear1"]:
            tp = tc + 0.20
            if tp < c["tear1"]: sfx(tp, (tone(1700, 1000, 0.05, (1.0,)) * env_ad(int(0.05 * SR), 0.001, 0.04)).astype(np.float32), G["drip"] + k, -0.3 + 0.3 * k, "drip")
            tc += 0.62
    # the perforation parts (a ragged crackle), the soaked tear (wet and low), the page lands, the page slides off
    def rip(t, d, lo, hi, g, name, n_fl=7):
        x = bp(noise(rng, d), lo, hi); e = np.zeros(len(x), np.float32)
        for k in range(n_fl):
            a = int(rng.uniform(0, 0.9) * len(x)); w = int(rng.uniform(0.01, 0.04) * SR); e[a:a + w] += np.linspace(1, 0, min(w, max(1, len(x) - a)))[: len(e[a:a + w])] * rng.uniform(0.5, 1.0)
        e = np.clip(e + 0.15, 0, 1) * env_ad(len(x), 0.003, d * 0.5)
        sfx(t, (x * e).astype(np.float32), g, 0.0, name)
    rip(c["perf"], 0.45, 1500, 7500, -15, "perforation_parts", 9)
    rip(c["tear1"] - 0.02, 0.35, 500, 5000, -7, "wet_tear")
    sfx(c["land1"], (lp(noise(rng, 0.09), 380) * env_ad(int(0.09 * SR), 0.002, 0.07)).astype(np.float32) * 2.0, -9, 0, "page_smack")
    sfx(c["slide"][0], (bp(noise(rng, c["slide"][1] - c["slide"][0]), 300, 2500) * env_ad(int((c["slide"][1] - c["slide"][0]) * SR), 0.15, 0.3) * 0.5).astype(np.float32), -22, 0.2, "page_slide")
    rip(c["rip"][0], 0.22, 2000, 8500, -6, "dry_rip", 5)
    # the tab's flash tick on each tear is the kit's readout tick; the comments icon pop is the kit's too
    # ---- the music bed, ducked under the whistle and just before the payoff hit
    mus = music(dur + 0.5, [(c["whistle"][0] - 0.05, c["whistle"][1] + 0.3, -7), (c["tear1"] - 0.12, c["tear1"] + 0.5, -9), (c["hop"][0] - 0.1, c["rip"][1] + 0.1, -6)])
    # ---- mix: stems at fixed relative levels, then the master (-14 LUFS, true peak <= -1.5 dBFS)
    def peak_to(x, db_): return x * (10 ** (db_ / 20) / (np.abs(x).max() or 1.0))
    kitbuf = peak_to(kitbuf, G["kit_peak"])
    syn = syn * 10 ** (G["syn_peak"] / 20)
    used.append((0.0, "music_bed:procedural music box, 84 bpm, ducked under the whistle, the tear and the hop", []))
    mix = kitbuf + syn + np.stack([mus, mus], axis=1) * 10 ** (G["music"] / 20)
    mix = mix[: int(dur * SR)]
    fi, fo = int(0.02 * SR), int(0.25 * SR)
    mix[:fi] *= np.linspace(0, 1, fi)[:, None]; mix[-fo:] *= np.linspace(1, 0, fo)[:, None]
    out, m, info = K.master(mix, -14.0, tp_max=-1.5, tmp=Path(wav_path).with_name("_master_tmp.wav"))
    K.write_wav(wav_path, out)
    return dict(loudness=m, master=info, n_events=len(used), events=sorted(used, key=lambda u: u[0]))
