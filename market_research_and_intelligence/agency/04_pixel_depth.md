# 04 — Pixel art with depth on a no-GPU machine (Haiku, 2026-11-19)

**Spot-check (main session):** not yet spot-checked. Nothing here was timed; "cheap on integrated graphics" is the
researcher's inference, not a measurement.

**Answer (researcher):** the cheapest path needs no new dependency: three.js (MIT, already our stack) ships
`RenderPixelatedPass` and a pixel post-processing example; low-res rendering should be light on Intel graphics (not
benchmarked). The t3ssel8r look has no open-source three.js port; it would have to be rebuilt. **Aseprite is not open
source** (proprietary EULA, source visible); LibreSprite (GPL-2.0) if an editor is needed. Kenney (CC0) is the safest assets.

| Item | Licence | Stars | Last push | Notes |
|---|---|---|---|---|
| three.js incl. RenderPixelatedPass | MIT | 118,949 | 2026-11-19 | already ours |
| WoodNeck/three-pixelate-showcase | MIT | 7 | 2024-04-22 (stale) | dither/pixelate |
| niccolofanton/dithering-shader (R3F) | MIT | 296 | 2026-09-20 | dither |
| PixiJS | MIT | 48,851 | 2026-11-17 | 2D only |
| Phaser | MIT | 40,743 | 2026-08-21 | 2D parallax (scroll factors, inferred) |
| LibreSprite | GPL-2.0 | 8,823 | 2026-11-16 | desktop pixel editor |
| Aseprite | proprietary EULA | 41,034 | 2026-11-18 | **not open source**, paid |
| Goxel | GPL-3.0 | 3,242 | 2026-07-26 | voxel editor |
| three-voxel-loader (npm) | MIT | not checked | not checked | .vox support unverified |
| threejs-vox-loader / dn-voxel-loader | GPL-3.0+ / MPL-2.0 | - | - | not permissive |

- MagicaVoxel: freeware, closed source; commercial use "fine" per weak aggregator sources only; EULA not read.
- Kenney: all game assets CC0, attribution not required (kenney.nl/support). OpenGameArt: licence is per page, some animated
  characters CC-BY-SA. itch.io CC0: read each pack's terms.

| Approach | Depth | Character animation cost | Fit |
|---|---|---|---|
| 3D -> pixel (three.js pass) | real depth + outline/dither | high if modelled; reuses our scenes | best, no new dependency |
| 2D parallax (Phaser/PixiJS) | faked by layers | low with CC0 sheets | a second engine |
| Voxel | real depth | moderate per character | loader licences are the risk |
| CC0 sprites | depends | lowest | 2D only |

Most likely failure: three.js pixel passes have reported render-order and outline problems (forum thread). Test on our
frames before committing. Not found: any benchmark on integrated graphics; any named reel channel using this look.
