# kitchen_night_3dpixel

**id:** `kitchen_night_3dpixel` · **register:** 3D (three.js geometry, rendered small and shown as pixel art) · **status:** draft, unrendered (no film has been built from this document; the look it extends, the kettle beach test M3, was passed by the critic and **rejected by the user on 2026-11-24 for its shading and base**)
**fps:** 60 — everything shown to the user is 60 fps (GOAL X1); all timings below are in seconds · **frame:** 1080×1920 from a **270×480 art grid, ×4 nearest-neighbour** (ADR 0019) · **render cost:** about 9.4 s of wall time per second of film (measured on the 5 s kettle test: 35.4 s render + 2.7 s bake + 8.9 s post = 47 s, 300 frames, 118 ms a frame, 2026-11-24); ⚠ a kitchen has more geometry than a beach, expect more
**Code it extends:** `agency/looks/pixel3d_m3.js` (scene, toon shader, shadow map, outline, face placement), `agency/pixel/looks3/` (`facekit.py`, `checks3.py`, `run_m3.py`, `outio3.py`). Needs network at run time: three.js loads from jsDelivr (ROADMAP A22).

## 1. Essence
A dark home kitchen at night where the appliances are alive: chunky-pixel toy-like 3D objects with big oval eyes, one cool moon-coloured light, hard blue shadows, and never a person.

## 2. Use it for / do not use it for
- **For:** a series of about 30 s Instagram story reels whose cast is appliances and objects (a kettle, a toaster, a fridge, a microwave, three spoons, a houseplant, a smart device). One short escalating situation per reel, a number that moves (a day count on a calendar), a payoff cut, a two-way question at the end, a loop.
- **Not for:** any human on screen (a person is only implied, see section 9). Not for daylight or outdoor scenes, crowds of more than 3 faces, text-heavy explainers, or long reels. Not for 2D flat scenes: the 3D path is the look (ADR 0019); the numpy 2D path stays as code but is not this look.
- **Weakness to plan around:** high-key frames. The beach test measured a median luma of **0.70** against the reference reels' **0.15-0.54** (ADR 0019). A night series should sit low; the lights-on state is the one place it may rise, and it is a risk (section 3).

## 3. Palette
One shared night palette, built from ramps of **3 tones per material** (dark, mid, light), plus a thin **rim** colour and an **outline** colour, plus a **shadow twin** per surface colour. The earlier M3 test used **8 tones per material** (measured in its code: deep cool, cool fill, shade, mid, light, hi, warm rim, specular); this series uses 3 by decision. ⚠ So the measured 98 mean / 108 max colours per frame of the beach test does **not** carry over; expect fewer (⚠ 40-70 on a night frame) and measure it on the first render.

All hex values below are ⚠ starting proposals, **not measured and not yet in code**; the real palette is a list of indices baked by Python (the shader quantises to it; the beach test measured 0 palette misses over 300 frames).

| Role | Colours (dark → light) ⚠ |
|---|---|
| night shadow twins (all shadows, cool, never grey or black) | `#0f1430` `#1a2150` `#2a3470` |
| wall / cabinet | `#1c2342` `#2e3a66` `#4a5b92` |
| counter top | `#232a4a` `#3a4a7c` `#6477a8` |
| moon key (light on every surface; the window) | `#9fb8e8` `#d6e4ff` |
| **cast ramps** (3 tones dark to light, then rim, then highlight; see the cast ramps note below) | |
| lead, orange toy plastic (**measured**, kettle fix4 `palette3.json`: k1, k2, k3, rim `krim`, highlight `kspec`) | `#a8472a` `#e2702c` `#ffa040` · rim `#ffe9a8` · hi `#fff7df` |
| hothead, butter yellow | `#8a6a1e` `#e0b838` `#fbe27a` · rim `#fff4c0` · hi `#fffbe8` ⚠ |
| elder, pale mint | `#2e5a4e` `#8fd0b0` `#d4f5e4` · rim `#f0fff8` · hi `#ffffff` ⚠ |
| diva, hot orchid (magenta-violet) | `#5a2a5e` `#b04aa0` `#f08ad0` · rim `#ffc4ee` · hi `#fff0fa` ⚠ |
| squad, brushed steel (neutral grey, not blue) | `#40414a` `#8c8e98` `#d2d4dc` · rim `#f2f3f8` · hi `#ffffff` ⚠ |
| judge's pot, charcoal with green leaves | pot `#1e2024` `#3a3d44` `#5a5e68`, leaves `#2a6a4a` `#6fb070` · rim `#8a90a0` · hi `#d6dae6` ⚠ |
| rival, glossy white with a cool LED | `#6a728c` `#dfe4f2` `#ffffff` · LED `#4fd0ff` · rim `#ffffff` · hi `#ffffff` ⚠ |
| plant (set dressing, not the judge) | `#12332e` `#2a6a4a` `#6fb070` |
| fridge glow | `#2a6a78` `#6fd0d0` |
| stove clock glow | `#a8321e` `#ff6a3a` |
| door strip (warm, implied human) | `#c88a3a` `#ffd27a` |
| lights-on state (warm room light) | `#3a2e24` `#8a6e4a` `#f2d9a0` |
| outline | one dark twin per surface ramp, never pure black |
| text | white `#f4f6ff` ⚠, one highlight `#ffd23f` ⚠ (the number only) |

**Cast ramps note (decided by the agency, 2026-11-26).** The lead's orange is read from the fix4 render (`agency/pixel/looks3/palette3.json` entries `k1/k2/k3/krim/kspec`; the beach test used 5 kettle tones, this series keeps 3). The diva is **hot orchid** because it is the only hue not used by any other cast member, the set (navy, blue-grey wall, teal fridge glow) or the glows (red, orange, warm door strip); pink-violet also reads against the navy at phone size. Known neighbours to check on the first render: the elder's mint against the teal fridge glow (the glow is 2-3 hard steps on the glass, the elder is a body; keep them apart in frame), and the hothead's yellow against the lead's orange (Self-check 8). **No cast member is blue-grey "appliance metal" and none is red-brown**: the lead is orange, the elder is mint, the hothead is yellow; steel is for the squad only and is neutral.

**Rules.**
- **One key light** per frame (moon, or fridge glow, or stove clock, or door strip, or the ceiling light). Secondary glows are small, local, and may only tint surfaces within a few art px of the source.
- **Hard cool shadows:** the shadow is the palette's shadow twin of the surface colour (blue-leaning), from a real hard-edged shadow map. Never grey, never black, never soft.
- **A thin rim, 1 art px, on the lit edge** of the body only (the side facing the key). In the moon state the key comes from the **window on the left**, so the rim is on the left edge.
- **Toon shading, 3 tones**: bands must follow the object's silhouette curve, not its facets (see Never).
- **No dither, no smooth gradients.** The only soft thing allowed is a glow made of 2-3 hard steps.
- **Brightness target, night states:** median luma **0.15-0.40** ⚠ (the reference range is 0.15-0.54, measured on the references). **Lights-on state: at most 0.54** ⚠ and never held longer than a beat. **Measured warning:** the one look we built measured 0.70.
- A frame carries **one** hero ramp, **one** world ramp, **one** glow accent.

## 4. Type
- **Our own 5×7 bitmap font** (`pixel_engine.py` glyph table: A-Z, 0-9, `. , ? ! ' - : % ° / + ~ =`), no font file, no licence. Upper case only. Drawn **on the art grid** so its pixels are the same size as the picture's.
- Caption: scale 2 (10×14 art px a glyph, 12 px advance), white, 1 px dark outline plus 1 px drop shadow, the highlight word in yellow. ⚠ At most **16 characters a line, 2 lines** (the usable width is 225 art px of 270 once the 30 px right margin is kept; the 24 characters of the older 360-wide style do not fit).
- **At most 7 words on screen at any instant, the number included.** The calendar chip counts: a chip showing `DAY 4` is 2 words; the caption beside it has at most 5.
- A caption is swapped **whole**: no typewriter, no word-by-word, no slide, no fade. **The first caption is on screen by 0.3 s.**

## 5. Layout (270×480 art px; Instagram covers about the top 12 % and bottom 20 %)
| Zone | Rows (art px) | Content |
|---|---|---|
| top shield | 0-57 (**12 %**) | nothing readable. Window top, ceiling, the ceiling lamp. **No caption, no number** |
| caption | ⚠ 62-96 | two lines, centred, x 15-240 |
| set and hero | ⚠ 100-340 | tall set, see below |
| readout slot (lower) | ⚠ 342-380 | the calendar chip: x 15-240 only |
| bottom shield | 384-480 (**20 %**) | scenery and floor only. Nothing that must be read |
| right margin | x 240-270 (**30 art px**) | **no text, no number, no face**: the platform buttons live there |

**The tall set (decided).** Counter at about rows ⚠ 300-340. On the wall, left to right: a **window** (left, the moon key), a **calendar hanging directly above the hero's base** (centre), a **fridge** (right; the elder). The hero stands on the counter below the calendar. The **door is a cutaway** (a separate scene, not part of the counter shot). Because the calendar sits over the hero, a counter shot is a vertical stack: caption, calendar, hero, chip.

**Size (decided by the agency, 2026-11-26; replaces the older "every body at least 50 px, hero 35-45 % always").** The look test's kettle was about 22 % of the frame width (ADR 0019, "small"); that was a known open problem.
- **Wide shot:** the lead's body is **at least 55 art px wide** (about **85 px including spout and handle**).
- **Close-up:** the hero is **35-45 % of the frame width**.
- **Every face's eye is at least as large as the one that passed in the fix4 close-up.** ⚠ `M3_checks.json` does not record eye size; by the face-kit rule (0.18 × body width, odd) the fix4 close-up eye is about **21 px wide** on a 119 px body (the kettle-at-rest figure; unit unconfirmed, see Provenance conflict 4). Treat **21 art px wide** as the minimum eye ⚠ and re-measure it from the fix4 face sheet. Faces: at most **2-3 in one frame**.

## 6. Scene vocabulary
The planner may only ask for these. Every scene has the same rules underneath: frame 0 is lit and already moving; faces ≤ 3; text outside the top 12 %, the bottom 20 % and the right 30 px; one key light.

| Scene | Camera | In frame | Rules |
|---|---|---|---|
| `counter_wide` | locked, eye level, a slight 3/4 angle (orbit ⚠ ±7°, as in the kettle test); moves only on a pose beat | window (left), calendar over the hero, fridge (right), counter with the hero and up to 2 other cast, floor strip | the establishing shot and the default. All fixed props stay put. Two states of motion only: idle (blink, a steam wisp, a clock blink) and beat. 2-3 faces at most, the hero largest. Opens the reel at 0 s |
| `hero_closeup` | tighter on one body, hero **35-45 %** of width, a slow push of at most ⚠ 4 art px over the shot or locked | one hero, its shadow, a sliver of wall | one face only. Carries the emotional line. The face has the biggest eyes in the series here, never smaller than the fix4 close-up eye (section 5). The base is shown with its outlined bottom edge sitting **on** the counter, never sunk into it |
| `two_shot` | locked, slight 3/4 | two faces facing each other or one facing the lens | for an argument or a reaction. Faces are not at the same size unless the bodies are; **eyes within one face are equal and level** (face check) |
| `calendar_closeup` | locked, front-on, about 60 % of the frame is the wall and calendar | the calendar page, the hero's top edge and its shadow entering from below | the number lives here too: the page shows the day count. **Page flip**: the page curls up and away in 4 stepped frames ⚠ (a torn corner, never a smooth peel). The number changes on the flip's last frame, not before |
| `page_flip` (transition) | the calendar page fills the frame, flips, and the next scene is on the page below | the paper, edge-on | the **transition into the end card** (and may be used once more mid-reel). 6-8 frames ⚠ at 60 fps. A hard cut on the final frame; no fade |
| `door_strip_cutaway` | locked, low, looking at the door foot | the floor, the door, a **warm light strip** under it, a **shadow of feet or a slipper passing** | the only way a human appears: the strip and a shadow, never a body. It cuts in at an event and out within ⚠ 1.5 s. Warm `door strip` ramp is the key light for this shot only |
| `stove_clock_glow` | locked, close | the stove clock, its red digits lighting the nearest object | the stove clock may carry the number in a world-space instead of the chip. Glow is 2-3 hard steps |
| `fridge_note_insert` | locked, front-on, close | the fridge door, a **picture note** (a drawing, never text), a magnet | a human is implied only by this note. Picture, not words. **The elder's face is always out of frame in this insert (confirmed 2026-11-26)**; if the elder reacts, cut to `hero_closeup` of the elder |
| `freeze_hold` (the editing hold; for a story beat use `story_freeze`) | the previous shot **locks**: no camera move, ambient motion drops to blink only | whatever was on screen at the hold frame | for a reaction beat, 0.5-1.2 s ⚠. The scene is **already moving at frame 0 and never freezes there**. A hold keeps the blink and one tiny glow flicker so it is not dead (reference: 30-100 changed px per frame) |
| `counter_edge_low` | camera low at the counter's front edge, looking along it; locked | the lead and **one more object**, the counter edge running away from the lens | for balance-on-an-edge beats. Two bodies at most, faces per the usual cap, the lead's base outline still sits above the counter surface. Added 2026-11-26 |
| `story_freeze` | the previous shot **locks**; no camera move | the hero frozen, with **only its eyes moving and no blink**, while physics keeps going around and on it (drips, a fly, something sliding) | a **story beat, not an editing hold**: any length. Minimal changed pixels per frame apart from the eyes and the physics. **Not `freeze_hold`:** that one is a 0.5-1.2 s editing hold that keeps blinks. Here a blink would break the held breath. Added 2026-11-26 |
| `lights_on` | the ceiling light turns on in one frame; shot otherwise as `counter_wide` | the same set, high-key, a warm ceiling pool, everything flat-lit | **one beat only** (the payoff or its aftermath), never a flash on frame 0. Measured warning: the one high-key frame we built had median luma 0.70, far above the references. Cap it ⚠ 0.54 and check |
| `end_card` | locked, tall; the calendar wall, frame 0's pose | the hero in the pose of frame 0, a **two-way question** on the top caption band (for example `A OR B?`), the calendar open at its last page, and a **"comments decide" icon** (a speech bubble with a tick; never words, never the word "tomorrow") | 3 s. **The two-way question stays on screen until the last frame.** The last frame **matches frame 0's composition** so the video loops. Two options only, ⚠ ≤ 5 words with the number |

Every scene uses one of the five lighting states: `moon` (window key, default), `fridge_glow`, `stove_clock`, `door_strip`, `lights_on`. One state per shot; a change of state happens on a beat frame.

## 7. Motion
**Measured on the kettle beach test (2026-11-24, fix3 render, 41 camera steps, shimmer = fraction of ground pixels that changed under a camera step beyond the motion):** sand median 6.6 % (mean 8.5 %, max 67.9 % at one step), rock median 3.2 % (mean 4.5 %, max 40.7 %); the pose beat holds the camera 5 frames. **Not measured on a kitchen.** ⚠ The tile and wood textures a kitchen adds must be world-locked and sparse or this number rises; ADR 0019 already lists "sand crawl 3-5 % per camera step" as open. Check it on the first render; do not add a camera move to a textured surface until it is known.

- **Between beats**: camera still, only small things move: a blink (2 frames closed at 30 fps, so ⚠ 4 at 60), a steam wisp, a clock colon, a slow glow flicker. **No idle bob** of the hero (reference heroes do not bob).
- **A beat**: caption swapped whole, the chip number changes (page flip if it is a day change), face expression swaps in one frame (no tween), the light state may change.
- **Camera**: may orbit a few degrees on the pose beat only, held ⚠ 5-10 frames; no drift. Position snaps to the art grid, scaled only by integers, or the picture shimmers.
- **Entries**: objects arrive by a hop or a slide on stepped frames, anticipation then squash on landing (v2 rule 1 of `pixel_mascot`). Every element has an exit.
- **Frame 0** is fully lit, the caption within 0.3 s, something already moving (a blink or a steam wisp), and **never black, never a flash**.
- **Payoff**: a hard cut to a new composition at **22-25 s**, optionally a 3-frame jolt of ⚠ 8-10 art px. One jolt in the film.
- **End**: a page flip at about ⚠ 27 s into the end card, held to 30 s, then a loop back to frame 0.
- **Timeline, about 30 s:** 0-3 s hook (a number and a stake, frame 0 already moving), 3-22 s escalation in 3-4 beats with the number moving, 22-25 s payoff cut, 25-27 s consequence, 27-30 s page flip and end card.

## 8. Captions
School: **phrase plus one highlighted word, swapped whole per beat**, in the top caption band (rows ⚠ 62-96), white with outline and drop shadow, the highlight is **the number or the news**. The hook caption must work with the sound off. The final caption asks the two-way question. The number chip is in the lower slot (rows ⚠ 342-380), never in the top 12 % and never within 30 art px of the right edge. **Seven words total on screen, number included.**

## 9. People and places
- **People: none, ever.** No human body, hand or face. A human is implied only by a shadow of feet or a hand-shaped shadow on the door, a light strip under the door, the ceiling light going on, or a picture note on the fridge (FEEDBACK 2026-11-14, 11-16, 11-22: agent-drawn people failed).
- **Cast, by role** (a series bible fixes the names; this public file does not): **lead** a kettle, **hothead** a toaster, **elder** a fridge, **diva** a microwave, **squad** three spoons, **judge** a houseplant, **rival** a smart device. The rival, being a screen, has a face drawn on its display, not a body face.
- **Faces** use the face kit (`facekit.py`): **big oval eyes**, eye width 0.18 × body width (odd), height 1.2 × width (1.08 surprised), eye centres ±0.185 × body width, mouth 0.22 × body width below the eyes, iris 50-70 % of the eye, brows and lids carry the emotion. Seven expressions exist: neutral, happy, surprised, determined, sad, smug, impact (plus blink). **Measured in the fix3 test (300 frames):** eye and pupil shape difference 0 px between the two eyes, eyes level in every frame, face never occluded; the smallest eye-to-silhouette gap was 18 art px (31 at rest). **The kettle test checked five expressions (neutral, happy, determined, shocked, impact); smug, sad and surprised are built but unchecked.** Highlights sit on the key-light side: in this set the key is cool moonlight **from the left**, so the **eye highlight and the rim are on the left** (decided 2026-11-26; the beach test and the kit as written put them on the right, so the kit needs its one-line flip before use).
- **Set:** one kitchen, tall, with overlap and 2-3 depth layers: the foreground edge of the counter, the counter, the wall, the fridge. No empty wall: a tile run, a shelf, a towel, a cup, a calendar, a clock. Hand-placed details, not one noise texture.
- **Not a face:** the window, the calendar, the door, the strip. Faces are for the cast only, at most 2-3 per frame.

## 10. Sound
Default, ⚠ to be confirmed (the user has not ruled on narration for this series): **no narrator**, text carries the telling (the reference accounts have none). Procedural only: a low fridge hum bed, a clock tick, a drip, soft chiptune or music-box notes for beats; a caption blip per swap, a tick on every number change, a paper flip on the page flip, a low hit at the payoff. Hits land on the picture's beat frame. Target **-14 LUFS integrated**, true peak at or below -1.5 dBFS (`loudnorm`, `ebur128`). Music dips for 0.1 s before the payoff hit.

## 11. Never
- A human, a human hand or a human face on screen.
- **Slab-like cel bands:** shading bands that follow the mesh's facets as flat slabs, a dark crescent plus a pale streak (user, 2026-11-24, M3 fix2: "the shading done here is very bad"). Bands must follow the silhouette curve.
- **Long pale streaks or stripes** across a body, and **striped tubes**: a spout or handle shaded as parallel stripes.
- **A body with no outlined base that sinks into its support** (the kettle's bottom in fix2). Every grounded body has an **outlined bottom edge that sits above the counter surface** with a contact shadow.
- **A part that does not connect**: a spout, handle or lid with a visible gap to the body (user, 2026-11-24, "the nozzle doesn't connect").
- **Small box eyes**, or eyes that are not equal and not level (user, 2026-11-23: "they're not equal and doesn't look all that good"). Eyes are big ovals, mirror-identical.
- Grey or black shadows; soft shadows; a second key light; a lit area with no source.
- Outlines inside a body, on soft organic things, or crease lines; a pure-black outline.
- A smooth gradient, dither, or any colour outside the palette.
- A caption that slides, types, fades or reveals word by word. More than 7 words on screen including the number.
- Any text in the top 12 %, the bottom 20 %, or within 30 art px of the right edge. A number in the top 12 %.
- A black first frame, a flash on frame 0, a title card, a logo, a handle.
- More than 3 faces in a frame.
- A lights-on state held for more than one beat, or any night frame brighter than a median luma of 0.40 ⚠.
- A camera drift, an idle hero bob, constant big motion.
- Copying a reference's art, text, layout or topic.
- A story name, a character name or a story line anywhere in this file or in engine code (this file is public; cast by role).

## 12. Self-check
Look at frames, not just checks. A pass means no known fault, not a good film.
1. **Frame 0 alone**, sound off: lit, one thing already moving, the caption within 0.3 s, can you tell what it is about?
2. **The user's rejected notes**, one still per shading and base case: do the bands follow the curve? Any long pale streak or stripe? Is the bottom edge outlined and above the counter? Do spout and handle touch the body? (Measured, fix3: base outline fraction minimum **0.733**, joint contact minimum **26 px**, one connected piece in all 300 frames. **fix3 is a work in progress, unjudged by a person, so 0.733 is a floor to raise, not a pass.** ⚠ Target a base outline fraction of at least 0.9.)
3. **Faces:** eyes big ovals, equal, level, at least the fix4 close-up eye size (⚠ 21 px wide); highlight and rim on the left; zoom to phone size and count faces (at most 3). Face check: shape and pupil difference 0, eyes level, gap to the silhouette at least ⚠ 10 art px.
4. **Light:** one key light, shadows blue-leaning and hard, a rim on the lit edge only, outlines on outer silhouettes only. Median luma of night frames 0.15-0.40 ⚠; lights-on at most 0.54 ⚠.
5. **Text:** nothing in the top 12 %, bottom 20 %, or within 30 art px of the right edge; at most 7 words including the number; the first caption by 0.3 s; whole swaps.
6. **Motion:** shimmer per camera step (measured on the kettle: sand median 6.6 %) must be re-measured on the kitchen floor and counter; changed pixels in a hold in the low hundreds; a beat frame shows the caption swap, the number, and the face in one frame; no drift.
7. **Timeline:** payoff cut at 22-25 s, a 3 s end card with a two-way question, the last frame equal to the first.
8. **Palette:** zero palette misses; colours per frame recorded (kettle beach: mean 98.4, max 108, a different material count). **Butter yellow (hothead) and the lead's orange must stay distinguishable at 270×480:** measure the hue gap on the first render (the proposed mid tones differ by only about 20° of hue ⚠); if the gap at phone size is under ⚠ 25°, shift the yellow lighter and greener before anything else.
9. Then run `auto-review`, then the film-critic, then a person looks.

## 13. Sample script
The fixed 8-second gallery sample (a role-only beat sheet; no story):
- **0.0 s** `counter_wide`, moon key, the lead (kettle) steaming, a calendar above it showing a number, caption `NIGHT. 3 AM.` (already on, in 0.3 s), chip `DAY 4`.
- **2.0 s** `hero_closeup` of the lead, expression neutral → determined, caption `ONE MORE LAP?`
- **4.0 s** `door_strip_cutaway`: a warm strip under the door, a shadow passes, the lead's eye-line stays on screen via a small insert.
- **5.5 s** `calendar_closeup`, the page flips, the chip number changes by one.
- **7.0 s** `freeze_hold` on the lead, expression shocked, caption `SHE KNOWS.` ⚠ (placeholder words; the sample says nothing about any story).

## 14. Provenance
Written 2026-11-26 from: ADR 0019 (the look decision, the open problems and the measured luma warning); `agency/looks/pixel3d_m3.js` and `agency/pixel/looks3/` (code and the fix3 test's `M3_checks.json`: grid, colours per frame, shimmer, face checks); `agency/pixel/looks3/facekit.py` (the face kit); research notes `agency/05_reference_account.md`, `06_pixel_look_research.md`, `07_reference_72hours.md` (structure only); `pixel_mascot.md` (format and what was kept: caption whole, no bob, payoff at 22-25 s, 7-word cap); and the user's notes in `tools/autoreview/FEEDBACK.md` (rows dated 2026-11-23 and 2026-11-24). **Structure only: no reference art, text, layouts, topics or prompts are copied.** The palette, font, faces and cast are ours. Licence: ours, no restriction; three.js is MIT.

**Source conflicts noted when writing (decisions, not silent choices):**
1. The brief says **3 tones per material**; M3 used **8 tones per material**. This style uses 3, and its colour counts must be re-measured.
2. M3's key is a **warm low sun from the right**; this series' key is a **cool moon from the left**, so the face kit's highlight side and the rim side flip.
3. Research note 06 recommended **180×320 (6×)** from measured viral reels; ADR 0019 chose **270×480 (4×)** after the user picked the look. ADR 0019 wins here.
4. The face kit reports the kettle body as **119 px at rest**; ADR 0019 calls the kettle about 22 % of the width (about 60 art px). These do not agree; confirm the unit before sizing bodies.
5. `pixel_mascot` allows 10 expressions and a 24-character caption line; this grid fits fewer characters and the kit has 7 expressions.
6. The kettle test's fix3 render is **partial and unjudged**; the user rejected fix2's shading, so the base check of 0.733 is not evidence of a good base.

**Changes:** 2026-11-26 first version.
2026-11-26 (agency decisions, not reopened): scene vocabulary gains `counter_edge_low` and `story_freeze` (`freeze_hold` stays the 0.5-1.2 s editing hold with blinks); palette gains the cast ramps (lead from the measured fix4 kettle colours, the rest ⚠) and the blue-grey "appliance metal" and red-brown "warm bodies" rows are removed; hero size rule replaced (wide shot body at least 55 art px, about 85 with spout and handle; close-up 35-45 % of width; eye at least the fix4 close-up size, ⚠ 21 px); fridge-note insert confirmed to keep the elder's face out of frame; key light confirmed cool moonlight from the left with the eye highlight and rim on the left; end card keeps the question to the last frame, uses a speech-bubble-with-tick icon, and its last frame matches frame 0. Slot numbers unchanged.
