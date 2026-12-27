"""run_l4.py - L4 (216x384, 5x): sprite-stacked kettle that turns with the camera, 2D beach layers with parallax.
python run_l4.py [--still-only]"""
import sys, time, math
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import timeline as TL
import beach2d as B
import outio as O
import stack4 as S4
from palette2 import P

M = 32
K = 46.0                                  # parallax: px per unit sin(angle) at layer factor 1.0
FACT = dict(sky=0.12, sea=0.35, obj=0.6, rock=1.0, grass=1.55)


def orbit_deg(o):
    return -16.0 + 24.0 * o                # camera arc, 24 degrees in total


def shifted(arr, dx, M):
    """crop width W from a canvas of width W+2M shifted by dx (positive moves content right)"""
    W = arr.shape[1] - 2 * M
    x0 = M - dx
    return arr[:, x0:x0 + W]


def main():
    still_only = "--still-only" in sys.argv
    prof = B.Profile("L4", 216, 384, 27, 1.0, 1, M=M)
    t0 = time.time()
    bch = B.Beach(prof)
    stack = S4.Stack(26)
    build = time.time() - t0
    W, H = prof.W, prof.H
    scale = 5
    keys = {"key": O.KEY_T, "face": O.FACE_T}
    stills = {}
    wr = None if still_only else O.Writer("L4", W, H)
    rng = range(TL.NF) if not still_only else [int(round(O.KEY_T * 60)), int(round(O.FACE_T * 60))]
    t1 = time.time()
    for i in rng:
        t = i / 60.0
        st = TL.state(t)
        phi = orbit_deg(st["orbit"])
        s = math.sin(math.radians(phi))
        sh = {k: int(round(-s * K * f)) for k, f in FACT.items()}
        # layers
        sky = bch.sky.copy(); bch.boat_draw(sky, t)
        g = bch.ground(t)
        img = sky.copy(); img[bch.yH:] = g[bch.yH:]
        # sea+ground move together with factor 'sea'..'obj' mix: ground shifted by obj factor 0.5 for the sand, sea by sea factor
        img_full = np.zeros_like(img)
        sky_s = shifted(sky, sh["sky"], M)
        out = np.array(sky_s)
        seaband = shifted(img, sh["sea"], M)
        sandband = shifted(img, sh["obj"] - 3, M)
        yS = bch.yS0 + 6
        out[bch.yH:yS] = seaband[bch.yH:yS]
        out[yS:] = sandband[yS:]
        def over(lay, d):
            l = shifted(lay, d, M); m = l[..., 3] > 0
            out[m] = l[..., :3][m]
        over(bch.obj, sh["obj"])
        rock_before = out.copy()
        over(bch.rock, sh["rock"])
        # hero
        p = st["p"]
        S0 = (bch.S[0] - M + sh["obj"], bch.S[1]); E0 = (bch.E[0] - M + sh["rock"], bch.E[1])
        hx = S0[0] + (E0[0] - S0[0]) * p
        hy = S0[1] + (E0[1] - S0[1]) * p - st["arc"] * prof.R
        # shadow (same rules as the 2D options, simplified: on the ground under the hero, on the rock top when p > 0.55)
        R = prof.R
        on_rock = p >= 0.55
        gx = S0[0] + (E0[0] - S0[0]) * min(1.0, p / 0.55) * 0.45 if not on_rock else E0[0] - (1 - (p - 0.55) / 0.45) * R * 1.2
        gy = hy + st["arc"] * R if not on_rock else E0[1]
        if p < 0.01: gx, gy = S0
        if p > 0.99: gx, gy = E0
        sc = 1.0 / (1.0 + 0.22 * st["arc"])
        rx, ry = R * 0.95 * sc, R * 0.26 * sc
        gx -= R * 0.18
        Y, X = np.mgrid[0:H, 0:W]
        d = ((X - gx) / rx) ** 2 + ((Y - gy) / ry) ** 2
        core = d < 0.55; pen = (d >= 0.55) & (d < 1) & (((X + Y) & 1) == 0)
        c1, c2 = (P["sand1"], P["sand2"]) if not on_rock else (P["st1"], P["st2"])
        rm = shifted(bch.rock_mask_top[..., None].astype(np.uint8), sh["rock"], M)[..., 0] > 0
        okm = ~rm if not on_rock else rm
        out[pen & okm] = c2; out[core & okm] = c1
        sx, sy = st["sx"], st["sy"]
        if st["smear"]:
            sx, sy = 0.80, 1.38
        yaw = st["turn"] * 30.0
        psi = yaw + phi
        turn_eff = max(-1.0, min(1.0, math.sin(math.radians(psi)) / 0.9))
        S4.draw_stack_hero(out, stack, hx, hy, psi, sx, sy, st["tilt"], st["breath"], st["gx"], st["gy"], st["expr"], st["closed"], st["half"], turn_eff, st["smear"])
        over(bch.grass(t), sh["grass"])
        if wr:
            wr.write(out)
        for k, kt in keys.items():
            if i == int(round(kt * 60)):
                stills[k] = (out.copy(), (hx, hy, st, psi))
    render_s = time.time() - t1
    if wr:
        wr.close()
    full = {k: O.full(v[0], scale) for k, v in stills.items()}
    full["key"].save(O.OUT / "L4_key.png"); full["face"].save(O.OUT / "L4_face_full.png")
    for k, (img, (hx, hy, st, psi)) in stills.items():
        fx = (hx + math.sin(math.radians(psi)) * 0.93 * 26) * scale
        fy = (hy - 0.98 * 26 * st["sy"] * 0.89) * scale
        O.crop(full[k], fx, fy).save(O.OUT / f"L4_crop_{k}.png")
    info = dict(grid=f"{W}x{H}", scale=scale, build_s=round(build, 2), frames=len(rng), render_s=round(render_s, 1), ms_per_frame=round(1000 * render_s / len(rng), 1))
    O.write_timing("L4", info)
    print("L4", info)


if __name__ == "__main__":
    main()
