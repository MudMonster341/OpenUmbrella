# 3D technique checklist: what to put in a shot, and how to tell it worked

**Asked for by the user, 2026-12-27** ("have a look and include them as well when you are creating the flow and standards").
The list is the keyword list of the pirate reference reel, whose per-technique before/after shots we read at 30 fps
(`market_research_and_intelligence/agency/12_reference_3d_reels.md`). "Tire Color Variation" in the note is read as
**tile** colour variation, the reel's own keyword (its roof shot).

**Status:** a checklist. It warns and never blocks, and it changes no bar in [PRODUCTION_GRADE.md](PRODUCTION_GRADE.md).
Costs below are expectations, **not measurements**, until a look test times them. Everything is written in our own
three.js code; nothing here needs an install.

## The fourteen

"Size of change" is what the analysts saw in the reference when the technique was switched on.

| # | Technique | In plain words | Size of change in the reference | Where it goes in our kitchen | It worked if | Watch for |
|---|---|---|---|---|---|---|
| T1 | Procedural texture | surface pattern made by code | plain walls became planked wood | wood grain, enamel speckle, wear | no flat fill on any surface over ~5% of the frame | noise mush; crawl under a moving camera |
| T2 | Tile colour variation | each tile or plank slightly different | flat roof became distinct tiles | wall tiles, floor, planks, jars | neighbours differ, and the wall still reads as one colour | a checkerboard; an obvious repeat |
| T3 | Peeling paint | a worn top layer showing what is under it | very large | window frame, old shelf, door | chips have an edge and sit where hands and water reach | even random spots; dirt on a hero's face |
| T4 | Interior mapping | a fake room behind flat glass, with parallax | orange stickers became lit rooms | windows across the street, oven, microwave, fridge | the inside shifts against the frame as the camera moves | nothing to gain in a locked shot |
| T5 | Displacement mapping | real relief that moves the surface | very large | tile and grout, towel, bread, counter edge | the silhouette or the shadow changes, not only the colour | heavy meshes; cracks at seams |
| T6 | Texture splatting | several materials blended by a mask | bare cliff became grass, moss and rock | grime by the stove, flour or crumbs, wet and dry counter | the blend follows a cause (heat, water, hands) | a soft blur between two materials |
| T7 | Alpha mask | cut-out edges on thin shapes | paddle leaves became feathery fronds | houseplant leaves, towel fringe, net curtain | gaps show the background, edges stay clean | sorting errors; shadows that ignore the holes |
| T8 | Decal projection | a print laid over a curved surface | worn skull on a billowing sail | stickers, jar labels, fridge note, dial marks | it follows the curve and takes the same light | stretching; flicker; any story text (rule 10) |
| T9 | Physically based rendering | plastic, steel, glaze and wood each reflect their own way | chest gained embossed, metallic coins | every material | criterion I5: three crops named blind | everything equally shiny |
| T10 | Soft shadows | sharp at the contact, softer further away | moderate, whole frame | every shot | the edge widens with distance; criterion I3 | acne; objects floating off their shadow |
| T11 | Caustics | light patterns thrown by glass or water | about 70% of its frame | moonlight through a glass, sink or kettle water | it lines up with the light and the object that makes it | a pattern with no source; pulling the eye off the face |
| T12 | Planar reflection | a mirrored scene in a flat surface | bottom 40% of its frame | wet counter, spill, polished floor, dark window | the hero's colour shows in the wet patch, blurred by roughness | a perfect mirror on wood; smears |
| T13 | Atmospheric scattering | air that takes light and colour with distance | the biggest change in the reel | haze in the moon shaft, night sky, dawn beat | the far wall is cooler and lower in contrast; criterion I4 | grey fog over everything |
| T14 | Emissive material | things that give off light | about 50% of its frame | clock, LED, fridge light, windows outside | nearby surfaces pick up its colour, digits stay readable | lamps blown out to flat white (the reel's fault) |

The same reel also used bioluminescent water, which has no place in this set.

## Which ones, when

1. **Every shot:** T1, T2, T9, T10, T13, T14. These are the base look.
2. **Once per set, built in:** T3, T5, T6, T7, T8. Hand-placed, with a reason to be there.
3. **When the shot calls for it:** T4 (a window or door and a moving camera), T11 (glass or water in the key light),
   T12 (something wet or polished).

A shot does not score by how many it uses. One strong effect that serves the beat beats fourteen that compete with
the face.

## How it fits the flow

1. **Shot plan:** name the group 2 and 3 techniques the shot uses, and why.
2. **Build order:** light and shadows, then shape (T5), then materials (T1, T2, T9), then wear and prints (T3, T6, T7,
   T8), then light effects (T11, T12, T14), then air and grade (T13). The biggest changes in both references came from
   light and air, so fix those before adding detail.
3. **Switch per technique:** each has an on/off flag in the renderer, so its cost is timed and a before/after can be made.
4. **Before/after:** same frame, one technique toggled. If a viewer at phone size cannot see the change, or the frame is
   worse with it, take it out.
5. **Judge:** the film-critic gets the finished frames and the list of techniques meant to be visible, and names any it
   cannot find.

None of these fixes motion. The pirate reel has all of them and almost nothing in it moves, so the motion bars in
PRODUCTION_GRADE §1.2 stay a separate test.
