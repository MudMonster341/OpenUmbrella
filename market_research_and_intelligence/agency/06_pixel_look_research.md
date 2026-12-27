# 06 — Chunkier pixels, a 3D feel, better sound: research (2026-11-23)

**Why this exists.** The user watched the `pixel_mascot` v2 test reels (kettle, octopus):
- "the animations are way better, but ... still not really the best";
- "it's pixel but too fine, so I don't get the pixel vibe";
- they want "a 2d pixel object but it has a sort of 3d feel, so the camera angle etc is there";
- the sound effects "need a lotttttttt of improvement";
- the sand, shells and grass "seemed good but a lot more improvement can be done".

Four Haiku `market-researcher` runs answered this (sources in each section). **Most sources are blogs, forums or
search snippets; nothing here is spot-checked yet.** A separate measured survey of other creators' reels is in
`research/reels/_pixelsurvey/SURVEY.md` (gitignored), summarised at the end when done.

## 1. Pixel size

- Our grid, 360x640 at 3x, is the *finest* of the common bases (640x360 landscape). The chunkier common base is
  320x180, which scales 6x to 1080p (Lindgren/bugnet blog; Screwloose guide).
- Integer grids for 1080x1920 (arithmetic, not sourced): 270x480 (4x), 216x384 (5x), 180x320 (6x), 135x240 (8x).
- Hero sprite sizes: 16 px icons, 32 px "balanced", 64 px "detailed portraits"; animation cost roughly
  quadruples each time the size doubles (Divoom, Pixelparmesan, Lindgren). "If in doubt, go smaller."
- **No source tests vertical or phone viewing.** The web search could not verify a list of top pixel-animation
  creators (only Sleepy Ghost, ~250k Instagram followers, Cartoon Brew 2026-02). Hence the measured survey.

## 2. A 3D feel from 2D pixels (ranked for us)

1. **Low-res 3D rendered as pixel art.** Real geometry, a real camera orbit, rendered small and scaled up with
   nearest-neighbour, palette-quantised, outlined, no anti-aliasing (Dead Cells rendered 3D models to sprites,
   80.lv interview). three.js (MIT) already runs in our headless Chrome; `RenderPixelatedPass` exists, with a
   reported render-order bug. **Our rejected candidate A (2026-11-22) used this pass**, but with a human figure,
   an empty set and a drifting camera; the failure was the subject and direction, not proven to be the technique.
2. **Normal-mapped sprites with moving light.** Cheap volume on the 2D sprites we already draw (a Lambert pass in
   numpy). Laigter (GPL-3.0) makes normal maps as a desktop app. It adds light, not a camera.
3. **Sprite stacking.** Horizontal slices stacked to fake a solid object that can turn. The strongest "solid object
   turning" look, but the open-source tools found have no licence, so we would write our own.
- HD-2D (pixel sprites in a lit 3D world with depth of field and bloom): no open toolkit found; high effort.
- Voxels: MagicaVoxel is freeware but proprietary; Goxel is GPL-3.0.
- **Camera rule:** snap the final draw position to the art grid, keep the camera sub-pixel in logic, and only
  scale by integers, or the picture shimmers when the camera moves (forum sources).

## 3. Animation and setting craft

- **Colour-shift (sub-pixel) motion:** move slow organic things by changing pixel colours, not by moving whole
  pixels (breathing, swaying). Whole-pixel steps stutter at low res, so this matters more as pixels get chunkier.
- **Smear frame:** one distorted frame on a fast move; overused it looks silly.
- **Anticipation** short but readable; **squash/stretch** keeps volume; **follow-through:** parts lag at
  different rates (tentacles, steam).
- **Timing:** game cycles are 4-8 poses at 80-160 ms each; holds and stepped poses read as "pixel" better than
  smooth 60 fps tweening (our inference: animate poses on 2s/3s even when the video is 60 fps).
- **Depth by palette:** each plane further back loses saturation, gains lightness and shifts hue toward the sky
  (Slynyrd). Warm foreground, blue distance.
- **Grass:** thick blades near, 1-2 px clusters far, then stop drawing blades. **Sand:** irregular wispy s/c
  shapes, not too many ("noodles"). **Water:** single-pixel linked blobs, two alternating frames.
- **Dither** is one tool among many: random dither for sand and stone, checkerboard for retro gradients; do not
  overuse. **Rim light:** a pre-baked edge map per sprite so light only hits the edges facing it (Nectarmancer).
- **Camera:** shake from a decaying "trauma" value (Eiserloh, GDC 2016, not checked against the talk).
- Unsourced ideas, ours to test: a signature transition, readouts drawn into the world (diegetic), captions the
  hero touches, frame-exact sound hits, a recurring motif. Each needs a check before we call it working.
- To study: Saint11 (Pedro Medeiros), Slynyrd (Raymond Schlitter), Kyle Bunk (GDC 2018), Ansimuz, the
  Nectarmancer lighting write-up.

## 4. Sound

- **Commercial-safe stock:** Kenney audio packs (CC0, per a search snippet; primary page not read), Sonniss GDC
  bundles (royalty-free, commercial, no attribution, AI training banned; 23-48 GB), Pixabay (own licence, no
  attribution, no scraping). All are manual downloads. **Each needs the user's approval before download (rule 1).**
- **Do not use:** BBC Sound Effects (personal/research only); MusicGen weights (CC BY-NC 4.0).
- **Conditional:** Stable Audio Open (gated Hugging Face account, community licence reportedly capped at $1M
  revenue; not tested on this machine).
- **Make our own:** Furnace, LMMS, Surge XT (GPL tools), FluidR3 soundfont (MIT); sfxr-family licences unconfirmed.
- **Craft:** layer each hero sound from several sources (each in its own frequency band), put the whoosh just
  before the impact, a short gap before a hit sharpens it, duck music under key effects.

## 5. Measured: other creators' pixel reels (2026-11-23)

A Sonnet agent listed YouTube's pixel-animation Shorts hashtag with yt-dlp, downloaded 17 videos (gitignored,
`research/reels/px-1..17/`) and measured the art pixel size (FFT grid detector, hand-checked on 1:1 crops where it
picked a harmonic, about +-1 px). Table in `research/reels/_pixelsurvey/SURVEY.md`.

- **The vertical hits with tens of millions of views use 6-9 screen px per art pixel at 1080x1920 (an art grid
  120-180 wide)**, flat shading, limited palettes and **no dithering**. Five such videos: ~6 px (28.8M views),
  ~8 (25.1M), 6 (24.2M), ~8 (6.9M), 9 (1.5M).
- Ours was 3 px with dither: the finest end of the whole set, matching the user's "too fine".
- None of the viral verticals renders 3D. Their depth comes from staging: layered props, camera pushes, light.
  The true 3D-pixelated videos are small horizontal game demos; those at 3-6.6 px read as soft, less "pixel".
- **Recommendation from the measurements:** 180x320 (6x) first; 135x240 (8x) for the strongest pixel feel
  (bold shapes, little text); 216x384 (5x) as the safe step. Not 270x480.
- **Limits:** only 5 verticals from 4 channels; views follow story topics, not pixel size; the three biggest
  are story shorts that look AI-assisted. No isometric or sprite-stacking reel with real views was found.
