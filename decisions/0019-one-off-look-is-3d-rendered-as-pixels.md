# 0019 — The one-off look is low-res 3D rendered as pixel art

**Date:** 2026-11-24
**Status:** **Accepted** (the user chose "3D (M3)" after look test 3, 2026-11-24).
**Relates to:** ADR 0018 (the look is picked by looking), `agency/HANDOFF.md` "Look work", research 06-08.

## Context

After three rejected candidates (2026-11-22) and two test reels (`pixel_mascot` v1/v2), look tests 2 and 3 rendered
the same 5 s kettle hop as flat 2D pixel art (L1, L2, M1, M2) and as three.js 3D rendered as pixels (L3, M3).
Critic round 2 passed M3 (3D, 270x480 art grid, 4x) and failed M2 (2D, 180x320).

## Decision

One-off reels use **three.js geometry rendered at a 270x480 art grid, palette-quantised, nearest-neighbour 4x to
1080x1920**: one key light with hue-shifted toon ramps, coloured hard cast shadows from a shadow map, world-locked
ground textures, a face sprite anchored to the body axis, a camera that may orbit on the pose beat.

## Consequences

- The 2D numpy path (`agency/pixel/pixel_engine.py`, `looks2`, M1/M2) stays as code but is not the look.
- Each new hero must be modelled as 3D geometry; faces stay 2D sprites with the symmetry and edge-gap checks.
- Open before a reel (critic round 2): the spout reads as a fin; the kettle is small (~22% of width); the frames are
  high-key (median luma 0.70 against the references' 0.15-0.54); sand crawl 3-5% per camera step.
- three.js loads from jsDelivr at run time (ROADMAP A22); a reel render needs network access.
