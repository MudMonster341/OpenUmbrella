#!/usr/bin/env python3
"""ready.py: the ready-to-post packager (agency/GOALS.md G2). One finished one-off reel in, one folder out; the user posts it BY HAND.

    python tools/ship/ready.py <reel>.mp4 --beats agency/pixel/beats/<name>.json --slug <slug> [--title "..."] [--force]

Writes agency/ready/<YYYY-MM-DD>-<slug>/ (gitignored AND in tools/publish/private_paths.txt: reels and captions never go to GitHub, CLAUDE.md rule 10):

    <slug>_ig.mp4              the Instagram encode (ship.py's ig_encode: the one encoder), checked by ig_check.py; REFUSES to finish if it fails
    <slug>_ig_autoreview.md    the one-off auto-review (tools/autoreview/oneoff.py) run on that file; REFUSES on a FAIL unless --force (then CHECKLIST says so loudly)
    cover.png                  1080x1920: the beat sheet's post.cover_t, else the hook frame (1.0 s)
    cover_grid_1080x1350.png   what the profile grid shows of it (centre crop)
    caption.txt                hook line, 1-3 short lines, the ending question, 5-12 hashtags: from the beat sheet's post.caption / post.hashtags
    first_comment.txt          from post.first_comment
    CHECKLIST.md               what passed, what failed or was forced, the file to post, the post time (left blank), watch it with sound first
    beats.json                 the beat sheet as packaged

Nothing is uploaded or posted by this code. Never invents facts: caption, hashtags and first comment come only from the beat sheet's own
`post` block. With no `post` block it writes a clearly marked DRAFT from the beat captions (and the sheet's `sources`) and says so.
`post.caption` is {"hook": str, "lines": [str, ...], "question": str}, or one string: first line the hook, last the question.
"""
from __future__ import annotations

import argparse, datetime, hashlib, json, re, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "ship")); sys.path.insert(0, str(ROOT / "tools" / "autoreview"))
import ig_check  # noqa: E402
import oneoff  # noqa: E402
from ship import ig_encode  # noqa: E402  (the one Instagram encode)

READY = ROOT / "agency" / "ready"
HOOK_FRAME_S = 1.0
GRID = (1080, 1350)            # what the profile grid shows of a 1080x1920 cover: a centre crop (4:5)
DRAFT_MARK = "[DRAFT - built from the beat captions, not written by the author. Edit it, then delete this line.]"


def clean(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").replace("|", " ").replace("*", "")).strip()


# ------------------------------------------------------------------------------------------------ the caption (pure: tested in selftest_ready.py)
def compose_post(beats: dict):
    """-> {"caption": str, "first_comment": str, "hashtags": [..], "draft": bool, "flags": [str]}. Only what the beat sheet says."""
    post = beats.get("post") or {}; flags = []; bl = beats.get("beats", [])
    cap = post.get("caption"); draft = False
    if isinstance(cap, str):
        ls = [l.strip() for l in cap.splitlines() if l.strip()]
        cap = {"hook": ls[0], "lines": ls[1:-1], "question": ls[-1]} if len(ls) >= 2 else None
    if not cap:
        draft = True; flags.append("DRAFT caption: the beat sheet has no post.caption; built from the beat captions (not written by the author)")
        texts = [clean(b.get("caption", "")) for b in bl]
        cap = {"hook": texts[0] if texts else "", "lines": texts[1:4] if len(texts) > 2 else [], "question": texts[-1] if len(texts) > 1 and "?" in texts[-1] else ""}
        if not cap["question"]: flags.append("no ending question: the last beat's caption has no '?'")
    lines = [clean(l) for l in cap.get("lines", [])]; hook = clean(cap.get("hook", "")); q = clean(cap.get("question", ""))
    if not hook: flags.append("no hook line")
    if not 1 <= len(lines) <= 3: flags.append(f"{len(lines)} body lines (want 1-3)")
    if q and not q.endswith("?"): flags.append("the ending line is not a question")
    if not q: flags.append("no ending question")
    long = [l for l in [hook] + lines + [q] if len(l) > 100]
    if long: flags.append(f"{len(long)} line(s) over 100 characters (keep them short)")
    tags = post.get("hashtags")
    if tags is None:
        tags = []; flags.append("NO HASHTAGS: the beat sheet has no post.hashtags (5-12 wanted); none invented")
    else:
        tags = [t if t.startswith("#") else "#" + t for t in (clean(x).replace(" ", "") for x in tags)]
        if len(set(t.lower() for t in tags)) != len(tags): flags.append("duplicate hashtags")
        if not 5 <= len(tags) <= 12: flags.append(f"{len(tags)} hashtags (want 5-12)")
    fc = clean(post.get("first_comment", "")) if post.get("first_comment") else ""
    if not fc:
        src = (beats.get("sources") or [""])[0]
        if src:
            fc = DRAFT_MARK + " " + clean(src); draft = True
            flags.append("DRAFT first comment: the beat sheet has no post.first_comment; taken from sources[0] (a research note, not written for readers)")
        else:
            flags.append("no first comment: the beat sheet has no post.first_comment and no sources")
    body = "\n".join(([DRAFT_MARK, ""] if draft and not post.get("caption") else []) + [hook, ""] + lines + ([""] if lines else []) + ([q, ""] if q else []) + [" ".join(tags)]).strip() + "\n"
    if len(body) > 2200: flags.append(f"caption is {len(body)} characters (Instagram's limit is 2,200)")
    return {"caption": body, "first_comment": (fc + "\n") if fc else "", "hashtags": tags, "draft": draft, "flags": flags}


def cover_time(beats: dict, dur: float):
    t = (beats.get("post") or {}).get("cover_t")
    named = t is not None
    t = HOOK_FRAME_S if t is None else float(t)
    return min(max(t, 0.0), max(0.0, dur - 0.1)), named


# ------------------------------------------------------------------------------------------------ the folder
def sh(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")


def make_cover(ig: Path, t: float, out_dir: Path):
    full = out_dir / "cover.png"; grid = out_dir / "cover_grid_1080x1350.png"
    r = sh(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.3f}", "-i", str(ig), "-frames:v", "1", "-vf", "scale=1080:1920:flags=lanczos", str(full)])
    r2 = sh(["ffmpeg", "-v", "error", "-y", "-i", str(full), "-vf", f"crop={GRID[0]}:{GRID[1]}:0:{(1920 - GRID[1]) // 2}", str(grid)])
    return full.exists() and grid.exists() and r.returncode == 0 and r2.returncode == 0


def checklist(out: Path, title, slug, src, ig, ig_res, rev, post, cover_t, cover_named, forced, refused, beats):
    mb = ig.stat().st_size / 1e6 if ig.exists() else 0
    L = [f"# Ready to post: {title}", ""]
    if refused:
        L += [f"## NOT READY: {refused}", "", "Nothing here should be posted. Fix the cause and run the packager again.", ""]
    if forced:
        L += ["## !!! FORCED !!!", "", f"**The one-off auto-review FAILED and this folder was made anyway with `--force`.** Blocking failures: {forced}. "
              "Read `" + f"{slug}_ig_autoreview.md" + "` before you decide to post this.", ""]
    ok_ig = ig_res is not None and all(g for g, _ in ig_res)
    L += ["Nothing was uploaded or posted by code. You post it by hand.", "",
          f"- [{'x' if ok_ig else ' '}] **Instagram file** `{ig.name}`: {mb:.1f} MB; ig_check " + ("PASS" if ok_ig else "FAIL" if ig_res is not None else "not run") + (f" ({sum(g for g, _ in ig_res)}/{len(ig_res)} checks)" if ig_res else "")]
    if ig_res and not ok_ig: L += [f"  - FAIL: {m}" for g, m in ig_res if not g]
    if rev:
        bad = [r for r in rev["checks"] if not r["pass"] and r["blocker"]]; warn = [r for r in rev["checks"] if not r["pass"] and not r["blocker"]]
        L += [f"- [{'x' if not bad else ' '}] **One-off auto-review** on the file to post: {rev['verdict']}, {sum(r['pass'] for r in rev['checks'])} passed, {len(bad)} blocking failures, {len(warn)} warnings (`{slug}_ig_autoreview.md`)"]
        L += [f"  - BLOCKING {r['id']} {r['name']}: {r['value']} (limit {r['limit']})" for r in bad] + [f"  - warning {r['id']} {r['name']}: {r['value']} (limit {r['limit']})" for r in warn]
        L += ["  - A pass means no KNOWN fault is present. It does not say the reel is good, and it counts text from the beat sheet, not the pixels."]
    L += [f"- [{'x' if (out / 'cover.png').exists() else ' '}] **Cover** `cover.png` (1080x1920) at {cover_t:.2f} s ({'named by the beat sheet' if cover_named else 'the hook frame: the beat sheet names none'}). "
          "`cover_grid_1080x1350.png` is the centre crop the profile grid shows: **look at it; any text in the top or bottom 15% of the cover is cut there.**",
          f"- [{'x' if post['caption'].strip() and not post['draft'] else ' '}] **Caption** `caption.txt` ({len(post['hashtags'])} hashtags) and `first_comment.txt`: " + ("DRAFT, read and edit it" if post["draft"] else "from the beat sheet's post block")]
    L += [f"  - flag: {f}" for f in post["flags"]]
    L += ["", "## Before you post", "",
          "- [ ] **Watch it with sound, on your phone, start to end.** No automatic check hears or sees the reel the way you do.",
          "- [ ] Read `caption.txt` and `first_comment.txt` aloud once; change anything you would not say.",
          "- [ ] Check the cover and the grid crop.", "", "Suggested post time: ____________ (you choose; this tool does not guess)", "",
          "## Files", "", f"- post this: `{ig.name}` (sha256 `{hashlib.sha256(ig.read_bytes()).hexdigest()[:16]}...`)" if ig.exists() else "- (no Instagram file made)",
          f"- source: `{Path(src).as_posix()}`", "- `beats.json`: the beat sheet as packaged", f"- made {datetime.datetime.now().strftime('%Y-%m-%d %H:%M')}"]
    (out / "CHECKLIST.md").write_text("\n".join(L) + "\n", encoding="utf-8")


def package(src, beats_path, slug, title=None, force=False, date=None, root=None):
    """-> (exit_code, out_dir). 0 = ready (or forced); 1 = refused"""
    src = Path(src).resolve(); beats = json.loads(Path(beats_path).read_text(encoding="utf-8"))
    out = (Path(root) if root else READY) / f"{date or datetime.date.today().isoformat()}-{slug}"; out.mkdir(parents=True, exist_ok=True)
    title = title or beats.get("title") or slug; ig = out / f"{slug}_ig.mp4"; post = compose_post(beats)
    shutil.copyfile(beats_path, out / "beats.json")
    (out / "caption.txt").write_text(post["caption"], encoding="utf-8"); (out / "first_comment.txt").write_text(post["first_comment"], encoding="utf-8")
    pr = oneoff.probe(src); dur = pr["vdur"]; ct, named = cover_time(beats, dur)
    refuse = lambda why, ig_res=None, rev=None: (checklist(out, title, slug, src, ig, ig_res, rev, post, ct, named, None, why, beats), print(f"REFUSED: {why}\n  -> {out / 'CHECKLIST.md'}"), (1, out))[-1]

    # 1. the Instagram encode (ship.py's), then ig_check
    if ig.exists(): ig.unlink()
    r = ig_encode(src, src, ig, pr["fps"])
    if r.returncode != 0 or not ig.exists(): return refuse("the Instagram encode failed: " + (r.stderr.strip().splitlines() or ["no output"])[-1])
    res = ig_check.check(ig); bad = [m for g, m in res if not g]
    print(("ok    " if not bad else "FAIL  ") + f"ig_check {sum(g for g, _ in res)}/{len(res)}" + "".join(f"\n      {m}" for m in bad))
    if bad: return refuse("ig_check failed: " + "; ".join(bad), res)

    # 2. the one-off auto-review, on the file that will be posted
    rev = oneoff.analyse(ig, beats); rep = out / f"{slug}_ig_autoreview.md"; oneoff.write_report(rev, rep)
    blockers = [r for r in rev["checks"] if not r["pass"] and r["blocker"]]
    print(f"{'ok  ' if not blockers else 'FAIL'}  one-off autoreview {rev['verdict']} ({len(blockers)} blocking, {sum(1 for r in rev['checks'] if not r['pass'] and not r['blocker'])} warnings) -> {rep.name}")
    forced = None
    if blockers:
        why = ", ".join(f"{r['id']} {r['name']} ({r['value']})" for r in blockers)
        if not force: return refuse("the one-off auto-review failed: " + why + " (use --force to package it anyway)", res, rev)
        forced = why; print(f"FORCED  packaging a reel that FAILED its auto-review: {why}")

    # 3. cover, caption (already written), checklist
    if not make_cover(ig, ct, out): return refuse("could not cut the cover frame", res, rev)
    cur = [b for b in beats.get("beats", []) if b.get("t", 0) <= ct][-1:]                    # the beat showing at the cover time: is its caption box inside the grid crop?
    box = (cur[0].get("caption_box") if cur else None) or beats.get("caption_box")
    if box:
        y0 = (1920 - GRID[1]) // 2
        if box[1] < y0 or box[1] + box[3] > y0 + GRID[1]: post["flags"].append(f"cover: the caption box (y {box[1]}-{box[1] + box[3]}) is cut by the grid crop (rows {y0}-{y0 + GRID[1]}); pick another cover_t or move the text")
    checklist(out, title, slug, src, ig, res, rev, post, ct, named, forced, None, beats)
    print(f"READY{' (FORCED)' if forced else ''}  {out}\n  post: {ig.name}; flags: {len(post['flags'])}" + "".join(f"\n  - {f}" for f in post["flags"]))
    return 0, out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("mp4"); ap.add_argument("--beats", required=True); ap.add_argument("--slug", required=True); ap.add_argument("--title")
    ap.add_argument("--force", action="store_true", help="package even if the one-off auto-review FAILS (the checklist says so loudly)")
    ap.add_argument("--date", help="YYYY-MM-DD for the folder name (default today)")
    a = ap.parse_args()
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", a.slug): ap.error("slug: lowercase letters, digits, - and _")
    return package(a.mp4, a.beats, a.slug, a.title, a.force, a.date)[0]


if __name__ == "__main__":
    sys.exit(main())
