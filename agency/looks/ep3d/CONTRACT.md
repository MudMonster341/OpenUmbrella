# ep3d: shared contract (three.js, offline, deterministic in t)

Code here is public: roles only (`lead`, `suit`, `kid`, `tug`, `house`, `hole`, `wreath`), no character names, no caption text, no plot.
Story data (captions, shot table) lives in `agency/workspace/space_series/ep1/` and is loaded from there at render time.

- Units: the lead's head width = 1.0. Y up, characters face +Z, origin at the feet. Radians in code. ES modules, no new packages.
- three.js, headless Chrome on the GPU and frame accumulation: as in `agency/looks/look3d/` (read, never edit).
- Every part is `buildX(THREE, opts) -> { group, set(pose) }`. `set` is pure: the same pose gives the same result, no clocks, no unseeded random.

| File | Exports | `set(pose)` fields (all optional, neutral default) |
|---|---|---|
| `cast.js` | `buildLead`, `buildSuit` | `eyes: [{az, el, lid, shut, scale}, {...}]` (az 0 = front, slides all round; lid 0 = full circle, 1 = half-moon; shut 0-1), `squash`, `lean`, `yaw`, `headTilt`, `hands: [Vector3, Vector3]` in the character's own space (arms bend to reach), `hat: {on, tip}`, `dent` 0-1, `icing` 0-1. Suit also: `awake` 0-1 |
| `cast.js` | `buildKid` | `eyes` as above, `pot: {tip}` |
| `wreath.js` | `buildHole` | `tilt`, `cock: {dir, amount}`, `spin`, `dip`, `droop`, `glow`, `hop` (phase 0-1), `lift`, `gap: {angle, open}`, `still` 0-1, `crown` 0-1, `t` |
| `wreath.js` | `buildBed` | close bed of recognisable objects: `glow`, `part` 0-1 (shuffles aside), `hop`, `t` |
| `sets.js` | `buildCab`, `buildTug`, `buildHouse`, `buildTown`, `buildProps` | see the file header; anchors (seat, dash, side opening, lever, harpoon, window) exported as named `Object3D`s |
| `physics.js` | pure functions and seeded precomputed simulations | sampled by time: `sim.at(t)`, any order, same result every time |

**One graphics chip.** Before launching Chrome: `until mkdir agency/workspace/gpu.lock 2>/dev/null; do sleep 3; done`, and `rmdir` it after every
render, also on failure (`trap`). One render at a time, about a minute each. No draw call near 1 s.
