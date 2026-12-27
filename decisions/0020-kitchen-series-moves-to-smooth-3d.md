# 0020. The kitchen series moves to smooth 3D

**Date:** 2026-12-27. **Status:** accepted by the user ("yes" to moving the whole kitchen series to 3D). Supersedes
[0019](0019-one-off-look-is-3d-rendered-as-pixels.md) for this series.

**Context.** The pixel look never satisfied the user (shading, base, no depth). The user asked for "the 3d manner itself" and
sent two smooth 3D references. A look test of one shot exists (`agency/looks/look3d/`).

**Options.** Keep the pixel renderer; run both looks; move fully to smooth 3D.

**Decision.** Move fully: "lit toy diorama", smooth stylised 3D. The cast and the stories carry over. The pixel renderer stays
in the repo as legacy and gets no new work.

**Consequences.** Episode 1 has to be rebuilt; its pixel pack stays in the ready folder, not posted. Render time is the main
risk: the look test's estimate is 1.3 to 3.5 h for 5 s at 30 fps, so a 30 s episode could take most of a day unless that
falls. The look test had not passed the standard when this was decided.
