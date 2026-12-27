# Next session prompt (written 2026-12-27; paste everything below the line)

---

Continue marketing_video_flow. Start by reading `CLAUDE.md`, then `CONTEXT.md` "Where it stands, 2026-12-27", `tail -n 60 MEMORY.md`, and these four documents: `market_research_and_intelligence/agency/12_reference_3d_reels.md` (the two 3D reference reels, read at 30 fps, and the proposed "lit toy diorama" style), `market_research_and_intelligence/agency/11_render_concepts.md` (the twelve render techniques and the audit of our kitchen renderer), and `docs/PRODUCTION_GRADE.md` (**adopted 2026-12-27**: grades F/Draft/Postable/Production; new checks warn until proven, then block).

**Where we are:** the user moved us to **full smooth 3D, not pixel art** ("we will be doing it the 3d manner itself"). The pixel kitchen renderer is legacy. Episode 1 in the pixel look sits in `agency/ready/2026-12-02-ep01/` with no user note. The story universe (bible and 14 episodes) is private in `films/universe/`; engine code names characters by role only.

**How the user wants us to work:** one task at a time. Finish it, verify it, commit it, publish it with `python tools/publish/publish_code.py`, report the commit and publish ids, then start the next. Code goes to Sonnet subagents; the main session briefs, checks and commits. Research goes to Haiku agents. Subagents cannot write report files (the harness refuses), so save their reports yourself. Flag every problem. Keep the session short and hand off before about 250k tokens.

**Task 1, now: the 3D look test.** A session called "3D look test" was started on this and stopped by the user before it finished. Check `agency/workspace/look3d/` and `git status` for anything it left before starting over.
1. Write a new three.js scene of one kitchen shot in the "lit toy diorama" style, with no pixel quantisation. The shot: the lead kettle on its base on the counter at night, window moonlight, the toaster asleep, a mug. It needs:
   - smooth bevelled toy geometry;
   - one moonlight key with soft multi-sample cast shadows (the kettle receives shadows too);
   - a cool fill, AO and contact shadows;
   - noise-driven variation on wood, tile and steel;
   - PBR roughness that tells plastic, steel and wood apart;
   - bloom on the clock and LED, light haze, filmic tone mapping, and a grade we own.
2. Animate 5 s at 30 fps: an eased push-in (never constant speed), a breathing idle, one hop with anticipation, squash and stretch and follow-through, and steam as secondary motion. Use three.js built-ins only and install nothing (rule 1). Scenes load three.js from a CDN (ROADMAP A22).
3. Render offline in headless Chrome, the way `agency/looks/kitchen/render_kitchen.mjs` does, to `agency/workspace/look3d/`. Record the render time per frame and what each effect costs.
4. Judge it against `docs/PRODUCTION_GRADE.md`:
   - tone range p2/p98 (references 17-36 / 215-233; our past 3D renders clip at 248-249);
   - flow acceleration p95 (references 0.60-1.02; ours 1.44-1.60);
   - a 30 fps motion strip;
   - side-by-side frames against `research/reels/ref3d-*` (gitignored) at the same moment type;
   - then the `film-critic`, two rounds at most.
5. Commit, publish, and write MEMORY, ROADMAP rows with evidence, and CONTEXT. Send the clip to the user with every fault named and its grade.

**Then, in order (one task each):**
- judge upgrades from `docs/PRODUCTION_GRADE.md` §4: the user-note regression set, the motion pack, the choppiness check (warn only);
- the kitchen set in 3D and episode 1 rebuilt in the new look;
- the Animator stage in the agency chain.

**Small fixes found 2026-12-27, to batch into one Sonnet task:**
- `agency/tests/test_queue_api.py` line ~148 hard-codes a "future" date that has now passed; use its `iso()` helper.
- `agency/pixel/kitchen/v2_compare.py` is an untracked leftover from the stopped pixel builder; ask the user before deleting it.

**Open questions for the user (ask, do not assume):**
- install the GitHub CLI `gh` (MIT, official, free) so pull requests can be made from `code-only` into `main`?
- move the kitchen universe fully to 3D?
- refresh the Claude CLI login: `claude auth status` lists an expiry of 2026-12-07, and the `agency-runner` task logged nothing between 2026-12-10 and 2026-12-27.
