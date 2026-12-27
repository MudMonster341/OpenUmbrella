"""run_ep.py - build one kitchen-set episode end to end, in ONE command:

    python agency/pixel/kitchen/run_ep.py films/universe/ep01 [--out agency/workspace/ep01] [--frames A:B] [--no-sound] [--no-checks] [--skip-render]

reads <ep dir>/beats.json (PRIVATE story data), renders the 3D picture of every distinct pose in headless Chrome (agency/looks/kitchen/render_kitchen.mjs), composes the 2D effects,
face, chip and captions (ep_scene.py), encodes the silent mp4 (1080x1920, 60 fps), builds the sound (ep_sound.py) and muxes it, writes the key stills, the contact sheet, the
beat-timing JSON, then runs filmcheck and the one-off autoreview and prints a measured report. Roles only in the code; the story lives in the beats file.

To swap in a new lead shading (the lead's lighting work in agency/looks/pixel3d_m3.js): the lead here is a COPY of the kettle geometry inside agency/looks/kitchen/kitchen.js
(the block "the lead" and the materials mLeadBody / mLead(...) with toon shading from SHADE in that file); paste the new lathe body and tone-edge shader there, keep the group
`grp`, S.lidG (lid + knob + whistle cap), S.lead0 and the face anchor, then re-run this one command. Poses are cached by their job + the md5 of kitchen.js when --skip-render
is given; without it every pose is re-rendered (about 160 ms each)."""
import sys, os, json, time, subprocess, hashlib, argparse
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE.parent / "looks3"))
import kitchen_palette as KP
import ep_anim, ep_scene, ep_fx

W, H, SC, FPS = 270, 480, 4, 60
RENDER = ROOT / "agency" / "looks" / "kitchen" / "render_kitchen.mjs"
PALKEYS = np.array(sorted({(c[0] << 16) | (c[1] << 8) | c[2] for c in KP.LIST}), np.int64)


def keys(img):
    return (img[..., 0].astype(np.int64) << 16) | (img[..., 1].astype(np.int64) << 8) | img[..., 2].astype(np.int64)


def palette_stats(img):
    k = keys(img); i = np.clip(np.searchsorted(PALKEYS, k), 0, len(PALKEYS) - 1)
    return int((PALKEYS[i] != k).sum()), int(len(np.unique(k)))


def luma(img):
    return (0.299 * img[..., 0] + 0.587 * img[..., 1] + 0.114 * img[..., 2]) / 255.0


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", **kw)


def render_poses(ep, frames, work, skip):
    """-> (job index per frame, raw array (n, H, W, 3) memmap, infos)"""
    keyf = {}; jobs = []; idx = {}
    for f in frames:
        j = ep.job(f); k = json.dumps(j, sort_keys=True)
        if k not in keyf: keyf[k] = len(jobs); jobs.append(j)
        idx[f] = keyf[k]
    work.mkdir(parents=True, exist_ok=True)
    (work / "cfg.json").write_text(json.dumps(dict(palette=KP.export())))
    (work / "jobs.json").write_text(json.dumps(jobs))
    stamp = hashlib.md5((json.dumps(jobs, sort_keys=True) + (ROOT / "agency/looks/kitchen/kitchen.js").read_text(encoding="utf-8")).encode()).hexdigest()
    sf = work / "stamp.txt"
    t0 = time.time()
    if skip and (work / "frames.bin").exists() and sf.exists() and sf.read_text() == stamp:
        print("render: cached poses reused", len(jobs))
    else:
        r = run(["node", str(RENDER), "--cfg", str(work / "cfg.json"), "--jobs", str(work / "jobs.json"), "--out", str(work)])
        print(r.stdout[-300:], r.stderr[-600:])
        sf.write_text(stamp)
    info = json.loads((work / "info.json").read_text())
    raw = np.memmap(work / "frames.bin", np.uint8, "r").reshape(-1, H, W, 3)
    return idx, raw, info["infos"], len(jobs), time.time() - t0


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("epdir"); ap.add_argument("--out", default=str(ROOT / "agency/workspace/ep01"))
    ap.add_argument("--frames"); ap.add_argument("--no-sound", action="store_true"); ap.add_argument("--no-checks", action="store_true"); ap.add_argument("--skip-render", action="store_true")
    a = ap.parse_args()
    t_all = time.time()
    epdir = (ROOT / a.epdir) if not Path(a.epdir).is_absolute() else Path(a.epdir)
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True); stills = out / "stills"; stills.mkdir(exist_ok=True)
    ep = ep_anim.Ep(epdir / "beats.json")
    f0, f1 = (0, ep.nf) if not a.frames else map(int, a.frames.split(":"))
    frames = list(range(f0, f1))
    idx, raw, infos, njobs, rs = render_poses(ep, frames, out / "_work", a.skip_render)
    slug = epdir.name
    silent = out / f"{slug}_silent.mp4"
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-vf", "scale=1080:1920:flags=neighbor",
                           "-c:v", "libx264", "-crf", "14", "-preset", "medium", "-pix_fmt", "yuv420p", "-r", str(FPS), "-movflags", "+faststart", str(silent)], stdin=subprocess.PIPE)
    kf = lambda t: int(round(t * 60))
    keyf = {"f000_frame0": 0, "heating": kf(4.3), "whistle": kf(5.5), "clamp": kf(7.0), "jet": kf(10.2), "panic": kf(11.6), "spit_flight": kf(12.0 + 0.18), "spit_splash": kf(12.36 + 0.05),
            "mug_filling": kf(13.1 + 0.55), "mug_full": kf(14.9), "page_soaked": kf(16.3), "tear_fall": kf(17.6), "page_on_lid": kf(18.3), "mug_look": kf(18.2), "happy": kf(18.7), "shock": kf(19.5),
            "slide": kf(20.4), "wide_mess": kf(22.0), "glint": kf(23.3), "plead": kf(25.0), "hop_apex": kf(25.95), "page2_flutter": kf(26.4), "end_card": kf(28.8), "last_frame": ep.nf - 1}
    keyset = {v: k for k, v in keyf.items()}
    col_n, miss, luma_med, changed, prev = [], 0, [], [], None
    cen, faces, imgs_sample, f_first, f_last, geo = [], [], {}, None, None, []
    sheet1 = {}
    for f in frames:
        j = idx[f]; base = np.array(raw[j]); info = infos[j]
        img, meas = ep_scene.draw_all(ep, f, base, info); arr = np.asarray(img)
        ff.stdin.write(arr.tobytes())
        m, nc = palette_stats(arr); miss += m; col_n.append(nc)
        if f % 6 == 0: luma_med.append(float(np.median(luma(arr))))
        if prev is not None: changed.append(int((np.abs(arr.astype(np.int16) - prev.astype(np.int16)).sum(axis=2) > 0).sum()))
        prev = arr
        kx0, kx1, ky0, ky1 = info["lead"]; cen.append(((kx0 + kx1) / 2.0, (ky0 + ky1) / 2.0, info["cam"], (ky1 - ky0 + 1)))
        if info["cam"] in ("A", "B", "K"): geo.append((f / 60.0, info["cam"], info["lead"], info["body"], info["face"], meas, info["sc"]))
        if meas and f % 30 == 0: faces.append((f / 60.0, info["cam"], meas, info["face"], info["body"]))
        if f == f0: f_first = arr.copy()
        f_last = arr
        if f in keyset: img.resize((W * SC, H * SC), Image.NEAREST).save(stills / f"{keyset[f]}.png")
        if f % 120 == 0: imgs_sample[f] = img
        if f % 60 == 0: sheet1[f] = img
    ff.stdin.close(); ff.wait()
    f_last = f_last.copy()
    # ---- sound
    final = out / f"{slug}_master.mp4"
    srep = {}
    full = f0 == 0 and f1 == ep.nf
    if not a.no_sound and full:
        import ep_sound
        wav = out / f"{slug}_sound.wav"
        srep = ep_sound.build(ep, wav)
        r = run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(silent), "-i", str(wav), "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", str(final)])
        print("mux:", r.stderr[-300:] or "ok")
    # ---- contact sheet (a frame every 2 s) and the timing JSON
    tiles = [(i, imgs_sample[i]) for i in sorted(imgs_sample)][:15]
    if tiles:
        tw, th = 202, 360; sheet = Image.new("RGB", (5 * (tw + 8) + 8, 3 * (th + 22) + 8), (24, 24, 24)); dd = ImageDraw.Draw(sheet)
        for k, (fi, im) in enumerate(tiles):
            x = 8 + (k % 5) * (tw + 8); y = 8 + (k // 5) * (th + 22)
            dd.text((x, y), f"t={fi / 60:.1f}s f{fi}", fill=(255, 255, 255)); sheet.paste(im.resize((tw, th), Image.NEAREST), (x, y + 14))
        sheet.save(out / f"{slug}_contact.png")
    if sheet1:
        tw, th = 135, 240; ks = sorted(sheet1); cols = 10; rows = (len(ks) + cols - 1) // cols
        ph = Image.new("RGB", (cols * (tw + 4) + 4, rows * (th + 14) + 4), (24, 24, 24)); dd = ImageDraw.Draw(ph)
        for k, fi in enumerate(ks):
            x = 4 + (k % cols) * (tw + 4); y = 4 + (k // cols) * (th + 14)
            dd.text((x, y), f"{fi / 60:.0f}s", fill=(255, 255, 255)); ph.paste(sheet1[fi].resize((tw, th), Image.BILINEAR), (x, y + 11))
        ph.save(out / f"{slug}_contact_phone.png")
    times = sorted({0.0, 2.7, 22.0, 27.0} | {cp["t0"] for cp in ep.B["captions"]} | {cp["t1"] for cp in ep.B["captions"] if cp["t1"] < ep.dur})
    beats = []
    for tt in times:
        ci, lines = ep.caption(tt + 0.01)
        beats.append(dict(id=len(beats), t=tt, event=tt, caption="|".join(lines) if lines else "", extra_text=str(ep.chip(tt + 0.01))))
    bj = dict(reel=slug, version="v1", title=slug, dur=ep.dur, fps=FPS, caption_box=[60, 248, 900, 136], cues=[dict(t=t, kind=k) for t, k in ep.cues()], beats=beats)
    if ep.B.get("post"): bj["post"] = ep.B["post"]                                            # the post block (caption, hashtags, first comment, cover_t) that tools/ship/ready.py reads
    (out / f"{slug}_beats.json").write_text(json.dumps(bj, indent=1), encoding="utf-8")
    # ---- measurements
    rep = dict(frames=len(frames), distinct_poses_rendered=njobs, render_s=round(rs, 1), palette_misses=miss, colours_mean=round(float(np.mean(col_n)), 1), colours_max=int(max(col_n)),
               median_luma_mean=round(float(np.mean(luma_med)), 3), median_luma_min=round(float(np.min(luma_med)), 3), median_luma_max=round(float(np.max(luma_med)), 3),
               changed_px_per_frame_mean=round(float(np.mean(changed)), 1), changed_px_per_frame_max=int(max(changed)), frames_with_zero_change=int(sum(1 for c in changed if c == 0)))
    steps = []
    for i in range(1, len(cen)):
        if cen[i][2] == cen[i - 1][2]:
            dd_ = max(abs(cen[i][0] - cen[i - 1][0]), abs(cen[i][1] - cen[i - 1][1]))
            if dd_ > 12: steps.append((round((f0 + i) / 60, 3), round(dd_, 1)))
    rep["lead_centre_steps_over_12px"] = steps
    rep["lead_centre_max_step_px"] = round(max((max(abs(cen[i][0] - cen[i - 1][0]), abs(cen[i][1] - cen[i - 1][1])) for i in range(1, len(cen)) if cen[i][2] == cen[i - 1][2]), default=0), 1)
    eyes = {}
    for cam_ in ("A", "B", "K"):
        ms = [g for g in geo if g[1] == cam_ and g[5] and not g[5]["blink"]]
        if ms: eyes[cam_] = [min(g[5]["eye_w"] for g in ms), max(g[5]["eye_w"] for g in ms), min(g[5]["eye_h"] for g in ms), max(g[5]["eye_h"] for g in ms)]
    rep["eye_w_min_max__h_min_max_by_cam"] = eyes
    gaps = []
    for (tt, c_, ld, bd, fc, m, sc_) in geo:
        if not m or c_ not in ("B", "K") or m["blink"]: continue
        sep = int(round(0.185 * m["body_w"])); hw = m["eye_w"] // 2
        gaps.append(min(fc[0] - sep - hw - bd[0], bd[1] - (fc[0] + sep + hw)))
    rep["eye_gap_to_silhouette_min_px_BK"] = int(min(gaps)) if gaps else None
    rep["lead_width_pct_of_frame_BK"] = {c_: [round(100.0 * min(g[2][1] - g[2][0] + 1 for g in geo if g[1] == c_) / 270, 1), round(100.0 * max(g[2][1] - g[2][0] + 1 for g in geo if g[1] == c_) / 270, 1),
                                              round(100.0 * float(np.median([g[3][1] - g[3][0] + 1 for g in geo if g[1] == c_])) / 270, 1)] for c_ in ("A", "B", "K") if any(g[1] == c_ for g in geo)}
    tf = [g for g in geo if g[5] and g[1] in ("B", "K")]
    rep["eye_mouth_pixels_on_a_shade_or_mid_tone__frames"] = [sum(1 for g in tf if g[5]["touch"] > 0), len(tf)]
    rep["eye_mouth_bbox_rel_to_face_centre"] = [min(g[5]["box"][0] - g[4][0] for g in tf), max(g[5]["box"][1] - g[4][0] for g in tf), min(g[5]["box"][2] - g[4][1] for g in tf), max(g[5]["box"][3] - g[4][1] for g in tf)] if tf else None
    mx = {}
    for g in geo:
        if g[5] and "mug_x1" in g[5]: mx[g[1]] = max(mx.get(g[1], 0), g[5]["mug_x1"])
    rep["mug_right_edge_max_x_by_cam"] = {k: round(v, 1) for k, v in mx.items()}
    rep["shots_s"] = [[round(a, 2), round(b, 2), n, round(b - a, 2)] for (a, b, n) in ep.shots()]
    rep["longest_shot_s"] = round(max(b - a for (a, b, n) in ep.shots()), 2)
    rep["repeat_frames"] = rep["frames_with_zero_change"]; rep["repeat_frames_pct"] = round(100.0 * rep["frames_with_zero_change"] / max(1, len(frames) - 1), 1)
    if full:
        d_ = np.abs(f_last.astype(np.int16) - f_first.astype(np.int16)).sum(axis=2) > 0
        ys, xs = np.nonzero(d_)
        rep["last_vs_first_frame_changed_px"] = int(d_.sum()); rep["last_vs_first_diff_bbox"] = [int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())] if len(xs) else None
    rep["sound"] = srep
    # ---- the checks
    if not a.no_checks and final.exists():
        r1 = run([sys.executable, str(ROOT / "tools/filmcheck/filmcheck.py"), str(final), "--expect-vertical"]); (out / "filmcheck.txt").write_text(r1.stdout + r1.stderr, encoding="utf-8")
        r2 = run([sys.executable, str(ROOT / "tools/autoreview/autoreview.py"), "--one-off", str(final), "--beats", str(out / f"{slug}_beats.json")]); (out / "autoreview_stdout.txt").write_text(r2.stdout + r2.stderr, encoding="utf-8")
        rep["filmcheck_exit"] = r1.returncode; rep["autoreview_exit"] = r2.returncode
        r3 = run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,width,height,r_frame_rate,duration", "-of", "json", str(final)]); rep["ffprobe"] = json.loads(r3.stdout)["streams"]
    rep["total_wall_s"] = round(time.time() - t_all, 1)
    (out / f"{slug}_report.json").write_text(json.dumps(rep, indent=1, default=str), encoding="utf-8")
    print(json.dumps({k: v for k, v in rep.items() if k != "sound"}, indent=1, default=str)[:3500])


if __name__ == "__main__":
    main()
