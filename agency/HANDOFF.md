# agency: handoff after M3 (written 2026-11-21)

**Branch:** `agency`. Nothing is published or pushed. M3 is five commits, `d1e3e49` to `1cb0d57`, plus this docs commit.

## Where it stands

- **M0 to M3 are done.** ROADMAP Phase 8 has the evidence.
- **Run it:** `python agency/server/app.py` (launch config `agency`), then open http://127.0.0.1:8765/office.html.
  - If a stale dashboard holds 8765, stop only processes running `agency/server/app.py`. The preview tool moves to 8766
    while 8765 still has sockets closing; the Origin check follows whichever port the server actually bound.
- **What M3 added:**
  - **Cards** (`agency/roster/roster.json`): model ladder, tools, a permissions file, write scopes, skills and a flow.
    The Agent page draws the flow and opens each skill `.md` (only paths on the card are served).
  - **Task queue:** `POST /api/tasks`. It checks a loopback client, the Host, the Origin, a CSRF token that is new on
    each server start and is written into every page, and a JSON body under 8 KB. Only cards with `headless: true` can
    take tasks: today, only the Scout. There is a form on the Agent page and on the Office panel.
  - **Runner** (`agency/core/runner_claude.py`): the server starts `--drain` after each POST. One run is
    `claude -p --model haiku --output-format stream-json --verbose --settings agency/permissions/scout.json
    --setting-sources project --permission-prompts none --agent market-researcher --tools ... --session-id <run>`, with
    the task on stdin.
    - It records a `runs` row, `workspace/runs/<run>/{stream.jsonl, run.json, report.md}`, a `usage` row, and
      `runStart`/`runEnd` events.
    - The office turns `runStart` into the Director's delegation walk and `runEnd` into the hand-back.
  - **Guard** (`agency/core/guard.py`, a PreToolUse hook): fail-closed for headless runs. It allows the card's tools only,
    writes inside the card's globs, reads inside the repo and never `.env`, and no shell. Interactive sessions are unchanged.
  - **Usage** (`agency/core/usage.py`): a ledger of `~/.claude` JSONL, 5-hour blocks and limit-hit detection. A hit
    pauses the task (`paused-usage`, `resume_at`), never retries, and stops new runs. The task re-queues after the reset,
    and "Resume now" sits on the Office panel. The agent sleeps at its desk while paused.
- **Tests, no tokens:**
  - `python agency/tests/test_guard.py` (18 cases);
  - `python agency/tests/test_usage.py` (10 cases);
  - `python agency/core/runner_claude.py --drain --claude agency/tests/fake_claude.py` is a fake run. Add
    `FAKE_CLAUDE_MODE=limit` for a planted limit.
  - **A fake run takes any queued task**, so run it only when the queue is empty or holds only `source='test'` tasks.

## Added after M3 (2026-11-21, the user asked): the usage gate

- `usage.gate()` decides whether a background run may start. Real signals come first: a paused task, then a limit
  message in any session's log whose reset is still ahead. The estimate comes last: the current 5-hour window is at 80%
  of the learned level. Held tasks stay queued, nothing is retried, and the server's minute watch restarts the runner
  when the gate opens.
- Office usage box: "this window: X of ~46.2 units (N%), resets ~HH:MM (predicted)". `AGENCY_USAGE_LEVEL` overrides the
  learned level.
- Tests: `python agency/tests/test_gate.py` (10 cases).
- The restart comes from the Windows task `agency-runner` every 30 minutes (the server's one-minute watch is gone).

## UI pass (2026-11-21)

- **Navigation rule (the user): a few options in the top bar, many in a sidebar.** It lives in `A.sidebar` (the agent
  sidebar, a closed "Agents (8)" menu on a phone) and `A.placement` (decides top bar vs sidebar for a set), with the
  threshold `A.FEW = 6`. `?few=N` overrides it for a test, so both branches can be exercised.
- **Timed lists** (Office queue / who list / ticker, Home cards) render through `A.setHTML`, which re-renders only when
  the HTML changed. A list rebuilt every 4 s swallowed a "Resume now" click. Open: A15 (age text still changes the HTML).
- **UI tests:** launch config `agency-test` (port 8766, `--no-runner`) so a test can POST tasks without a real run.
- **Any test task must be drained at once with the fake claude** (`python agency/core/runner_claude.py --drain --claude
  agency/tests/fake_claude.py`): the scheduled `agency-runner` claims ANY queued task with real Claude (A14).
- Commits: `bd5b9f2` (launch config `agency-test`), `56e1068` (`usage.paused_until` takes gate's `now`, ERR-0032),
  `e62effb` (navigation, phone width, timed lists), `d7489c5` (Office fixes: Resume now, ticker wrap, labels in canvas).
- Open: A14-A17 (ROADMAP).

## Reel chain session (2026-11-21, from `agency/NEXT_SESSION_PROMPT.md`)

- **A14 fixed** (`fa1c1cd`): `db.claim_task` skips `source='test'` unless `--claude` names a fake. The `--scheduled`
  check logs skipped test tasks. `AGENCY_WORK` (tests only) moves the runner lock, log and runs folder.
  `agency/tests/test_claim.py` passes 18/18.
- **Not isolated yet:** `fake_claude.py` always writes `agency/workspace/fake_claude_last.json`. `run_task` makes the
  write-scope folders under the real workspace. `usage.scan` reads the real `~/.claude` transcripts into a test DB,
  so a real usage hold could fail a drain test.
- **The user's four answers are in ADR 0018:**
  - Look: render candidates and the user picks.
  - Voice: Piper for tests, VoiceStudio for finals. VoiceStudio's default voice is NON-COMMERCIAL; confirm before
    the first final.
  - Models: Haiku, then Sonnet, with Opus judges.
  - Reference reels: web research plus links the user gives.
- **A17 is still the user's:** restart the 8765 dashboard from the Desktop shortcut.
- **Step (a) is done** (`4b17ff6`): the analyst (haiku), writer (sonnet) and script-judge (opus) run headless.
  - New: `agency/permissions/writer.json` and `.claude/agents/writer.md`, with story and one-off modes.
  - `agency/tests/test_desks.py` passes 58/58. Every test in `agency/tests/` passes.
  - The writer writes only in `agency/workspace/agents/writer/`; the orchestrator moves its output on.
  - It has no shell, so it cannot run scriptcheck; the orchestrator must.
  - A judge's verdict reaches `runs/<id>/report.md` through the runner, not by the judge writing a file.
  - Open: A18 (the Sonnet floor is not enforced; final-judge still says "sonnet (floor)") and A19 (real
    `--agent writer` is unproven; tests are not fully isolated).
- **Step (b) is done (`570446d`):** `agency/core/orchestrator.py`.
  - **Start a chain:** `python agency/core/orchestrator.py start --mode oneoff --brief "..." [--link URL] [--test]`,
    then `decide <approval_id> approve|send-back|reject`, `show`, `list`.
  - **Stages:** scout, analyst (always skipped: ingest not wired), writer, scriptcheck, script-judge, approve-script.
    The chain then stops at `voice not built yet`.
  - **Gates:** two writer attempts, then the user decides. A missing verdict counts as FAIL.
  - **Folders:** `agency/workspace/chains/<id>/<NN>-<stage>/`.
  - **Judge floor:** a card's `floor` key steps only the judges from opus to sonnet when the gate warns (A18 fixed).
  - **Office:** it ignores `hook_event 'orchestrator'` events, which spawned a phantom Director. This is syntax-checked
    only. There is no chain view yet.
  - **Tests:** `test_orchestrator.py` passes 35/35. Open items are in A20 and A21.
- **The look candidates are rendered (`b52a296`).**
  - Code is in `agency/looks/`; media is in `agency/workspace/looks/` (`contact_sheet.png`, `A6`, `A3`, `B`, `C` stills
    and 3.5 s clips).
  - Measured wall time per frame at 1080x1920 on the CPU:
    - A6: 111 ms
    - A3: 126 ms
    - B: 209 ms, almost all of it the PNG encode
    - C: 46 ms
  - Faults seen in the frames:
    - A and C: the head floats above the neck, and the phone hand has no arm.
    - C: dither speckle on the face.
    - B: the lamp glow is a hard cream box.
  - A and C load three.js from a CDN (A22).
  - **The user rejected all three (2026-11-22): "All of them are bad ... all the animatiosn are horrible".** I had
    recommended C; that was wrong. Logged in `tools/autoreview/FEEDBACK.md`. No look is chosen; step (d) is blocked.
- **The reference (2026-11-22):** the user named one Instagram account. Three of its reels were ingested and read
  (`research/reels/s8bit-1..3/`, gitignored); the lessons are in
  `market_research_and_intelligence/agency/05_reference_account.md`.
  - No people: one object with a dot-eye face.
  - One readout slot as the spine.
  - A still or slow camera, with motion only on the cuts.
  - It is a paid competitor product that says it makes its reels with Claude.
- **Fifteen reference reels read (2026-11-22, the user asked for 10-15):** `research/reels/s8bit-1..15/`.
  - The findings are in `05_reference_account.md`, section "Fifteen reels":
    - a 360x640 art grid in every reel;
    - drawn on 1s with ambient motion and a static camera;
    - no narrator (music and sound effects only);
    - an animal or object hero, never a person;
    - top caption, centre hero, readout slot.
  - `tools/reelkit/style_measure.py` measures it all.
  - Next: our own style document (`style-doc` skill) that keeps the grammar but uses our own palette, font and
    subjects. Then two or three short test reels for the user to judge.
- **Next:** a new look direction from the user (agent-drawn characters keep failing). Step (c) does not depend on the
  look and can go ahead. Then step (c), the inbox page and a "Make one" form over `orchestrator.start_chain`
  and `decide`, then step (d), the Animator stage on the chosen look, then step (e), one real end-to-end chain.

## Known gaps (ROADMAP A5, A7-A13)

- **The live write block is unproven.** Haiku declined every planted out-of-scope write (ERR-0031). The guard's live
  block was shown on a Read instead.
- **Fail-open edge (A8):** the guard's timeout would let a call through. Every tool call now starts two Pythons (A9).
- **Resume (A11):** a resumed task starts a new session; `--resume` is not used.
- **Not built (A12):** the Task Scheduler entry (needs the user's yes), the official `rate_limits` capture, soft
  budgets, and the ladder's step down. Unattended runs need the dashboard server running.
- **Time zones (A10):** no `tzdata`, so limit times are read in local time.
- **Office:** interactive subagent runs still time out after 5 quiet minutes (A7, half fixed). The slump and
  carry-paper states are missing (A5).

## Next

1. **Ask the user first:**
   - ~~should the Task Scheduler entry be created?~~ First "not yet", then **approved the same day**: task
     `agency-runner`, every 30 minutes, skipped while a runner is active (`agency/scheduler/install_task.ps1`).
   - should `tzdata` be approved (A10)?
2. **M4:** chat, feedback, inbox, Telegram (`agency/ARCHITECTURE.md`). Chat can reuse the runner, with `--resume` on the
   agent's own session id.
3. **More headless desks.** Each needs `headless: true`, a permissions file and tools on its card, plus a planted-payload
   test for its scope.
   - Judges have a quality floor (sonnet), so their runs cost more than the Scout's.

## Rules that bite here

- **Rule 1:** no installs without approval. esbuild, `tzdata` and Kenney downloads all count.
- **Rule 4:** flag everything.
- **Coding goes to Sonnet subagents (the user, 2026-11-21).** The main session plans, briefs, checks and commits.
- **Rule 10:** code is public, stories are private. `agency/workspace` holds every run's task text and report and stays
  local.
- **Heredocs:** write files with the Write tool. A bash heredoc here turned an escaped `\n` inside Python into a real
  newline (2026-11-21).
- **The user is on Pro:** keep test runs on Haiku and tiny. A one-fetch Scout run costs ~25-28k tokens, mostly cache.
  Use the fake claude for plumbing.

## Look work, 2026-11-23 (read this first for the next look test)

- The user's notes, in order: v2 reels "way better" but pixels "too fine"; wants a 3D feel; look test 2 (`agency/workspace/looks2/`, L1-L4) "doesn't give that finished look", no depth, "shadows and light ... aren't there", the eyes "not equal" and drawn "in a very weird manner"; they like L2 and L3 and the hop motion ("looks alive"). Rows in `tools/autoreview/FEEDBACK.md`.
- Research: `market_research_and_intelligence/agency/06_pixel_look_research.md` (pixel size, 3D feel, craft, sound, measured survey), `07_reference_72hours.md` (hooks, vote endings), `08_pixel_accounts_A.md` and `_B.md` (six accounts the user named, 25 reels read by looking).
- **Measured art pixel sizes:** our v2 3 px; the six accounts 4 px (a 270x480 grid) in every pixel reel; viral YouTube verticals 6-9 px. So 4-6 px, not 3.
- **Light and shadow rules seen in every strong reel:** one key light; 3-4 hue-shifted tones per material; a thin rim on the lit edge; shadows are a darker, cooler version of the surface colour, never grey or black, and hard-edged; a dark outline only on outer silhouettes (coloured or none on organic shapes); depth by value and hue falling with distance and a dark foreground frame; the light itself can be the event (glow).
- **Faces:** none of the six accounts draws eyes (one sponsor mascot only). Our eye rules (identical mirrored eyes, a highlight pixel in the same place) are ours to set; check them by measurement.
- **Hooks:** frame 1 is already moving; a question or title by 0.1-0.3 s and one number by ~1 s; the subject big and centred (85-90% of frame width for cutaways); a counter as the spine; loop back to frame 1.
- **Sound:** CC0 packs and `agency/pixel/soundkit.py` (`8c1b73f`); `kettle_v2_newsound.mp4` awaits the user's ear. kenney.nl blocks scripted downloads (Impact Sounds and Music Jingles missing; the user can fetch them by browser).
- **Next (not started; the lit look test agent stopped with the old session and saved nothing):** look test 3 of the same 5 s kettle beach hop, 270x480 (4x) and 180x320 (6x), L2-style 2D and L3-style 3D, with the light/shadow rules above, world-locked ground textures in 3D (measure shimmer per camera step), a redrawn kettle, symmetric eyes, the squash on the contact frame, dust; `beach_hop_5s.wav` as its sound. Then the film-critic, with a face-symmetry and a light-direction check.

## Where it stands, 2026-11-24 (end of the long session; start here)

Read `agency/GOALS.md` first (the user's goal: 50k Instagram followers; milestones G1-G6, U1, Q1, P1).

- **Done and committed:** step (c) inbox; G2 `tools/ship/ready.py` + autoreview `--one-off` (`26fbf0f`); Q1 reel/task queue (`a6dafc1`, gaps in ROADMAP A28); research 05-10; CC0 sound packs + `agency/pixel/soundkit.py`; the seven writing skills in `agency/skills/ootto/`.
- **Look (G1):** ADR 0019, low-res three.js 3D rendered as pixel art, "pixel pokemon style". Latest render `agency/workspace/looks3/fix2/M3.mp4` (`404da29`). The critic passes the rendering approach but fails the face (small box eyes). **The user then rejected fix2's shading and the kettle's bottom** (screenshot `agency/workspace/looks3/user_notes/2026-11-24_shading_bottom.png`; FEEDBACK row): slab-like cel bands, a long pale streak, striped tubes, no base, the body sunk into the rock.
- **In flight when the session ended:** a Sonnet builder (a background agent of the old session) was doing fix3: a reusable face kit (big oval eyes, iris 60-70%, highlight on the key-light side, expressions by lids and brows), soft round shading (smooth normals, 3 tones, one round highlight, round ramps on spout and handle), a flat outlined base sitting on the rock with a contact shadow, a 25% smaller spout, then before/after crops of f150-200, then three profile pictures. **Check `agency/workspace/looks3/fix3/` and `agency/workspace/profile/` for what it finished; its code edits are in `agency/pixel/looks3/` and `agency/looks/` (fix2 copies in `_fix2/` if it made them).** If nothing is there, redo fix3 from this list. Then the film-critic, with a shading check (tone edges follow the form; no long streaks) and a base check (outlined bottom, support surface visible), before the user sees it.
- **Universe (U1):** the user chose pitch A. Private files: `films/universe/PITCHES.md`, `BIBLE.md` (7 cast, world rules, 6-phase countdown arc, 6 open endings, 10 running gags) and `EPISODES.md` (14 standalone episodes; the first three need the kettle plus at most the toaster). **Not judged yet:** run the `script-critic` on the bible and episodes 1-3.
- **The writer's doubts to put to the user:** placeholder names; the kettle's colour (now orange toy plastic, not copper); episodes 1-2 need the whole kitchen set (a one-time high build); the freeze-under-the-door-light gag needs a test render; the premise is close to the toys-come-alive idea (our additions: the calendar countdown, the freeze rule, the votes); votes mean reading comments daily; darker endings; episode 13 animates six characters; no evidence base for pixel-3D series growth.
- **Instagram:** profile draft in `films/universe/PROFILE.md` (handle check, name, bio). The user sets up the account. Posting route: in-app scheduler or Meta Business Suite (research 09); never browser automation.
- **The user's open asks:** the profile picture (after fix3); then G3, the first episode built, reviewed and packed with `ready.py`; then the chain making episodes from the queue.
- **Open faults:** ROADMAP A17, A22, A23, A26, A27, A28; the dashboard on 8765 runs old code until restarted; a stray test server may still hold port 8767 (A25).

## Where it stands, 2026-11-27 (start here)

**The user delegated the choices (2026-11-26):** "make the whole system make choices you see are good, find good story reels and then give it to me, make them as well". Make the calls and log each with its reason in private `films/universe/DECISIONS.md`; ask only for outward-facing things, costs, licences, or a result you are genuinely unsure is good enough. Never post; the user posts.

- **Look (G1) not met.** fix4 and fix5 rendered (`agency/workspace/looks3/fix4/`, `fix5/`; code `eebcacb`, `af89be3`). Film-critic r1 FAIL on fix4, **r2 FAIL on fix5** (verdicts condensed in `agency/workspace/looks3/fix5/review/CRITIC.md`; scratch extracts are gone with the old session). Fixed: face highlight, extra crescent and wedge, base (outline 0.977, sits on the rock), round spout joined, face kit, apex, rock seam, mouth gap. **Still failing:** the body reads as three flat vertical tone slices with a hard edge down the face (the light is from the side); three highlights (lid oval, knob, a body dot on the silhouette edge); pops at f91->92 (top edge 80 px) and f149->150; base over the rock's front at f98-100; sky checker dither. The user saw fix2 vs fix5 crops and the profile options on 2026-11-27 (sent by this session); no reply yet.
- **fix6, next (a Sonnet builder):** move the key light toward the camera (front three-quarter, from the upper left to match the kitchen's left moonlight per the style doc) so the face sits evenly in the lit tone and the light patch is a wrapped oval, not a vertical stripe; one shade crescent on the far side only; one body highlight inside the silhouette, upper left, off the face; drop the knob highlight or make the lid's the only one; smooth the f91->92 and f149->150 pops (measure the top edge and centre per step, not only the bottom); remove the sky checker dither. Add a check for ROADMAP A29 (a tone boundary inside the face box = fail). Render side by side with fix5 for the user. Then one film-critic round; if it passes, G1 is met by decision (DECISIONS row "The look (G1) is decided by the agency").
- **Profile picture:** the critic recommends **P3** (eyes 12.6 px at 110 px); remake it in the final look. P1's contact shadow is a black slab; P2 scowls.
- **Universe (U1):** script-critic r1 and r2 FAIL; every blocker decided and written in (`0396f53`); not re-judged (two-round limit). Eps 4-14 still first-draft (N20 list in EPISODES "Doubts"). Style doc `market_research_and_intelligence/styles/kitchen_night_3dpixel.md` (draft, unrendered).
- **G3, after fix6:** build ep 1 in the kitchen set (high one-time build: counter, base, the pad tray with the red tab, window, fridge, mug, asleep toaster and microwave; spit arc, seam steam, wet sagging page, tear rig) from the style doc's scene list; autoreview `--one-off`; film-critic (two rounds max); pack with `tools/ship/ready.py`; send it. A first set test should check the writer's flags: the red tab rising 1 px a night may not read; face sizes in camera A; night luma; butter yellow vs orange.
- **Not published:** nothing was pushed this session (commits on `agency` only).

## Where it stands, 2026-12-02 (start here)

- **The first reel candidate is packed:** `agency/ready/2026-12-02-ep01/` (`ep01_ig.mp4`, caption, first comment, cover, checklist). ig_check 17/17, one-off autoreview PASS. Film-critic r2 FAIL "close"; its blockers were fixed and measured in r3 but not re-judged. Sent to the user 2026-12-02. **Wait for the user's note; put it in `tools/autoreview/FEEDBACK.md` the same day.**
- **Open on ep 1:** sound unheard by anyone (58 lid tinks, whistle, music bed); shading shallow; wide-shot faces 13 px; a lull at 20-23 s; K-shot mug at x 258 (under the like column); the cover crop puts the kettle low.
- **Next:** episode 2 from `films/universe/EPISODES.md` with the same builder (`run_ep.py`, a new `films/universe/ep02/`), critic two rounds, ready.py. Update the style doc §10 (CC0 packs allowed) and the bible (handle on top, day-pad date glyph small). Episodes 4-14 still first-draft.
- **Look:** the beach test (fix2-fix6) is retired; the look is judged inside the episodes. Shading rule: ball shading from a front three-quarter key, no mask repaint (DECISIONS 2026-12-02).

## Where it stands, 2026-12-27 (evening): the 3D look test, start here

**Done and published** (`8c8739a84` on `code-only`): the look test scene as first judged (`cd87331`), `docs/TECHNIQUES_3D.md`, the regression set (`1b944d2`), the motion pack and warn-only M1/I1 checks (`b412803`), the queue test fix (`12f0048`). The hourly status task is off.

**Round 2 of fixes is in the code** (this commit). The list with its true state is `agency/workspace/look3d/review/CRITIC_r1.md`; frames in `r2_stills/`, `r2_seq/`, `preview_r2.mp4`. Preview r2: M1 0.45, worst 2 s window 0.49, luma 25/205, 0% clipped. Not re-judged by the critic.

**Next, in order:**
1. Fix what is left: **B5 (the toaster's front is a flat grey rectangle)**, B4 (dots on the pan rim and thin highlights), L1-L4, F2, F8. Test 16 samples against 32 on frames 72-74 before choosing a sample count (32 costs about 100 s a frame alone, 4 h or more for 150; 16 should about halve it). Then the film-critic on stills and preview, before the long render.
2. Machine quiet: the cost table (everything on, then each `--off` item, two repeats), then the full 150-frame render into a NEW folder (the renderer skips existing frames). Unmeasured estimate from the builder: 1.3 to 3.5 h; run it in the background, resumable, two shards.
3. Measure: `python tools/autoreview/gradechecks.py <mp4>` and `motionpack.py <mp4> --out <dir>`; side-by-sides with `research/reels/ref3d-*/f30`.
4. Film-critic, then fix and re-judge **until it passes** (the user, 2026-12-27; no round limit; bars are never lowered). The user reviews only after it passes. Grade it with `docs/PRODUCTION_GRADE.md`. A low flow number is not a win here: the frame is mostly still.
5. MEMORY, ROADMAP, CONTEXT; commit; publish; send the user the clip with its grade and every fault.

Then: the kitchen set in 3D and episode 1 rebuilt in the new look; the Animator stage. Judge upgrades 5 and later are open.

**Answered by the user, 2026-12-27:** `gh` approved, installed (2.108.0) and logged in; the kitchen series moves fully to 3D (ADR 0020); `v2_compare.py` deleted; the standard may be reworded or made stricter, never lowered. Claude CLI logged in again, valid to 2027-01-25 (use `claude.cmd` in Windows PowerShell: `claude` is a blocked .ps1 there); no headless job has been run since.
**Open build item:** `regression.py` line 191 should print the 2 s window value.

## Where it stands, 2026-12-27 (afternoon, round 3): start here

- **The renderer uses the GPU now** (ERR-0034): about 1 s a frame at 32 samples, 3.2-3.7 s at 64. Ignore every older time estimate above. Final settings: `node render_look3d.mjs --fps 60 --samples 64 --scale 1 --frames 0-299 --out <new folder>`, about 16-20 minutes, resumable.
- B5, B4, L1, L3, L4, F2 and F8 are fixed; the evidence is in MEMORY.md, "Look test, round 3".
- **Critic round 2: FAIL, close** (`agency/workspace/look3d/review/CRITIC_r2.md`). Two builders are fixing it: characters (`char.js`, `anim.js`) and set (the other files, plus `cameraPose` for framing).
- **Next:** check their crops enlarged; stills and a 60 fps preview into `r4/`; critic round 3; then the cost table on frozen code with nothing else running; the full render; `gradechecks.py`, `motionpack.py`; the critic again. The user reviews after a pass.
- Production grade also needs the blind A/B (build item 9), which does not exist yet.

## Where it stands, 2026-12-27 (evening): the look test passed the critic, start here

- The clip is `agency/workspace/look3d/final_r6/look3d_final.mp4`, Postable (critic r4, `look3d/review/CRITIC_r4_final.md`). **It is with the user for review; no note yet.** Their notes go into `tools/autoreview/FEEDBACK.md` the same day.
- Render: `node render_look3d.mjs --fps 60 --samples 128 --scale 1 --frames 0-299 --out <new folder>`, 32 minutes; 64 samples is about half and shows dots only in strong blur. Freeze a copy of the code first if anyone may edit it.
- **Next, after the user's yes:** the kitchen set in 3D and episode 1 rebuilt (ADR 0020), in a new session; then the Animator stage. Reuse `char.js`, `set.js`, `scene.js`, `post.js`. Budget render time per shot.
- To fix in the shared set first: the bottom fifth of the frame, the shadow edge on the lead's face, the plant's arcs, the split steam.
- For Production grade: the blind A/B harness (build item 9) and depth/ID telemetry (item 5).

## Where it stands, 2026-12-27 (evening, after the user's review): start here

The user approved the 3D style and rejected the kitchen story. **Do not build the kitchen set or episode 1.** The product is now
a space fiction series ([ADR 0021](../decisions/0021-space-series-replaces-the-kitchen-series.md)). Order: research, black hole
test shot (`agency/looks/space3d/`), competing pitches, an independent judge, **the user picks**, then script and build.

## 2026-12-27, night: usage limit reached. START HERE
User's notes today (all logged in tools/autoreview/FEEDBACK.md): soundtrack A is noisy, not clear or sharp; voices wanted (personalities, emotion, pacing, stops), matched
to the picture; the toy ring looks far worse than the first black hole; define targets with numbers before building; cut no corners; keep committing.
Private folder: agency/workspace/space_series/. Binding: ep1/SCRIPT.md (v2, 47.0 s), ep1/CRITIC_r2.md, ep1/cast/CRITIC_r1.md, ep1/wreath/TARGET.md.
Agents were still running when the limit hit; their work may be partial. Check the files, look at the frames, and trust nothing unverified:
- hole rebuilt on the ray-traced shader: agency/looks/ep3d/hole.js. It should stop after step 3 of the message (far view with toy grain) for director's notes
- characters round 2 + agency/looks/ep3d/acting.js: ten faults in cast/CRITIC_r1.md
- rough film: agency/looks/ep3d/animatic.*, film.js, ep1/animatic/shots.js. Show it to the user BEFORE any long render
- sets (sets.js), physics and contact effects (physics.js)
- sound A2: ep1/sound_a2/, ep1/ep1_sound_A2.m4a, ep1/ep1_effects_demo.m4a. Sound B: ep1/sound_b/, ep1/ep1_sound_B.m4a. Neither is judged by ear
- voice script: ep1/VOICE.md. Voice research: craft/reports 30-33. Any voice model needs the user's approval first
- target sheets: ep1/targets/ CONCEPTS, SHOTS, ASSETS. Season judge: result only in its report; plans in season/
Sound playbook done: market_research_and_intelligence/craft/playbooks/SOUND.md (draft; read CORRECTIONS_SOUND.md too). Its main advice: 5-7 hero sounds, not 62 hits;
one recorded layer per synthetic hero (downloads need approval).
Open user decisions: listen to A2 and B; voice route; auto-review check A2 (loudness range up to 5 LU) would fail a dynamic film like ep 1 (11.1), so ask before changing it;
new gates (flash, colour range, lock list, viewer test); season plan.
Code last published before today's evening commits: run tools/publish/publish_code.py after checking the builders' files.
