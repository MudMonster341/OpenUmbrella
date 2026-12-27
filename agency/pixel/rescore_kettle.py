"""rescore_kettle.py - the new sound kit applied to the kettle v2 reel, plus the 5 s beach-hop look-test track.
    python agency/pixel/rescore_kettle.py            -> agency/workspace/pixel/kettle/v2/kettle_v2_newsound.mp4 (video stream copied)
                                                        agency/workspace/sound/kettle_v2_newsound.wav
                                                        agency/workspace/sound/beach_hop_5s.wav
Cue times come from agency/pixel/beats/kettle_v2.json (caption/readout events) and from the hop schedule in kettle2.py
(climb k: take-off beat.t + 0.35, landing beat.t + 1.05; descent j: take-off 27 + 0.8 j + 0.14, landing 27 + 0.8 j + 0.59)."""
import json, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import soundkit as K  # noqa: E402

ROOT = HERE.parent.parent
OUT = ROOT / "agency" / "workspace" / "sound"
VID = ROOT / "agency" / "workspace" / "pixel" / "kettle" / "v2" / "kettle_v2.mp4"


def kettle_cues(cfg):
    B = cfg["beats"]
    c = []
    for b in B:                                     # new caption appears at the event; the readout ticks just after it
        c.append((b["event"], "caption-swap", {}))
        if b["id"] <= 4 or b["id"] == 7:
            c.append((b["event"] + 0.07, "readout-tick", {}))
    for k in range(1, 5):                           # the four climbs
        tb = B[k]["t"]
        c += [(tb + 0.35, "hop-takeoff", {}), (tb + 1.05, "whoosh", {}), (tb + 1.05, "land-thud", {})]
        c.append((tb + 1.12, "sparkle", {"gain_db": -9}))
    c.append((B[4]["event"] + 0.02, "payoff-hit", {"gain_db": -3}))          # EVEREST: 70 C
    c.append((22.5, "payoff-hit", {}))                                         # weak tea, runny egg
    for j in range(4):                              # the four hops down
        t0 = 27.0 + 0.8 * j
        c += [(t0 + 0.14, "hop-takeoff", {"gain_db": -2}), (t0 + 0.59, "whoosh", {}), (t0 + 0.59, "land-thud", {"gain_db": -2 - j}),
              (t0 + 0.66, "readout-tick", {})]
    c.append((31.0, "sparkle", {"gain_db": -5}))                               # the closing question
    beds = [(0.0, "ambience-bed", {"kind": "beach", "t1": 4.2, "gain_db": -28}),
            (3.5, "ambience-bed", {"kind": "mountain", "t1": 22.3, "gain_db": -33}),
            (26.6, "ambience-bed", {"kind": "mountain", "t1": 31.2, "gain_db": -33}),
            (30.4, "ambience-bed", {"kind": "beach", "t1": 33.0, "gain_db": -28})]
    return c, beds


def beach_hop_cues():
    c = [(1.55, "hop-takeoff", {"gain_db": 2}), (2.33, "whoosh", {}), (2.33, "land-thud", {}),
         (3.30, "readout-tick", {"gain_db": -4}),           # the blink
         (4.00, "caption-swap", {"gain_db": -8})]           # the turn to the camera: a soft cloth/click
    beds = [(0.0, "ambience-bed", {"kind": "beach", "t1": 5.0, "gain_db": -30})]
    return c, beds


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    kit = K.Kit()
    cfg = json.loads((HERE / "beats" / "kettle_v2.json").read_text(encoding="utf-8"))
    cfg["name"] = "kettle"
    report = {}
    cues, beds = kettle_cues(cfg)
    mix, rep = K.render(cues, cfg["dur"], seed=11, music=("chiptune", cfg), music_gain_db=-12.0, beds=beds, kit=kit, target=-14.0)
    wav = OUT / "kettle_v2_newsound.wav"
    K.write_wav(wav, mix)
    mp4 = VID.with_name("kettle_v2_newsound.mp4")
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-v", "error", "-i", str(VID), "-i", str(wav), "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy",
                    "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-shortest", "-movflags", "+faststart", str(mp4)], check=True)
    rep["wav_measure"] = K.measure(wav)
    rep["mp4_measure"] = K.measure(mp4)
    report["kettle_v2_newsound"] = rep
    cues, beds = beach_hop_cues()
    mix, rep = K.render(cues, 5.0, seed=5, music=None, beds=beds, kit=kit, target=-14.0, hit_over_back_db=17.0)
    wav2 = OUT / "beach_hop_5s.wav"
    K.write_wav(wav2, mix)
    rep["wav_measure"] = K.measure(wav2)
    report["beach_hop_5s"] = rep
    (OUT / "report.json").write_text(json.dumps(report, indent=1, default=str), encoding="utf-8")
    for k, v in report.items():
        print(k, v["loudness"], v["master"], "wav", v["wav_measure"], v.get("mp4_measure", ""))


if __name__ == "__main__":
    main()
