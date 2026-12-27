# Production grade: what it means for our reels, and how we judge it

**ADOPTED 2026-12-27 by the user ("Yes, adopt it") as the standard every reel is graded against.** Adopted on these terms: every new check warns, never blocks, until a planted-fault test and the user-note regression run (§3.6) prove it; then it may block. Changing a bar needs the user's yes. Bars marked
*provisional* should warn, not block, until the regression run (§3.6) supports them.

## 0. What I measured first

Optical flow (Farneback, 240x426) and image stats (540x960) at 30 fps, run on the two 3D references and on our renders
the user has rated. The script is scratch code and not committed.

| Video | luma p2/p98 | rel. flow accel p95 | non-cut pops/min | user's verdict |
|---|---|---|---|---|
| ref3d-DhbFapateJF (rally, 60 fps, one shot) | 36 / 233 | **1.02** | 0 | reference |
| ref3d-DhOL7zZJbC- (pirate, 30 fps, 24 shots) | 17 / 215 | **0.60** | 6.1 | reference |
| agency `looks/C.mp4` | 54 / 209 | 0.69 | 0 | "all horrible" |
| part2_draft_v4 | 11 / 249 | 1.44 | 8.7 | "HORRIBLE", 2/10 |
| p2_m1_m2 (roof) | 2.5 / 249 | 1.46 | 10.1 | 6/10 |
| p2_m2_v5 | 2 / 249 | 1.46 | 7.9 | "good enough" |
| part1_base_v5 | 12 / 248 | 1.60 | 20.9 | posted, 30% skip |

*Relative flow acceleration* = mean |flow(t+1) − flow(t)| ÷ (mean |flow| + 1 px). High means motion changes abruptly
between frames. **Units (clarified 2026-12-27):** flow is measured at 240x426 and scaled to 1080-wide pixels before the
+1 px is added. **The table above did not leave cuts out.** With the frames at each cut masked, the pirate reference is
0.39 and p2_m2_v5 is 1.14-1.16; the rally (1.02) and look C (0.69) do not change. So part of the gap in point 1 below was
editing. The check masks cuts and scores each shot alone.

1. **Two measures separate the references from us.** Tone range: the references roll off (p2 ≥ 17, p98 ≤ 233), while
   every one of our 3D renders clips. Flow acceleration: 0.60-1.02 for the references, 1.44-1.60 for ours.
2. **Nothing whole-frame separates the user's 2/10 from the 6/10.** Look C, which the user called horrible, scores
   smoother than the rally reference because almost nothing in it moves.
3. **Neither reference has a character** (one is a car, one is scenery). They can calibrate light, material, camera and
   sound, but not acting, faces or contact. **The user must pick a character-led 3D reference before any motion bar can block.**
4. The pirate reference's true peak is 0.0 dB, which fails our own A3. A reference is a measurement, not an authority.

So image statistics are a floor, not a judge. For 3D we can do better, because **we own the renderer**. It can export
ground truth for every frame: bone positions, the camera matrix, depth and object IDs. **T** below marks a measure that
needs this export (build item 5).

---

## 1. The definition, by layer

"Production" means a stranger on a phone, with sound on, can't tell it from paid studio work in the first 3 s, and
nothing later breaks that impression. **Critic** = no instrument exists yet, so the critic applies the test given.

### 1.1 Image

| # | Criterion (why) | Measure | Production bar |
|---|---|---|---|
| I1 | Tone range rolls off (clipping reads "cheap render", missing tone mapping) | per shot luma p2, p98; share ≤ 3 and ≥ 252 | p2 ≥ 12, p98 ≤ 240, clipped ≤ 0.5% |
| I2 | Key, fill and rim; one light direction ("shadows and light aren't there", 2026-11-23) | **T** hero mask: lit-half ÷ shadow-half luma; silhouette edge vs background | key:fill 2:1-6:1; edge ΔL ≥ 15 |
| I3 | Contact and occlusion: objects sit rather than float | **T** depth+ID: ring under each grounded object vs a ring 2x wider | ≥ 15% darker, every grounded object |
| I4 | Depth ("EXTREME DEPTH IN EACH FRAME", 2026-11-17) | **T** depth histogram near/mid/far; far ÷ near RMS contrast | each band ≥ 10% in wide shots; ratio ≤ 0.7 |
| I5 | Materials differ ("finished look") | Critic: 3 material crops side by side, named blind | 3 of 3 |
| I6 | No aliasing, shimmer or banding | on **lossless** frames, before encode: SSIM of a 1x frame vs 2x supersampled, edges only; temporal std of edge pixels over a 1 s held camera; runs of one value > 24 px inside smooth gradients | ≥ 0.97; ≤ 1.5 levels; 0 runs. On the IG file these are useless: encoder noise fills every histogram gap |
| I7 | One grade per film | per-shot mean Lab a*, b* vs the film median | ΔE ≤ 6 unless the shot is tagged as a mood change |

**Techniques:** which of the fourteen named 3D techniques a shot should use, and how to tell each one worked, is in
[TECHNIQUES_3D.md](TECHNIQUES_3D.md) (added at the user's request, 2026-12-27). It is a checklist that warns; it changes no bar.

### 1.2 Motion (the user's most repeated note: "choppy", 2026-11-14/16/19/22)

| # | Criterion | Measure | Production bar |
|---|---|---|---|
| M1 | Smooth, not choppy | image: relative flow acceleration p95 per shot, cuts masked, **and in every 2 s window inside a shot** (added 2026-12-27: over a 4 s shot the p95 misses a 3-frame snap, 0.30; over 2 s it catches it, 1.77); **T** per-joint jerk p99 (character heights/s³) | flow ≤ 1.0 *provisional*, in both; a low score on a mostly still frame proves nothing, so the strips must be read too; jerk set from the character reference |
| M2 | Ease and spacing | **T** speed over the first and last 10% of each move ÷ peak speed | ≤ 40% at both ends unless the move is tagged as a hit |
| M3 | Anticipation | **T** before each move > 1 height/s, a counter-move within the previous 3-12 frames (60 fps) | ≥ 80% of big moves |
| M4 | Follow-through, overlap, secondary motion | **T** lag of the speed-curve cross-correlation, parent → child (hip→chest→head, shoulder→hand, body→hair/ears) | child lags 2-8 frames on ≥ 70% of moves; no secondary part frozen while the body moves |
| M5 | Weight on landing | **T** root dip after each contact | ≥ 2% of height within 6 frames |
| M6 | No foot slide | **T** foot horizontal speed while below the contact height | ≤ 0.5% of leg length per frame |
| M7 | No interpenetration ("can see through it"; the leg through the parapet) | **T** bone capsules vs collider boxes and other characters | 0 frames > 1 cm |
| M8 | No pops | image: frame-diff spike > 4x the local median, not at a cut or tagged transition, with the region reported; **T** visibility toggles with no scale or opacity ramp | 0 unplanned |
| M9 | Smooth camera | **T** camera position and angle jerk; V7 (exists) on the image side | p99 set from the rally reference's chase cam |

M1's image metric stays as a cross-check after telemetry arrives, because it is the one motion check the builder's
export can't affect.

### 1.3 Staging and edit

| # | Criterion | Measure | Production bar |
|---|---|---|---|
| E1 | Readable at phone size in 1 s | **T** hero mask area and face height; Critic: frame at 360x640 beside its black silhouette, "what is happening?" | hero ≥ 8% of frame (medium); face ≥ 154 px tall (close-up); silhouette read |
| E2 | Eye path survives cuts | **T** hero centroid, last frame of shot N vs first frame of N+1 | ≤ 25% of the width apart unless tagged as a jump |
| E3 | Cut rhythm | shots vs word timings and audio onsets | a new read every ≤ 3 s (both refs ≈ 2.0-2.45 s); cuts ±2 frames of a word, beat or action |
| E4 | One read at a time, held | reads in the direction file vs time | ≥ 0.6 s + 0.25 s per on-screen word |
| E5 | Text clear of faces and UI | C1, T4, D3 (exist) | as today |

### 1.4 Sound

| # | Criterion | Measure | Production bar |
|---|---|---|---|
| A1 | Loudness | ebur128 | −14 ±1 LUFS, TP ≤ −1 dBTP, LRA 1.5-5 (refs: −14.1/−14.2, LRA 2.1) |
| A2 | Words clear | voice vs bed stems while words sound (A9); ASR match (S3) | ≥ 10 dB; ≥ 0.95 |
| A3 | Clean voice | noise floor in pauses within lines; clipped samples | ≤ −60 dBFS; 0 |
| A4 | Sync | audio onsets (spectral flux) vs visual events (pops, contacts, the hit) | ≤ 1 frame at 60 fps |
| A5 | Voice not monotone | E1-E3 (`emotion.py`) | warn until the user rates a voice |
| A6 | Sounds good | **The user listens.** Critic reads a spectrogram and momentary-loudness plot for gaps, hiss and harsh 2-5 kHz | a "listened by, date" line is required |

### 1.5 Story

S1 hook (scriptcheck V4b/H1-H4 and autoreview H1-H5 exist). S2 every sentence understood on first hearing (script-critic
plus the user). S3 payoff: the critic writes the hook's question and the ending's answer in one line each, and fails if
they don't match. **S4 outcome: 3 s hold and skip rate per post. This is the only ground truth we have; everything above
is a proxy for it.**

---

## 2. Grades

| Grade | Bars |
|---|---|
| **F**: shown to no one | any autoreview blocker, or an I6/M7/M8 fault on the hero |
| **Draft**: user sees it, labelled draft | autoreview exit 0; motion pack (§3.1) made and read by the critic |
| **Postable** | Draft + I1 at p2 ≥ 6 / p98 ≤ 246 + M1 flow ≤ 1.2 + M6-M8 zero + A1-A4 + rubric mean ≥ 2.0 with no 0 + regression set clean + the user watched with sound |
| **Production** | Postable + every §1 bar + no rubric score below 2 + blind A/B win rate ≥ 40% against the references |

**Fix until it passes (the user, 2026-12-27: "keep fixing till its passed the standard ... keep the standard high").** A
deliverable goes back for fixes until it meets the bars; the old two-round limit on the critic does not apply here. The user
reviews after it passes. No bar is lowered to get there: if the user then rejects something that passed, the standard is
what gets corrected. A silent look test is graded on the look and motion criteria only, and the report lists every
criterion that no instrument could judge.

**On today's numbers every one of our 3D renders fails I1 and M1 at Postable**, including part1_base_v5, which was
posted. The bar is stricter than what we have shipped on purpose. Whether to accept that is the user's first decision.

---

## 3. The judging process

### 3.1 Review motion as motion
Contact sheets at 1-2 fps can't show choppiness, because the fault is between frames. `motionpack` writes:
- **Strips:** 12 consecutive frames at the native rate, around:
  - the 8 worst flow-acceleration windows;
  - every cut, ±4 frames;
  - every contact (**T**);
  - 4 random times.
- **Onion skins:** the same 12 frames blended into one image. Uneven spacing and snaps become visible in a still, which
  is what the critic can read.
- **Speed curves:** for root, hands and head (**T**).
- **2 s clips:** for the user.

### 3.2 Blind A/B against the references
Each pair is our frame and a reference frame of the same moment type (wide, close on the hero object, fast action, low
light), cropped to match, captions masked, shuffled. The answer key is never given to the critic. The critic picks the
more finished frame and names the deciding criterion.

**Control pairs** are mixed in: reference vs part2_draft_v4, and p2_m1_m2 vs part2_draft_v4. If the critic gets fewer
than 90% of them right, the round is void. A same-family critic that prefers our style then shows up as a number.

### 3.3 Rubric with evidence
The film-critic scores every §1 criterion 0-3: 0 = fault, 2 = postable, 3 = matches the reference. Each score cites a
timecode, an image path and what is visible; a score without evidence counts as 0. Anchor images for 0 and 3 come from
the regression set and the references.

### 3.4 Separate builder and judge; make gaming hard
- The critic gets the mp4, STORY.md, this standard and the motion pack. It never gets code, the builder's notes or
  snapshots the builder chose. It draws its own random spot frames.
- **No post-render repaint inside the hero mask** (A30: fix6 repainted pixels to pass a face check). Check: the final
  frame equals the raw render pass inside the mask (**T**).
- **The user owns the thresholds.** A guard refuses any commit that changes a threshold and the film together. A
  threshold change needs a FEEDBACK.md row with the user's yes.
- **Holdout checks** run only at the gate: A/B, the regression set and the M1 image cross-check. Builder briefs never
  name them. This is a process rule, not security, because an agent can read the whole repo.
- **Telemetry** comes from a harness that walks the scene graph, not from film code. The image checks M1 and M8 catch
  telemetry that disagrees with the pixels.

### 3.5 Sound pass
For every render with audio:
- ebur128 stats;
- a momentary-loudness plot;
- spectrograms of the mix and of the voice stem;
- the A4 sync table;
- the noise floor in pauses.

The critic reads the images and says "I cannot hear". A6 stays open until a person has listened.

### 3.6 User-note regression set
Every FEEDBACK.md row whose render still exists becomes a case: the render, the note, the expected verdict and the
criterion that should catch it. The available renders:
- `agency/workspace/looks/*.mp4`;
- `looks2/L1-L4`;
- `looks3` M3 fix2;
- part2_draft_v4 (2/10), p2_m1_m2 (6/10), p2_m2_v5, part1_base_v5;
- the fix5/fix6 frames (A29/A30).

**The whole judge** (checks, critic and A/B) runs on this set whenever a check or the critic prompt changes. It must
fail every rejected render and rank the accepted ones in the user's order. §0 shows today's measures can't. A judge that
passes a render the user rejected has no standing until it is fixed.

---

## 4. Build list, in priority order

One task each. **Proof:** the check fails a planted fault, passes a reference, and goes into `selftest.py`. For
instruments with no verdict, the proof is that every planted fault shows up in the output.

| # | Build | Proof |
|---|---|---|
| 1 | **Regression set**: `tools/autoreview/regression.json` + a runner printing hits and misses | Reports today's known misses: fix5 passing `straight_edge` (A29), fix6 passing the face check (A30), look C passing motion |
| 2 | **Motion pack** (§3.1) | A duplicated frame, a 3-frame snap and a 1-frame object planted in a reference clip all appear |
| 3 | **M1 image check**, flow acceleration per shot, cuts masked, warning at 1.0 | Pirate ref passes (0.60); the same clip "on twos" fails; a 3-frame position snap fails |
| 4 | **I1 tone range** per shot | Both refs pass; a ref with a contrast curve applied fails; p2_m2_v5 fails (2/249) |
| 5 | **Telemetry harness**: camera matrix, bone world positions, contact flags, visibility, hero ID mask and depth every Nth frame | An analytic sine-path ball is reproduced within 1e-3; a missing export fails the gate loudly |
| 6 | **M1/M2 joint jerk and ease** | Linear tween fails M2; stepped keys fail M1; a spline passes both |
| 7 | **M6 foot slide, M7 interpenetration** | A 2 cm/frame slide under a planted foot fails; the roof fall's leg through the parapet fails |
| 8 | **M8 pop detector v2** | A 1-frame appearance fails; the same object with a 6-frame scale-in passes |
| 9 | **Blind A/B harness**: control pairs, hidden key | With a random-answer stub the round is voided |
| 10 | **film-critic rubric rewrite** (§3.3, 3.4) | On the regression set, rejected renders grade F/Draft and 2/10 ranks below 6/10 |
| 11 | **Sound pass bundle** | Audio shifted 100 ms fails A4; −45 dBFS hiss in pauses fails A3 |
| 12 | **I2 key/fill, I3 contact** | Shadows off fails I3; an ambient-only rig fails I2 |
| 13 | **I4 depth, E1 hero/face size, face-crop sheet** | A flat backdrop fails I4; the camera pulled back 2x fails E1 |
| 14 | **No-repaint check** | fix6's repaint applied to a clean frame fails |
| 15 | **I6 lossless shimmer/aliasing/banding** | A gradient quantised to 32 levels fails; a 1x render with no AA fails |

Items 1-4 work on any mp4. Build them first: they show whether the judge can reproduce the user's verdicts at all.
Items 5-8 need the new 3D renderer, so telemetry export should be a requirement from that renderer's first day.

## 5. What can still go wrong
- **Thin calibration.** Two references with no characters, and eight of our renders. Every motion bar stays provisional
  until a character reference is ingested and the regression set agrees with it.
- **Gaming.** Every check becomes a target. The defences (an external A/B anchor, image cross-checks, user-owned
  thresholds, the regression set) reduce it; none is airtight.
- **Render time.** Telemetry, depth/ID passes and 2x frames add CPU passes. Run I6 and the depth checks on every 10th frame.
- **Same model family.** Control pairs measure the critic's bias; they don't remove it. The user stays the last gate,
  and skip rate stays the real score.
