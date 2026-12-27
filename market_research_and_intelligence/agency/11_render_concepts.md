# 11. Render concepts: what each one is, what our renderer does, what to do (2026-12-27)

**Why:** the user (2026-12-27) named twelve rendering terms from reels they found (procedural modelling, procedural noise,
normal map, roughness map, ambient occlusion, HDRI sky, soft shadows, planar reflection, subsurface scattering, volumetric
light, motion blur, colour grade) and asked us to understand them and make sure our system is the best it can be.

**How this was made:** five Haiku researchers (one bounded web lookup each; sources below), one read-only audit of our
kitchen renderer against every term (`agency/looks/kitchen/kitchen.js`, `agency/pixel/kitchen/*`), and a spot-check by a
second fetch of the three claims that change a decision (LYGIA's licence, simplex-noise's licence, RenderPixelatedPass's
defaults). The two audit claims that matter most (binary shadow test, the kettle receives no shadows) were checked by
reading the code. **Nothing here is measured on this laptop:** every cost is an estimate until a test render times it.

**Our renderer in one paragraph (from the audit):** three.js 0.181.2 in headless Chrome (SwiftShader, CPU only), a
270x480 art grid upscaled 4x with nearest-neighbour. No three.js lights: every surface is a custom shader that picks one
of 3 palette tones plus 3 "shadow twin" tones from one key direction. A hand-made shadow map (binary test, no softening).
A 1 px outline pass from object id and depth. Then Python draws steam, the mug, the puddle, faces and captions in 2D on
top, with no depth or light. Palette enforced by construction; dithering banned by the style doc.

## The twelve terms

Each row: what it is in plain words · what you notice when it is missing · what we have today · what to do for *our* look.
"Pixel-safe" means it survives being shown as chunky 4 px art pixels without turning into shimmer or mush.

### 1. Procedural modelling
- **What:** building 3D shapes from rules and numbers instead of sculpting them: revolve a profile (lathe), sweep a curve
  (tube/extrude), combine shapes (booleans/CSG), or define a shape as a distance field (SDF) and blend parts with a
  "smooth minimum" so they melt into each other with no seam.
- **Missing it shows as:** blocky bodies, hard creases where parts meet, razor-sharp box edges.
- **Ours:** partial. The kettle body is a lathe; spout and tap are tubes; the handle a torus; toaster, microwave and fridge
  are extruded rounded rectangles **with no bevel**; the sink hole is four boxes.
- **Do:** bevel every box (a rounded-box or a bevelled extrude: free in three.js); keep lathe for round bodies; for
  blended character bodies (toaster, fridge with faces) use an SDF with smooth-min, meshed once at build time
  (three.js `MarchingCubes` is built in). Skip CSG: it leaves creases. Pixel-safe: yes, only the silhouette survives at
  270x480, which is exactly what bevels and blends improve.

### 2. Procedural noise
- **What:** a repeatable "random but smooth" pattern (Perlin, simplex, Worley cells, layered fBm) used for wood grain,
  stone, grime, wear, clouds, steam and gentle idle motion.
- **Missing it shows as:** flat fills; surfaces that look like plastic sheets.
- **Ours:** none in the kitchen (the beach test had value noise on rock and baked sand; it was dropped).
- **Do:** use noise **to move the tone threshold**, not to add new colours, so a wooden counter gets 2-3 grain bands of
  its own palette tones (the beach renderer did this). Sample it in **world space, snapped to the art grid**, or bake it
  once into the texture; high-frequency noise under a moving camera crawls (we measured 3-5% "sand crawl" per step).
  Write it in-house (a few lines) or use MIT `simplex-noise` / `webgl-noise` (approval needed). **LYGIA is rejected:
  Prosperity licence, commercial use limited to a 30-day trial** (REPO_REGISTRY §15).

### 3. Normal map
- **What:** a texture that tilts the surface direction per pixel so flat geometry catches light as if it had dents,
  seams or a lip. The silhouette does not change.
- **Missing it shows as:** no seams or panel lines catching light.
- **Ours:** none.
- **Do:** **mostly skip.** At 270x480 most bump detail is smaller than one art pixel and shimmers when the light or camera
  moves. Use one only for a large feature (the lid seam, a dent the story needs), at low frequency. Dead Cells used
  normal maps on its 3D-rendered sprites, but for lighting moving sprites, not for surface detail.

### 4. Roughness map (and metalness)
- **What:** roughness says how blurry a surface's reflection is (smooth = small sharp highlight, rough = wide soft one);
  metalness says whether reflections take the surface's own colour (metal) or stay white (plastic).
- **Missing it shows as:** every surface has the same sheen; steel and plastic look alike.
- **Ours:** none: no specular term at all; the kettle's highlight is a painted 5x5 dot.
- **Do:** not the full PBR maps. Add **one specular band per material** with a size per material (steel: small and
  bright; orange toy plastic: one soft oval; wood and paper: none), quantised to the palette's highlight tone. That is
  the visible part of roughness in pixel art. A tiny sharp highlight flickers as a single dot, so keep it 2+ art px.

### 5. Ambient occlusion (AO)
- **What:** darkening where less light can reach: corners, creases, and the ring where an object touches the surface.
  It is what makes things look like they *sit* on the counter.
- **Missing it shows as:** objects pasted on, floating. **This is our largest single gap.**
- **Ours:** none in the kitchen. The style doc already requires a contact shadow (§11, line 126); the beach renderer had
  an AO ellipse and baked contact rings; the kitchen dropped both.
- **Do:** **bake it**, never screen-space AO (GTAO/SAO add per-pixel noise that shimmers at our size and are the costly
  passes on a CPU). Two pieces: a contact shadow under every grounded object (an ellipse in the dark twin tone, moving
  with the object, shrinking at the top of a hop), and baked corner darkening for the set (wall-counter join, under the
  shelf, inside the sink) as a fixed tone shift.

### 6. HDRI sky / image-based lighting
- **What:** a 360° photo that lights the scene and shows up in reflections. `scene.environment` lights;
  `scene.background` only shows.
- **Missing it shows as:** reflective things look dead; no sky colour in the shadows.
- **Ours:** none. (The older reel-03 renderer generated one in code from `RoomEnvironment`; it never used an HDR file.)
- **Do:** **skip for lighting.** An HDRI adds light from every direction, which fights the one-key-light look every strong
  pixel reel uses. Its useful part for us is a **cool sky tint in the shadow tones** (already in the shadow twins) and
  the view through the window. If a sky is wanted there, Poly Haven `aarfontein_night` is CC0 and already covered by the
  §13 approval; not downloaded.

### 7. Soft shadows
- **What:** shadows with a blurred edge (penumbra), like light from a big window rather than a bare bulb.
- **Missing it shows as:** in photoreal work, harsh cut-out shadows.
- **Ours:** hard, binary shadow map, no softening. The kettle **does not receive shadows** (`recv: false`), so the lid,
  spout and handle never shadow its own body.
- **Do:** **keep them hard**: every pixel reel we measured uses hard-edged, cool-tinted shadows; a soft edge at 270x480
  turns into a one-pixel smear. What to change instead: let the kettle receive shadows (self-shadow under the lid and
  spout gives the body form), and add a normal/slope bias so that does not cause shadow acne.

### 8. Planar reflection
- **What:** a mirrored copy of the scene seen in a flat shiny surface: a puddle, a wet counter, a polished floor.
- **Missing it shows as:** a "wet" surface that looks like a painted stain.
- **Ours:** none. The spill puddle is a 2D ellipse in three tones with a 2 px glint, drawn on top of the frame.
- **Do:** render the scene upside down once at 270x480 (or the three.js `Reflector` at a small texture, ~256 px),
  clip it to the puddle shape, darken and tint it toward the counter colour, quantise to the palette. The kettle's orange
  showing in the spill is the moment that sells "wet". Cost: roughly one extra low-res render on spill shots only.

### 9. Subsurface scattering (SSS)
- **What:** light going into a material, bouncing inside and coming out nearby: why skin, wax, milk and soft toys glow at
  their edges and do not look like hard plastic.
- **Missing it shows as:** a "dead plastic" character.
- **Ours:** none. Hard tone thresholds.
- **Do:** not real SSS (transmission makes an opaque kettle look like glass; the three.js SSS shader is old). Use the
  **cheap fake: a warm rim on the lit edge and a slightly warmer, more saturated band where light meets shadow**
  (the terminator). Both are palette tones. Our rim today is a screen-space "left edge" rule that ignores the light; it
  should follow the key direction.

### 10. Volumetric light
- **What:** light you can see in the air: shafts of moonlight through a window, glow around a lamp in haze.
- **Missing it shows as:** flat air, no depth between foreground and background.
- **Ours:** fake light pools only (the window patch projected on surfaces, the door strip, stepped glows). No shafts, no
  haze.
- **Do:** **adopt: this is the effect that suits pixel art best**, because a stepped edge looks deliberate. A moonlight
  shaft from the window, drawn as 2-3 hard-edged palette bands at low opacity, with a few dust motes drifting in it,
  plus a gentle depth fade (far wall one tone cooler). Built in-house; `three-good-godrays` has an unverified licence.

### 11. Motion blur
- **What:** the smear a camera records when something moves while the shutter is open.
- **Missing it shows as:** in live-action, strobing on fast moves.
- **Ours:** none in the kitchen; squash and stretch only (the beach test had one smear frame; the older 3D renderer had
  accumulation blur).
- **Do:** **no render blur** (it becomes grey mush when quantised). Use **smear frames**: on fast moves (the spit, the
  hop take-off, the page flying), one frame where the shape is stretched along its path or drawn as 2-3 echoes. That is
  what animators draw by hand and it is pixel-native.

### 12. Colour grade
- **What:** the final colour treatment that gives every shot one mood and makes episodes match: contrast, the tint of
  shadows and highlights, saturation, a vignette; often stored as a LUT file.
- **Missing it shows as:** a flat render; episodes that drift apart in colour.
- **Ours:** the fixed palette *is* the grade (good: consistent by construction); no vignette, no per-scene mood shift.
- **Do:** keep the palette as the master grade. Add only (a) a **vignette done in palette steps** (darken the outer ring
  one tone) to pull the eye to the hero, and (b) **mood palettes** per beat (a warmer palette when the kettle boils, the
  dawn cue) applied *before* quantising. A LUT after the quantiser would push colours off the palette.

## What the best 3D-pixel-art work does (research, ranked against the user's notes)

The public material is thin (the big names were found only second hand), but every source shares one core:
**a toon ramp, an outline, a restricted hue-shifted palette, and real light and shadow.** Ranked by how much they would
change our frames, given the user's notes ("no depth", "shadows and light aren't there", "doesn't give that finished look"):

| # | Change | Fixes | We have it? |
|---|---|---|---|
| 1 | Contact shadows + baked AO on every grounded object | "pasted on", "no depth" | no (dropped) |
| 2 | Real key/fill/rim: a fill tone in the shadows, rim from the key, the kettle receiving shadows | "light and shadow aren't there" | key only |
| 3 | Moon shaft + haze + depth fade | "no depth", the night mood | no |
| 4 | Specular band per material (plastic vs steel) + wet reflection in the spill | "finished look" | no |
| 5 | Bevels and blended bodies | blocky, seams | partial |
| 6 | Noise-driven tone bands on wood, tile, steel (world-locked) | flat fills | no |
| 7 | Smear frames on fast moves | choppy motion | no |
| 8 | Palette vignette + mood palettes | eye path, emotion | no |

Avoid: screen-space AO, soft shadow filtering, render motion blur, a LUT after the quantiser, dithering on faces,
fine normal maps, transmission on opaque toys.

## How to prove it worked (no claim without evidence)

Build them as one renderer upgrade ("kitchen v2"), render the same ep 1 shots before and after, and measure:
contact-shadow pixels under each grounded object (> 0 on every frame where it touches); the share of the kettle body in
its dark tone (ep 1: the dark tone never reaches the body, ~85% is one light tone); shimmer per camera step (keep at or
under today's); off-palette pixels (keep 0); render time per frame (today's baseline first). Then the film-critic, then
the user's eyes. A green measurement is not a finished look.

## Sources (from the researchers' reports; all fetched 2026-12-27 unless marked)

three.js docs: MeshStandardMaterial, MeshPhysicalMaterial, LightShadow, global (shadow types), Scene, HDRLoader,
PMREMGenerator, Fog, FogExp2, Reflector, CubeCamera, WebGLRenderer (tone mapping), LUTPass, LUTCubeLoader,
RenderPixelatedPass (spot-checked: defaults depth 0.4, normal 0.3), LatheGeometry, TSL (noise nodes) — all at
https://threejs.org/docs/pages/. GTAOPass, SAOPass, SSRPass and the SSS example pages returned 404 (claims about them are
from search snippets only). Licences: https://polyhaven.com/license, https://docs.ambientcg.com/license,
https://github.com/patriciogonzalezvivo/lygia/blob/main/LICENSE.md (spot-checked), https://github.com/jwagner/simplex-noise.js
(spot-checked), https://github.com/ashima/webgl-noise, https://github.com/gkjohnson/three-bvh-csg,
https://github.com/elalish/manifold. Pixel-art practice: https://davidholland.netlify.app/articles/3d-pixel-art-rendering
(Godot), https://80.lv/articles/case-study-dead-cells-character-art-pipeline,
https://propixelizer.github.io/docs/tips_and_tricks/artefacts, https://arxiv.org/html/2603.14587v1 (texel splatting,
CC BY 4.0), https://iquilezles.org/articles/smin/ (maths only; no licence on the article, so reimplement, never copy),
https://en.wikipedia.org/wiki/Smear_frame. Secondhand only (not primary): t3ssel8r's method, A Short Hike's render
(GDC 2020 talk, slides not found), Kody King (not found).
