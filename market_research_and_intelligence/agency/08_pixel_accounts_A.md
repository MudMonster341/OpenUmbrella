# 08 A — three pixel-science accounts, looked at frame by frame (2026-11-23)

**Why.** The user gave six reference Instagram accounts and asked us to look at the animations before we make more test looks. This file is
file A of the work: @8bitengineering, @8bit_sciences and @bitsciencelab. Everything is in our own words. No script, caption or
on-screen text is copied; where I mention what a title says I describe it. Media is in `research/reels/` (gitignored, never committed).
Downloading from Instagram is against its terms; the user chose that (ADR 0018).

**What I did.** 13 reels downloaded with `reelkit ingest` (none failed). For each: 1 fps frames for the whole reel, every frame of the
first 3 s, a 2 s stretch of motion, 1:1 native crops zoomed with nearest-neighbour, and a read of all of them by looking. Numbers are from
`tools/reelkit/style_measure.py` plus my own check of the grid on 5 regions of 3 frames per reel. Per-reel reads are in
`research/reels/<account>-<id>/REVIEW.md`; frames in `research/reels/_acc/<account>/<id>/`; contact sheet
`research/reels/_acc/A_sheet.png`.

**Labels.** *Proven* = their numbers or a measurement on their reels back it (still a sample of 13, views only, see "Limits").
*Speculation* = ours, to be tested on our own look.

## Reels read

| account | id | views | length / fps | art px (screen px per art pixel) | what it is |
|---|---|---|---|---|---|
| 8bitengineering | DfXWSw-B7du | 15.8M | 35.6 s / 30 | 4.0 | rotary engine |
| 8bitengineering | Df7WCLIhioY | 7.7M | 24.4 s / 30 | 4.0 | radial engine |
| 8bitengineering | DfhnKHjhhZQ | 4.4M | 33.6 s / 30 | 4.0 | V8 engine sound |
| 8bitengineering | Dfr5Q73BsNS | 2.7M | 35.7 s / 30 | 4.0 | two-stroke engine |
| 8bitengineering | DfXaWfLBk1b | 247K (low) | 38.0 s / 30 | 4.0 | supernova, **sponsored** (app ad) |
| 8bit_sciences | DgCNJfBSGwQ | 804K | 25.0 s / 30 | 4.0 | a cut healing |
| 8bit_sciences | Df9oIzJymvR | 471K | 35.0 s / 30 | 4.0 | skin renewal |
| 8bit_sciences | Df-yUfRSe6s | 186K | 30.0 s / 30 | 4.0 | bacteria on a dish |
| 8bit_sciences | DgAp_EMSMlZ | 31.2K (low) | 22.0 s / 30 | 4.0 | CRISPR gene editing |
| bitsciencelab | DgDnZx3Kxzv | 1M | 75.0 s / 60 | 4.0 | nuclear submarine |
| bitsciencelab | De9O6XbkdX6 | 294K | 75.0 s / 60 | 4.0 (medium) | Voyager 1 signal |
| bitsciencelab | Df-dzdoBpeW | 171K | 70.5 s / 60 | 4.0 | ship diesel engine |
| bitsciencelab | Dfu9g3LDtK5 | 7,606 (low) | 72.0 s / 60 | 4.0 | bone to fossil |

**The art pixel is 4 screen px (a 270x480 art grid) in all 13 reels.** Confirmed two ways: the Fourier grid detector gave 4.0 with high
confidence (medium on one), and 5-6x nearest-neighbour crops of letters, a propeller and cells show 4 px steps. Text, gauges and scenes sit
on the same 4 px grid. This is finer than the 6-9 px of the viral YouTube pixel verticals in doc 06, and coarser than our current 3 px.
Colour counts in the table of the reviews are 5-bit estimates and are upper bounds (video compression adds noise).

---

## 1. @8bitengineering

**Who.** 200K followers; bio "How the world works, in pixels". What the reels show: a handle watermark on every frame, a call-to-action card at
the end of three of the four top reels (soundtracks and mini-games, link in bio, a web address), and one reel that is a sponsored ad for a
learning app (it carries a sponsor label and a mascot). **It sells mini-games and music: the reels are the funnel for a product.** Not a "make
videos like me" offer.

**What its reels share (the four top ones).**
- One machine, cut open, filling about 85-90% of the frame width, on a dark background. A pixel-font question title in a framed box at the top,
  a one-line stat under it (RPM, bangs per second).
- A fixed device: a small 'real speed' tag, then a slow-motion counter (1/30 down to 1/2, an x2 badge each time it doubles), a tachometer
  bottom right, the handle bottom left, a pixel-font BANG on every firing. Three small numbered chapter badges in the later reels.
- The motion is smooth at the full 30 fps (0% held frames, every frame changes). This is not 2s/3s stepped animation.
- Light is **event light**: the combustion glow (white-yellow, soft bloom that ignores the pixel grid) and, in the V8, two coloured accent
  lights (cyan on one bank, pink-orange on the other) on a navy background. A dark hard-edged ellipse under the V8 as its ground shadow.
- Ordered dither (the regular dot pattern) on large flat areas, selective dark outlines, 4 px grid. Colour carries meaning (orange =
  burning, mint = fresh mix, lilac = exhaust).
- **No faces or eyes at all.** Machines only.
- Opens moving at frame 1 (never a still); the title lands within about 0.1-0.3 s; the stat line is typed in by about 1 s.
- Three of the four end on the same exterior or close-up as frame 1, so the reel loops.

**Top reels versus the weak one.** The 247K reel (supernova) is the only one of the five that is a sponsored ad. Compared with the top
reels it has: no 'real speed' tag, no tachometer-style readout, a diagram instead of a machine you can picture, smooth glow gradients that
ignore the 4 px grid (it looks less 'pixel'), many tiny labels, a lesson-progress bar and mascot, and an ad end card. **I cannot separate
the effect of the ad from the topic and from the craft; the contrast is one reel.**

**Sub-pixel detail of the mascot's eyes (the sponsor's, not theirs).** Two round eyes, a white ring around a dark pupil with a small notch
highlight, about 3-4 art pixels wide, the second eye a little higher than the first. It is a small face; at that size mirrored eyes are not
needed for it to read.

### What to take from it
1. **Draw at 4 px per art pixel (270x480 art grid) at 1080x1920 as a floor; keep text and gauges on the same grid.** Proven: 5/5 of its reels
   at 4.0, including 15.8M views. Our 3 px is finer than anything here.
2. **Put one subject at roughly 85-90% of the frame width.** Proven (4/4 top reels). For the pot: the pot and its steam fill the frame.
3. **Frame 1 is already moving; the title is in by 0.3 s; one number line by 1 s.** Proven (4/4 top reels do it; the low one has the title but
   not the number or the real-speed tag). Cheap to test on a mascot: "a title and a count, as the kettle starts to whistle".
4. **Use the light as the event.** The thing that happens (a flame, a spark, a bang) is the brightest, warmest area and gives a coloured glow
   onto its neighbours. Proven by observation on 4/4 top reels; not proven as the cause of views.
5. **One ground contact shadow: a hard-edged dark ellipse under the subject** (V8, 4.4M). Speculation for us as a general rule; it is one reel.
6. **Colour-code the matter** (hot = orange, cold = mint, waste = lilac) and keep a 4-5 colour legend per scene. Observed; speculation as a driver.
7. **Dither is allowed at 4 px**: a regular dot pattern on large flat areas was on the 15.8M reel. Contradicts the "no dither" finding from
   the YouTube sample in doc 06; both can be true (their grids are 6-9 px). Speculation: test dither vs flat on our pot.
8. **Smooth 30 fps beats stepped animation here.** The pixel look comes from the grid, not from dropping frames. Proven by cadence
   measurement (0% held frames on 4/4). Our hop on 2s/3s still "looks alive" to the user; this says it is not required.
9. **Slow-motion and 'real speed' tags as a device**: slow down to explain, return to full speed to land the punch. Observed 4/4 top; for a
   mascot, "normal speed / slow" tags work only if a real-speed action exists.
10. **Loop the ending into frame 1** (3 of 4). Observed; speculation as to why.

---

## 2. @8bit_sciences

**Who.** 87.8K followers; bio "animation about how it works", a ko-fi link (a tip jar, a product link of a mild kind). No "make videos like
me" offer seen in the reels. No watermark on the frames I read other than small labels.

**What its reels share.**
- Hand-pixelled 2D (not 3D) cross-sections and macro scenes with a camera that dives through layers (hand to skin to cells; the dish zooms to
  a macro). Large rounded cells with thin dark selective outlines, peach and pink with 3-4 shade steps; **hue shifts to red in the shade**
  of the hand (4 steps: base, highlight, shade, deep shade), light from the upper left.
- Floating labels with thin leader lines, white pixel text with a black edge, small.
- Mostly smooth motion; 0-11% held frames. Three of four loop back to the opening scene.
- No spoken words (whisper found none). No faces; subjects are a hand, cells, a dish, a DNA strand.
- A soft darker-teal shadow beside the fingers: shadow colour is a **darker version of the background hue**, not grey or black.

**Top versus weak.** The two biggest (804K, 471K) are colourful, light-filled and have a readable event in the first second (a blade
touches the skin and a cut appears; dead cells flake off a bright sky). The weakest (31.2K, CRISPR) is a thin DNA strand and grey
dithered protein blobs on a near-black navy field: about half the frame is the two darkest colours, the key detail is 1-2 art pixels wide,
nothing moves for the first second, there is no title and the labels are tiny. The petri dish reel (186K) is also near-black but has one
strong, centred, bright subject. **Strongest read: on a phone, a tiny, thin, low-contrast subject on a dark field loses; a large, bright,
centred object wins.** One reel per case; not isolated from topic.

### What to take from it
1. **Subject big, bright and centred on a dark ground, not thin and dim.** Proven-ish: 804K/471K versus 31.2K, same account, same grid; topic
   not controlled. Rule: the subject's brightest colour must be at least 60% as light as a white; no key shape thinner than 3 art pixels.
2. **A visible event within 1 s** (a hand and a blade; a first mark appears). Observed in the top reel; absent from the weak one.
3. **Skin or any warm organic material: 4 shade steps with the shade hue pushed toward red**, light from the upper left. Observed;
   speculation for our mascot's body.
4. **Cast shadows as a darker same-hue patch beside the object, never grey or black.** Observed (the teal backdrop). Speculation as a rule.
5. **Coloured or no outline on organic things; dark selective outline on hard things** (cells have thin dark red outlines, the hand has none).
   Observed; speculation.
6. **The camera dives through a layer cake**: layers stacked vertically, near layers larger and lighter, one smooth continuous move. Proven as a
   device on the 804K and 471K reels (one detector shot each).
7. **Labels: keep to one short word per object, 2 lines max, with a thin leader.** Observed; keep text on the grid.
8. **Close the loop on the opening image** (3 of 4). Observed.

---

## 3. @bitsciencelab

**Who.** 13K followers; bio "Science in pixel art, one minute at a time" and "every fact sourced"; also on YouTube. No product link seen in
the reels; a handle watermark is drawn into the scene as a prop (a label on a tank or a crate) rather than on top. The 1M reel (nuclear
submarine) is from an account with 13K followers.

**What its reels share.**
- **Long: 70-75 s at 60 fps** (the others are 22-38 s at 30 fps). The 75 s reel is the 1M one; the 72 s reel is the weakest.
- Low-poly 3D, quantised to flat colour planes with a few hand-pixelled overlays; **no dither on the 3D scenes, posterised bands instead**.
  Three value steps per plane; a selective dark outline on machinery; no outline on water or sky.
- **Real depth.** A perspective camera (three-quarter, top-down or isometric), dark foreground framing (ribs, rails, gantry), colour and
  value that change with distance. The sub dive darkens from bright teal at 0 m to near-black at about 240 m, **with a depth counter that
  ticks down the left side**, so depth is both a picture and a number.
- Hard-edged soft-dark **floor shadows in a darker version of the same hue**; warm yellow rim and cool grey fill on the machines; orange
  glow from the reactor.
- Typed text at the top of the frame, thin small white pixel font with one orange or cyan highlighted keyword. All the "voice" is the text.
- No faces, no people. Three of four reels end on the first scene (a loop); the Voyager reel's last second I could not read clearly.
- The Voyager reel is 36.8% held frames and mostly dark: the palette is the smallest of the set (93 colours for 90% of pixels).

**Top versus weak.** The weak reel (fossil, 7,606) is **the most beautiful by craft**: layered cliff, dusk sky, river, an isometric block,
a macro of crystals. It is also the slowest to start: a brush sweeps and little else changes in the first 3 s, and the longest scene (about
10 s of bone pores) has almost no change. The top reel opens with a visible object event (the hull slices open at about 3 s) and keeps a
counter running. **So art quality does not explain the gap in this account: pacing, the first seconds and the topic are the suspects.**
Topic (a nuclear sub vs a fossil) is not controlled.

### What to take from it
1. **A visible number that changes (depth, turns, distance) gives a 75 s reel a spine.** Observed on the 1M reel; the other long reels have a
   turn counter. Speculation as a cause of retention.
2. **Depth by darkness: far or deep = darker, less saturated, bluer; near = lighter and warmer.** Observed on the sub; consistent with the
   depth-by-palette advice in doc 06. Rule for our scenes: each plane back drops value by one step and shifts hue toward the sky colour.
3. **Frame the subject with dark foreground shapes at the edges** (hull ribs, rails). Observed on the 1M and 171K reels. Speculation as a driver.
4. **Posterised flat planes (3 values) instead of dither for 3D-ish scenes**; reserve dither for flat areas on 2D. Observed.
5. **Floor shadows: a hard-edged darker version of the floor colour**, not black. Observed.
6. **Rim light plus fill: warm yellow from one side, cool grey from the other**, orange glow from the thing that works. Observed.
7. **Something must change in the first 3 s other than a tool moving.** The weakest reel had a brush only. Proven-ish (one contrast).
8. **Do not hold a near-static macro for 10 s.** Observed in the weak reel; speculation as the cause.
9. **A long reel is allowed**: 75 s got 1M with no voice. But the account has 13K followers, so the algorithm was clearly not limited
   by length. Proven for this one case, not as a rule.
10. **Text is the voice**: typed on, one highlighted keyword, short lines. Observed; no speech in any of the four.

---

## Cross-account summary

- **All 13 reels sit on a 4 px art pixel (270x480 art grid).** None is as fine as our 3 px, none as chunky as the 6-9 px YouTube verticals. 4 px
  is *proven fine* for 15.8M views.
- **None of the 13 has a character face except one sponsor mascot.** The top reels avoid the eye problem completely by making the
  subject a machine, a cell or a place. If our pixel_mascot keeps a face, these reels show no way to do it; the mascot's 3-4 px eyes
  from the one example are not mirrored exactly and still read.
- **Light, shadow and depth are real in the top ones, and carried by one or two moves each**: a light that is also the event, a
  same-hue dark shadow, a darkening with distance, dark framing at the edges, a value-stepped material. They are lit cutaways of machines,
  not sprites in a room.
- **Smooth motion at the source frame rate** (0% held frames on the 3D reels) rather than 2s/3s stepping.
- **Hook: frame 1 is already doing something, a title lands in 0.1-0.3 s, a stat in about 1 s** (8bitengineering). 8bit_sciences and bitsciencelab
  rely on a visible event instead of a title. Roughly 9 of 13 reels end on their opening frame.
- **Three different business models**: a product funnel (mini-games, music), a tip-jar link, and a YouTube channel. None sells "make videos
  like me".
- **Everything is silent in speech**: 0 words in all 13 (whisper ran fine). Text carries the explanation. I cannot hear the music or effects.

## Limits and problems I found (flagged, not buried)

- **Sample bias.** 4-5 reels per account, views only; no retention, shares, saves or posting dates; the "low" reels are one per account and
  differ in topic, length and (for one) sponsorship. Every top-versus-low claim above is one contrast, not a measured effect.
- **They render in 3D and pixelate; we have 2D sprites.** The top reels are mostly 3D-rendered or hand-pixelled backgrounds with a moving
  camera, which is a different pipeline from our sprite hop. Not all of this transfers; light, shadow, depth and grid size do.
- **Pixel size is a Fourier estimate** checked by eye on crops; text overlays also sit on the grid. Palette colour counts are upper bounds.
- **`tools/reelkit/style_measure.py` crashes on any reel folder name without a digit** (its sort key does `re.findall(r"\d+")[-1]`); I could not
  run it on `bitsciencelab-*` with `--glob` and used its functions directly. The tool also reports shots/cuts wrongly on camera dives and
  flashes (78 and 309 "cuts" that are not edits). Not fixed in the tool; ROADMAP tech-debt entry needed.
- **My own ingest loop went wrong once**: a shell `while read` loop let the downloader eat its own input, so four reels were saved under
  half-cut account names and four were not downloaded. I renamed the folders and re-ran the four missing ones one at a time. All 13 are
  now in `research/reels/<account>-<id>/`. No file was corrupted.
- **Shared scratchpad collision**: a helper file `grid.py` in the shared scratchpad existed before I wrote it and I overwrote it (another
  agent's file, likely); my work copy is `gridA.py`.
- **I cannot listen**, so nothing is said about music, sound effects or the voice (there is none).
