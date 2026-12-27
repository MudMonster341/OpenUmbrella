# 12. Two 3D reference reels, read at 30 fps (2026-12-27)

**Why:** the user (2026-12-27): "we will be doing it the 3d manner itself", "learn animation from here, we need a specific
style that works for our setup, it should look good and production grade". Two Instagram reels the user sent, ingested
with reelkit into `research/reels/ref3d-DhbFapateJF/` (rally) and `ref3d-DhOL7zZJbC-/` (pirate cove), gitignored. Every
frame was extracted at 30 fps (1467 and 1758 frames, `f30/`) and tiled into one-second strips (`strips/`, 30 frames each).
Four Sonnet analysts read every strip (two per reel, halves); the pirate analysts also ran optical flow. Their full
reports are `ANALYSIS_30fps_A.md` / `_B.md` in each reel folder. The main session looked at both overview sheets.
Third-party work: we learn the structure; nothing is copied into the repo.

## What the two reels are

Both are three.js scenes written in code by an AI, then improved one named graphics technique at a time; the reel
films the improvements. The rally (1080x1920, 60 fps, 48.9 s, one continuous chase shot, -14.1 LUFS) switches twelve
techniques on while the car drives. The pirate cove (30 fps, 58.6 s, 24 shots, narrated, -14.2 LUFS) gives fifteen
agents one technique each and shows a before/after per technique on a new close camera. Both are -14 LUFS with LRA 2.1:
a flat wall of sound, like the story reels measured in November.

## What makes them read as "production grade" (measured and ranked by the analysts)

1. **Real light first.** A directional sun/key with cast shadows and a warm/cool split (warm key, blue shadows) was the
   largest jump in both reels; the sky/atmosphere change (sunset, haze) was the single biggest change in each.
2. **Micro-variation instead of flat fills:** rust, wear, per-tile colour spread, moss patches, ruts with lit lips.
   Noise-driven, never a uniform colour.
3. **Geometry that changes silhouette**, not only texture: real conifers instead of cones, lumpy displaced rock instead
   of facets, feathery alpha-masked fronds instead of paddles, a billowed sail.
4. **Grounding:** contact shadow/AO under objects, self-shadow in crevices.
5. **Emissive light as the event:** lit windows with bloom, glowing water, headlight glow; at night the warm lights
   against cool water carry the image.
6. **Atmospheric depth:** haze that cools and lightens with distance.
7. **One grade across every shot:** teal/orange or violet/navy/orange; both sides of a before/after keep the same hue
   family, so it reads as an upgrade, not a restyle.
8. **Camera that never stops and never jitters:** the rally is one eased chase shot whose lag catches the car in ~0.5 s;
   the pirate shots are slow push-ins (x1.06-1.24) with a sideways drift, so parallax keeps proving the world is 3D.
9. **Legible editing at phone size:** a close camera per detail; a 12-frame before, a one-frame toggle, a 55-frame
   title (pirate); captions arriving ~0.5 s before the change they name (rally); one-word narration captions at ~75%
   height, titles at ~12-15%.
10. Motion blur on the near ground only, with the hero and the text kept sharp.

## What still looks amateur in them (our bar must be higher than theirs)

- **The animation is weak.** The rally car is rigid: no body roll or suspension. The pirate cove's only organic motion is
  one palm sway; no waves, sail flutter or birds. Camera drifts are constant-speed, a turntable rather than an operator;
  only the last shot eases.
- Defects the analysts caught: cheap sphere "snow" before particles are on, scan-line streaks and smears in the
  reflection, trees popping in at the horizon, blown-out lamps and roof flare, jagged rim artefacts on rocks, repeated
  house tiles, a static sky, a smeared mirror.
- So these are **look** references, not animation references. Character animation (arcs, weight, anticipation,
  follow-through, faces) has to come from animation principles and from our own past notes, not from these reels.

## The style this points to for our setup (proposal)

Our setup: three.js written by agents, rendered offline frame by frame in headless Chrome with no GPU. Offline rendering
changes the cost picture in research 11: effects that are "too slow" for a game (soft shadows with many samples, AO,
bloom, multi-sample motion blur, high-res reflections) only make our renders slower, never impossible. The limit is
render time per frame, which we must measure per effect.

**Proposed: "lit toy diorama" — smooth stylised 3D (no pixel quantisation), toy-like characters with big readable faces,
lit like a miniature film set.**

- Image: one key light with real cast shadows (soft, multi-sample), a cool fill from the sky, AO and contact shadows,
  noise-driven surface variation on every material, PBR roughness so plastic, metal and wood read differently, bloom on
  practicals, atmospheric depth, one colour grade per series (a LUT we own), mild filmic tone mapping.
- Camera: always moving, eased in and out (never constant-speed), slow push-ins and gentle lag-follow; a close camera
  per story beat so detail reads on a phone.
- Animation (where the references are weak and we must beat them): squash and stretch, arcs, anticipation and
  follow-through on every action, secondary motion on everything soft (steam, cloth, leaves), held poses that still
  breathe, faces that change on the beat.
- Edit and text: captions arrive just before the moment they name; one idea per shot; nothing under 0.4 s.
- Sound: louder than the user has liked so far and properly mixed; the references sit at -14 LUFS with LRA ~2.

**Still to decide before building:** whether the kitchen universe moves to this look (the cast and stories carry over;
the pixel renderer does not), the render-time budget per frame, and the production-grade bar itself
(`docs/PRODUCTION_GRADE.md`, in progress). The first build should be a short look test of one kitchen shot in this style,
measured and judged against these two reels at the same moment type.
