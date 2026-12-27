# pixel_mascot

**id:** `pixel_mascot` · **register:** flat 2D pixel art · **status:** draft, v2 rendered (kettle, octopus) after the film-critic FAILED v1 on 2026-11-23; **not judged by a person yet**
**fps:** 30 — the reference reels are 30 fps (Instagram copies) or 60 fps (YouTube copies, we compare at 30) · **frame:** 1080×1920 from a **360×640 art grid, ×3 nearest-neighbour** · **render cost:** about 1.4 s of wall time per second of film (kettle 48 s, octopus 43 s for 33 s, measured 2026-11-23), plus about 5 s for sound
**Code:** `agency/pixel/` (`pixel_engine.py` drawing and font, `pixel_common.py` motion rules, face, caption, `reel_<name>.py` scenes, `synth_pixel.py` sound, `render.py`)

## 1. Essence
A one-off science reel: one animal or object with a tiny face, in the middle of a detailed pixel world, with a caption on top and one number or lamp row below that changes every beat.

## 2. Use it for / do not use it for
- **For:** a single 30-34 s fact reel with a counting or escalating idea (a number that moves, lamps that switch). Hero is **an animal or an object**. Both test reels fit: altitude against boiling point; three hearts and one that stops.
- **Not for:** stories with people, dialogue, anything that needs a human body or a voice. The story-reel engine (ADR 0013) keeps that job. Not for long reels: the one-readout grammar runs out of steps after about 4 escalations.

## 3. Palette
Our own, in ramps of five (dark to light) so one hero can be shaded with a rim light on the top-left and a shadow on the bottom-right. Defined in code as `PAL_HEX` in `pixel_engine.py`; these are the same values.

| Ramp | Colours (dark → light) |
|---|---|
| ink (outline) | `#0b0a1a` |
| night | `#14122e` `#1f1b45` `#2d2760` `#4a3a7a` `#7a5a9a` |
| earth | `#2a1c1a` `#46302a` `#6a4a38` `#8c6a50` `#b08a68` |
| rock | `#2a2438` `#4b4463` `#6d6590` `#9a92b8` `#c4bedc` |
| snow / ice | `#eef4ff` `#9fd0f0` `#5fa0d8` |
| copper (kettle) | `#5a2a1c` `#8a4226` `#b8602e` `#e89a52` `#ffd29a` |
| sea | `#06203a` `#0f3b5f` `#1b6f9a` `#3fb0d0` `#9fe6e0` |
| octopus | `#5e1f45` `#8a2f58` `#c8527a` `#ee86a8` `#ffc4d4` |
| sand | `#5a4238` `#8c6a58` `#c49a74` `#e8c796` (+ cream `#f4e8c8`) |
| green | `#1f4a3a` `#3f8f4a` `#8acb5a` |
| signals | yellow `#ffd23f` (the highlight word and nothing else in text), orange `#ff8a3d`, red `#e5484d`, pink `#ff9ab8`, blood blue `#2f6bff` `#7fb0ff`, coral `#a03a5a` `#e8607a`, teal `#2ec4b6`, white `#fdf8ec` |

**Rules.** At most about 22 colours on any one frame, plus the signals. A scene takes **one** hero ramp, **one** world ramp and **one** accent. Yellow is for the highlight word and the readout frame; it never colours scenery. Gradients are **ordered-dither (Bayer 4×4) between ramp steps**, never a smooth blend, so no colour outside the palette appears (the video encoder adds a little noise; the art does not).
⚠ The reference reels measure about 500-1800 colours per frame after compression and have no fixed palette; ours is smaller on purpose.

## 4. Type
- **Our own 5×7 bitmap font**, glyphs defined in `pixel_engine.py` (`_g(...)` table): A-Z, 0-9, `. , ? ! ' - : % ° / + ~ =`. **No font file, no licence.** Upper case only.
- Caption: scale 2 (10×14 art px a glyph, 12 px advance), white, **1 px ink outline plus 1 px ink drop-shadow**, highlight word in yellow. At most 2 lines, 24 characters a line (288 px of the 360 px width), at most 8 words.
- Readout number: scale 2 in the panel (scale 3 for a short value), with ink outline. Labels: scale 1 in ice or pink.
- A caption is swapped whole. No typewriter, no word-by-word reveal.

## 5. Layout (360×640 art px, IG covers the top ~12 % and bottom ~20 %)
| Zone | y (art px) | Content |
|---|---|---|
| top shade | 0-135 | dithered ink band so white text reads on any background |
| caption | 84-119 | two lines, centred, y = 84 and 105 |
| hero | about 150-410 | one hero, centred on x = 180, **on screen from frame 1** |
| readout panel | 446-508 | one slot, x 30-290 (keeps clear of the right-hand buttons), changes in place |
| bottom | 508-640 | scenery only. Nothing that must be read |

The readout panel is a dark box with a 1 px coloured frame. Two reels, two different readout *types*: a number pair with a bar (kettle) and a lamp row of hearts with a count (octopus). A new reel picks a type and keeps it for the whole reel.

## 6. Scene vocabulary
The planner may only ask for these.

| Scene | Shows | Parameters |
|---|---|---|
| `ledge_climb` | hero on a ledge; the mountain staircase scrolls one step per beat; sky darkens, stars, moon, frost on the hero grows with height | levels, altitude and temperature per beat |
| `reef_seabed` | hero on sand; light rays, kelp, coral, rock arches, fish, bubbles | mode `calm` / `swim` / `crawl`, focus lamp |
| hero states | `happy determined curious worried shocked sad hopeful calm proud tired` (face), pose changes per beat | expression per beat |
| prop pop | a thought bubble or an object that pops in on the payoff beat | what it shows |
| readout | number pair + bar, or lamp row + count | values per beat |
| payoff cut | hard cut, white flash, 3-frame jolt, big hit | once, at 22-25 s |

## 7. Motion (**measured on four reference reels, 2026-11-23**)
**What was measured.** Reels s8bit-1 and s8bit-2 (Instagram copies, 30 fps, the two high performers), s8bit-7 (sloth) and s8bit-10 (woodpecker) (YouTube copies, 60 fps). For each, one frame per second for the whole reel, and every frame of two-second windows: a quiet hold, a beat change, and (s8bit-1) the payoff cut. Downscaled to the 360×640 art grid with nearest-neighbour, so one art pixel is one pixel. Strips and per-frame counts are under `research/reels/_motion/` (third-party, gitignored). "Changed px" below is the count of pixels whose colour moved by more than 24 levels between two consecutive frames, out of 230,400. Frame counts are at 30 fps (60 fps counts halved). Observations come from looking at the strips and the counts; **no audio and no sub-pixel motion were measured**.

| Element | What the reference does (measured or seen) | What our renderer does |
|---|---|---|
| Quiet hold | 30-100 changed px a frame (0.02 % of the picture) in s8bit-2, made of 10-15 tiny sparkles (3-5 px each) turning on and off, plus the blink. The hero does **not** bob. s8bit-10 settles to 100-700 px at 60 fps. Camera shift 0 | 12 sparkles a frame (plus-shaped, 2-5 frames long) + steam or bubbles; **no hero bob** |
| Blink | 2 frames closed, drawn as a 1 px line, no in-betweens; pupils also step 1-2 px every 3-5 frames | 2 frames, gaze steps 1 px every 3-6 frames (×2-5 hold). Interval 2-3.7 s ⚠ (not measured long enough) |
| Expression change | on the beat frame, instantly: eyes and mouth swap in one frame, no in-between | instant swap on the beat frame |
| Caption swap | hard cut on the beat frame; no slide, no typewriter | hard cut on the beat frame; highlight word flickers white on its first 4 frames |
| Flash | a white wash over the top two thirds on the beat frame, mean brightness +9 levels, back to normal in 4-5 frames | white dither wash, alpha 0.55 → 0.08 over 5 frames. Not on frame 0 |
| Readout | new value shows on the beat frame at about 1.6× for 2 frames, about 1.2× for 1 frame, then 1×; no count-up roll | pop 1.6, 1.6, 1.25 then 1.0; no roll. Not on frame 0 |
| Beat change, small | s8bit-2: 46k changed px on the beat frame, then 20k, 22k, 11k, 6k, 1.6k, ≤ 400 from frame +6 | flash plus pop plus face swap gives 130-190k px for about 5 frames (more than the reference: our flash covers more) |
| Beat change, big | s8bit-1: a 0.8 s smooth zoom-out (about 24 frames, up to 160k px a frame); s8bit-7: about 1 s eased parallax scroll (near layers faster), **old caption removed at the start and the new one appears at the end** (about 0.4-0.5 s with no caption, the small header stays), the hero's pose swaps during the move with no tween | a 0.8 s eased scroll (`move_frames` 24 + 6) with three hops, and the new caption appears 0.6 s after the beat (`cap_delay`) |
| Hard cuts | s8bit-1 cuts three times 0.5 s apart; each cut frame changes about 170-200k px and decays in about 12 frames; **a 2-3 frame jolt of about 8-10 px** at the cut | one jolt only, at the payoff: 3 frames, (4,-3) (-3,3) (2,-1) px |
| Payoff | s8bit-1: 225k px for 2 frames, under 5k within 6 frames; there is also a 43k px pulse every 15 frames (0.5 s) whose cause was **not identified** ⚠ | hard cut + flash + 3-frame jolt + sound hit; no recurring pulse |
| Easing | only the world moves ease (about 0.8-1 s). Everything else is stepped | the scroll uses a smoothstep blend; everything else is stepped. Slow ambient things (tentacles, kelp) move in 4-frame steps, light rays in 8-frame steps |
| Particles | smoke puffs drift about 1 px a frame; sparkles live 2-5 frames. Speeds not measured further ⚠ | steam 1.7 px a frame rising, 40 frame life, bubbles 0.5-1.2 px a frame |

**Rules that follow (the renderer enforces them):**
1. Between beats the camera is still and only small things move.
2. A beat change is: caption swapped whole on one frame, readout pops, face swaps, flash. All on the same frame.
3. A *big* beat may add one eased world move of 0.6-0.8 s. The caption stays off during it and returns at its end.
4. One hard cut with a jolt and a big sound hit at about 22-25 s (the payoff). Nothing else jolts.
5. The first frame is clean: no flash, no pop, caption and readout already in place.

## 8. Captions
Phrase plus **one** highlighted word, swapped whole per beat, top of the frame (y 84), white with ink outline and a drop shadow. The highlight is the number or the key noun. The hook caption must make sense with the sound off. Question last: the final caption asks the viewer something.

## 9. People and places
**People: none.** No human body or face, ever (FEEDBACK 2026-11-14, 11-16, 11-22: agent-drawn people failed). The hero is one animal or one object with a face: dot eyes (white with a dark pupil and a glint), two brows, a mouth, optional blush and a sweat drop. Ten expressions at most. Places: one rich, textured setting with depth by overlap (a foreground rock over the hero's feet) and 2-3 parallax layers; no empty backgrounds.

## 10. Sound
Procedural only (`synth_pixel.py`, numpy): a chiptune loop (square lead, triangle bass, noise hats, kick and snare from the third step), **no narrator**. Cues from the beat sheet: a two-note blip on every caption swap, a tick on every readout change, a whoosh and three landing taps on every climb, a low hit plus crash at the payoff (with a two-note sad slide for the kettle), a rising three-note question motif on the ending. Octopus: heartbeats keyed to the same pulse times the picture uses; the body-heart thump is absent while that heart is stopped. Target **-14 LUFS integrated**, true peak at or under -1.5 dBFS, measured with ffmpeg `loudnorm` and `ebur128`. Music dips for 0.1 s before the payoff hit.

## 11. Never
- A human, a human hand or a human face.
- A part badge, a title card, a logo, a watermark, a channel handle.
- Text or readout in the bottom 20 % or within 40 px of the right edge.
- A caption sliding, typing or fading. A readout counting up with a roll.
- A smooth colour gradient or alpha blend in the art (use dither).
- An idle hero bob in quiet holds, a camera drift between beats, constant big motion.
- A flash or a pop on frame 0.
- An empty background; a flat colour fill larger than 10 % of the frame.
- Copying a reference's art, text, layout or topic. We took only the grammar.
- A fact on the reel that is not in the sources comment of its beat sheet.

## 12. Self-check
1. Frame 0 alone: can you tell what it is about with the sound off? Is the number or lamp row on it?
2. One still per beat: no floating parts, no text under the IG zones, caption readable on the background, highlight word is the right word.
3. Motion strip (`research/reels`-style, from our mp4): caption swap in one frame, readout pop 3 frames, blink 2 frames, nothing else big in a hold.
4. Changed-px count in a hold is within the same order as the reference (hundreds, not tens of thousands).
5. The payoff has a hard cut, a flash, a jolt and a sound hit at 22-25 s.
6. Loudness is -14 LUFS ±1, true peak at or under -1.5 dBFS.
7. Then a person looks. A passing check is not a good film.

## 13. Sample script
Two test reels. The beat sheets (time, caption with the highlight in `*`, readout, expression, sound cue, source) are the JSON files the renderer reads:
- `agency/pixel/beats/kettle.json`: boiling point against altitude, 7 beats, 33 s, payoff at 23 s.
- `agency/pixel/beats/octopus.json`: three hearts, one that stops while it swims, 7 beats, 33 s, payoff at 23 s.

Hook of each: *WATER BOILS AT 100°C. RIGHT?* with `0 M / 100°C` already in the panel; *AN OCTOPUS HAS 3 HEARTS* with three beating lamps already in the panel.

## 14. Provenance
Written 2026-11-23 from (a) the grammar read off 15 reference reels (`agency/05_reference_account.md`) and (b) a frame-level motion study of four of them. **Structure only: none of their art, text, layouts, topics or prompts is copied.** The palette, font, hero designs and sound are ours, written in code. The reference account sells a paid product; we treat it as a reference for craft level, not as a source of assets. Licence: ours, no restriction. The facts on the two test reels are sourced in the `sources` field of each beat sheet.

**Changes:** 2026-11-23 first version, with the Motion table measured the same day. Idle bob removed after measuring that the reference hero is still in quiet holds.

## 15. v2 rules (added 2026-11-23 after the film-critic FAILED both v1 reels)
The critic's verdict: layout and quiet holds were right, there was no direction. v2 rules, all enforced in `agency/pixel/` (`common2.py`, `kettle2.py`, `octopus2.py`):
1. **The hero performs the action with its own body**: anticipation (a crouch or an inflate), an arc, squash on landing, tilt; the camera follows on a spring and the world stays put. A hero that stands still while the world scrolls is a sticker.
2. **At least 3 compositions per reel, and the payoff is a hard cut to a new one that shows the idea in the picture** (kettle: a close-up with a cup of weak tea and a cut-open boiled egg; octopus: a cutaway where the viewer sees the body heart stop).
3. **Flash**: only on bigger beats, soft (full-frame dither, no hard edge, radial falloff), +10 to +15 brightness levels (measured +12 on the kettle summit, +11.5 on the octopus payoff). Small beats swap caption, face and readout only. The reference measures about +9.
4. **Readout moves to the end**: it ticks on every beat, shows a travelling glint or a scrolling trace between beats, and counts back during a descent. No static stretch longer than about 3 s (measured longest run under 200 changed px: 0.25 s on the kettle).
5. **60 fps for anything shown to the user** (GOAL X1); all timings are in seconds (a 2-frame blink at 30 fps is 4 frames at 60).
6. **At most 7 words on screen including the readout** (GOAL T1): captions of 4-6 words; readout words become icons (mountain, thermometer, hearts) and units attached to the number (`8.8KM`, `70°C`, `2/3`). No commas inside numbers.
7. **Caption on a clean dark band** (dithered ink, fading at both ends), two lines 26 px apart.
8. **Yellow only on one highlight word, and it is the news** (the new number), not the setup.
9. **The bottom third carries hand-placed detail** (props, boulders with form, plants, tools, shells), not one noise texture.
10. **Facts**: a caption must not claim more than its source (the kettle reel no longer says boiling is not hot: 70 C still scalds; it says boiling is not always 100 C).
11. Background creatures are drawn behind the hero, never across its face.
