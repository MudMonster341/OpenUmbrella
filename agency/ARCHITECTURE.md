# agency/ architecture

**Status:** approved by the user 2026-11-19 (plan mode). Nothing built yet; M0 (borrow survey) in progress.


## Context

Reels take too long to make: the 3D story reels (reel-03) needed days of set building, lighting and critic rounds per part.
The user wants a new reel account: many niches, a pixel-art look with depth. To get there faster, the first thing to build is
a **small agency**: specialist agents, each with its own model, tools, skills, folder and workflow. They pick up work on their
own, keep running while the user is away, and send everything they can't decide to an inbox on a dashboard and to Telegram,
where the user can answer yes, delay or no. The dashboard shows the agency as an **isometric pixel office** where you can watch
the agents walk around and work. It also lets you chat with each agent one-to-one, give it feedback, and audit its skills,
its flow and every step it took.

**What the user decided (2026-11-19):**

- **Models:** each agent gets its own model. Opus is the director; the others use cheaper models where those are good enough.
  The keyless free LLMs (`tools/freellm`) join as extra agents.
- **Office:** isometric pixel office. Basic but done well: square rooms with cabins, and agents walking around.
- **Background running:** all four of these.
  - The office mirrors real Claude Code work as it happens.
  - Agents keep running while the user is away.
  - Agents learn from feedback.
  - Agents use our existing tools rather than new copies.
- **Usage:** the system has to cope with usage limits. When it nears a limit it either switches to a cheaper model or pauses
  and resumes on a trigger once usage is back.
- **Permissions:** each agent has its own folder, plus a shared folder with per-agent permissions.
- **Build vs borrow:** a Haiku research pass first, then the user decides.
- **Content:** many niches, driven by research, plus a **format library** that the user picks from and designs.
- **Pixel look for the reels:** researched first, then chosen by looking at frames.
- **Autonomy:** agents do everything they can. Final decisions, and anything they can't do, go to the user.
- **Where it runs:** `agency/` in this repo, on localhost. Everything project-local: agent and skill `.md` files and
  `CLAUDE.md` files all live inside the repo.

## Architecture

```
agency/
  CLAUDE.md                  agency-wide instructions every agent run reads (project-local)
  README.md  ARCHITECTURE.md
  roster/<agent>.yaml        card: role, model ladder, runner, skills, folder scopes, gates, desk, sprite
  roster/<agent>/LESSONS.md  approved lessons from feedback, appended to that agent's prompt
  permissions/<agent>.json   per-agent Claude Code settings (allow/deny rules), passed with --settings
  formats/<format>/          FORMAT.md + format.json = structure x look x voice x checks
  niches/<niche>.md          niche cards from research
  core/
    db.py                    SQLite (stdlib): tasks, runs, events, artifacts, approvals, usage, chats, feedback
    orchestrator.py          deterministic loop: pick ready task -> pick model -> launch -> record -> next stage
    usage.py                 usage ledger, limit detection, model ladder, pause/resume triggers
    runner_claude.py         headless `claude -p` per agent (model, --settings, stream-json, --resume for chat)
    runner_freellm.py        wraps tools/freellm/freellm.py
    guard.py                 PreToolUse hook: blocks any read/write outside the agent's allowed folders
    hooks/emit.py            Claude Code hook -> events (live mirror of interactive sessions)
    approvals.py telegram.py inbox + Telegram bot (inline buttons: Approve / Delay / Reject + note)
    learn.py                 feedback -> proposed lesson -> (approved) LESSONS.md, FEEDBACK.md row
  server/app.py              stdlib http.server: REST + Server-Sent Events /stream
  office/                    static HTML/JS: isometric office canvas + dashboard pages
  workspace/
    agents/<agent>/          each agent's own folder (only it writes here)
    shared/                  handoff folder: per-agent read/write set in the cards
    runs/<run-id>/           a run's outputs: research, script, renders, verdicts
```

- **The tree above is the target shape, not a promise to write every file by hand.** Each part is first looked for as
  good, secure open-source code (see "Borrow first" below). Our own code is only the glue, plus whatever has no good open
  version.
- **Stack preference:** Python and plain JS, to match our stack. A borrowed piece that brings a new runtime or package
  (Node, Bun, Vue, a pip package) is flagged and needs its own approval.
- **Project-local definitions:**
  - Agent definitions live in `.claude/agents/` and skills in `.claude/skills/`, inside the repo.
  - Agents use **only project skills**.
  - Some user-level content skills are useful (viral-hook-writer, reel-scripter, trend-spotter and the like). For each one
    we check its licence first, then either copy it into `.claude/skills/` (if allowed, recorded in REPO_REGISTRY) or
    write our own. Nothing an agent depends on lives in `~/.claude`.

### Borrow first: understand, then reuse, then tune (the user, 2026-11-19)

The user's direction: do not rebuild what a good open-source project already does. Find it, make sure it is secure, clone
it, understand it, copy the pieces we need into our project, and adapt them. Build from scratch only when nothing good
exists, or when we cannot understand the code well enough to trust it.

**For each component, in this order:**

1. **Find.** `market-researcher` (Haiku) lists the candidates and reports for each one:
   - licence and licence class
   - stars, last push, commit count
   - stack and dependencies
   - whether it needs a paid key
   - whether it runs on Windows
2. **Approve.** The user approves **each specific repo** before it is cloned (rule 1). Each verdict, approved or rejected,
   goes in `docs/REPO_REGISTRY.md`.
3. **Clone.** Into `external_tools/agency/<repo>/`, which is gitignored and never edited in place.
4. **Security pass, before running anything:**
   - read every dependency manifest and install script (postinstall hooks);
   - grep for outbound network calls and telemetry;
   - read how it handles hooks and shell commands;
   - read open security issues.
   - Nothing gets `npm install` or `pip install` until this pass is clean and the user has agreed.
5. **Understand.** An Explore agent reads the repo and writes `agency/borrowed/<repo>/UNDERSTANDING.md`. It covers the
   architecture, the exact files we want, what they depend on, and what we would change. **If we cannot explain a piece,
   we do not copy it. We write that piece ourselves.**
6. **Copy in.**
   - Copy only the needed files into `agency/`, keeping each file's licence header.
   - Add an entry to `agency/THIRD_PARTY.md`: source URL, commit hash, licence, which files, and what we changed.
   - `external_tools/` stays a pristine reference copy, so upstream fixes can be diffed later.
7. **Tune.** Adapt the copied code to our needs: the roster, usage ladder, permissions, Telegram, formats and pixel style.

**Licence rule for copying.** This repo is public, so copied code has to fit:

- **Permissive (MIT, Apache-2.0, BSD):** copy freely, with attribution.
- **GPL:** copying it would make `agency/` GPL. That is flagged, and it needs a yes.
- **AGPL, non-commercial, or unlicensed:** never copied. We may read them for ideas only.

**Candidates to check, by component.** These names are from memory and are **unverified**. M0 confirms or replaces each.

| Component | Candidates | Why |
|---|---|---|
| Pixel office | a "Pixel Agents" VS Code extension (Claude Code agents as pixel characters in an office), a16z AI Town | Close to exactly what the user described. It reads Claude Code's own session logs |
| Live mirror + event bus | `claude-code-hooks-multi-agent-observability` (hooks -> SQLite -> live web dashboard) | Our M1 almost as is |
| Usage ledger + limit prediction | `ccusage` (reads Claude Code's local usage logs), Claude Code Usage Monitor (burn rate, reset prediction) | Better than our own token estimate |
| Web chat with sessions, task board | Claude Code web UIs (e.g. claudecodeui), vibe-kanban, Crystal | 1-to-1 chat, kanban, session resume |
| Telegram approvals | Claude Code <-> Telegram bridges | Inline-button approvals |
| Isometric rendering | PixiJS or Phaser (one vendored .js file), CC0 sprite packs (Kenney isometric) | Walking, layering, sprite animation |
| Agency patterns (ideas only) | ChatDev, MetaGPT, CrewAI | Their role and workflow designs. Their runtimes need paid API keys, so we take patterns, not code |

### How agents run, and why it stays zero-key

- **Unattended runs:**
  - `orchestrator.py` calls the `claude` CLI headless on the user's **existing Claude subscription**. It does not use the
    Agent SDK, so no API key is involved.
  - Each call sets `--model` (from the card's ladder), `--settings agency/permissions/<agent>.json` and
    `--output-format stream-json`.
  - The stream turns into office events and usage rows.
- **Interactive runs:** when we work in a Claude Code session, a hook calls `hooks/emit.py`. That lights up the matching
  desk; for example, `market-researcher` starting makes the Scout walk to its desk. This is the live mirror.
- **Free-LLM interns:** these go through `tools/freellm`. Their prompts leave the machine, and the existing privacy rules
  still apply: no providers that log prompts, and no unpublished story sent without telling the user.
- **Schedule:** Windows Task Scheduler runs `orchestrator.py --tick` every few minutes, on localhost, while the PC is on.

### Usage limits: degrade, pause, resume

`usage.py` keeps a ledger and decides what happens before each launch:

1. **Ledger.**
   - Each run records its model, tokens and duration from stream-json's `result` usage fields.
   - The dashboard shows usage per agent, per model, today and over the rolling 5-hour window.
   - The user can set soft budgets per window.
2. **Model ladder per card.** Each card lists the models an agent may use, in order:
   - Writer: `opus -> sonnet -> haiku -> freellm (drafts only)`
   - Scout: `haiku -> freellm`
   - Director: `opus -> sonnet`
   - **Judges** (`script-critic`, `film-critic`) have a **quality floor**. They never drop below their floor model: they
     pause instead, because a cheap judge waves bad work through (rule 7).
3. **Near the soft budget:**
   - New tasks start on the next rung down.
   - Low-priority work, such as overnight trend scans, is deferred.
4. **Hard limit hit:**
   - Detection: the CLI's usage-limit error or exit, parsed for the reset time.
   - The run stops cleanly with its partial output saved.
   - The task becomes `paused-usage` with `resume_at` set to the reset time.
   - The inbox and Telegram get a single line: "paused, resumes at 14:00".
   - No retry loop.
5. **Resume trigger.**
   - Every tick checks `resume_at` and re-queues paused tasks once the reset has passed.
   - The user can also press "Resume now" (or `/resume` on Telegram) when they know usage is back.
   - The session resumes with `--resume <session-id>`, so it does not start over.
6. **Not verifiable:** Claude Code does not expose the remaining quota. The budget is an **estimate** from our ledger, and
   the limit error is the real signal. The dashboard says so.

### Folders and permissions (per agent)

- **Own folder:** each agent may write only to `workspace/agents/<agent>/` and to the run folders it is assigned.
- **Shared folder:** `workspace/shared/` has per-agent read/write lists in each card. Some examples:
  - The Scout writes research.
  - The Writer reads research and writes scripts.
  - The judges read only and write verdicts.
- **Enforced twice:**
  - The permission rules in `permissions/<agent>.json` (Read/Edit/Write path patterns, allowed tools; WebFetch only for the
    Scout).
  - `guard.py`, a PreToolUse hook that blocks any file path or Bash command outside the agent's scope. Bash is not
    path-scoped by permission rules alone, which is why the second layer exists.
- `bypassPermissions` is never used.
- **Repo code:** no agent edits repo code (`engine/`, `tools/`). If a change is needed, that becomes an inbox item.

### The roster: existing agents and tools reused, nothing duplicated

| Desk | Default model ladder | Built from | Tools / skills | Output |
|---|---|---|---|---|
| **Director** | opus -> sonnet | new `director.md` | plans a run (niche x format -> tasks), decides what needs the user | task graph, inbox items |
| **Scout** (market research) | haiku -> freellm | `market-researcher`, `reel-analyst` | WebSearch/Fetch (read-only), `tools/reelkit`, trend/competitor skills | niche cards, format cards, trend briefs |
| **Writer** (ideas, hooks, script) | sonnet -> haiku -> freellm | new `writer.md` | hook/script skills, STORY_TEMPLATE, `scriptcheck` | hooks, script json |
| **Script judge** | opus (floor: sonnet) | `script-critic` | `scriptcheck`, `freellm/script_opinion.py` (an opinion, never a gate) | verdict + numbered failures |
| **Animator** | sonnet -> opus | new `animator.md` | `engine/onecam`, `tools/ship`, `reelkit/align.py`, voice tools | draft render |
| **Final judge** | opus (floor: sonnet) | `film-critic` | `tools/autoreview`, `ship/ig_check.py` | verdict, `_ig.mp4` |
| **Interns** x2 | free LLMs | `tools/freellm` | bulk hooks, titles, captions, tagging | drafts for the Writer |
| **You** | - | - | inbox, Telegram, chat | approvals, notes |

The builder never grades its own work, and judges change nothing.

### A run, end to end

1. Brief (niche x format).
2. The Scout researches.
3. The Writer writes hooks and a script.
4. `scriptcheck` and the Script judge review it, for at most two rounds.
5. **The user approves the script.**
6. Voice.
7. The Animator builds the scenes.
8. Render.
9. `autoreview` and the Final judge review the render.
10. **The user approves posting.**

Each stage is a task in one of these states: `queued`, `running`, `needs-you`, `paused-usage`, `done` or `failed`.

**Always sent to the user:**

- final creative picks
- posting anything in public (agents never post)
- any install (rule 1)
- any failure after retries

## The dashboard (localhost, quality matters)

| Page | What it does |
|---|---|
| **Home** | The things you see first: **Stories, reels and formats**. Latest scripts and stories (readable in full), reels with an in-page player, formats in use. Also the inbox ("needs you"), today's usage, and a small live office view |
| **Office** | The isometric room, full screen. Click an agent to open its page |
| **Agent page** | **1-to-1 chat** (described below this table), its card (model ladder, folders, permissions), **skills** (each `.md` readable), **flow diagram** (its stages, gates and handoffs), run history, LESSONS.md, a **feedback box** |
| **Run audit** | One run's timeline: every step, tool call (input/output), file written, model, tokens, time, verdict, and every handoff. Exportable |
| **Formats / Niches** | The library. Edit the fields of a format, approve drafts from the Scout, press **"Make one"** to queue a run |
| **Inbox** | Approve / Delay (1h, tonight, 24h) / Reject + note. The same items go to Telegram |

- **Chat:** runs `claude -p --resume` on that agent's own session, using its card and permissions, or `freellm` for an
  intern. Each reply shows how much usage it cost.
- **Feedback** goes to `learn.py`:
  - It becomes a **proposed lesson** for that agent.
  - The user's own feedback counts as approval.
  - A lesson the system derives from a judge verdict waits for the user's yes before it enters LESSONS.md. That keeps to the
    "no unapproved rules in files" rule.
  - Measurable notes also become a row in `tools/autoreview/FEEDBACK.md`.

**About "private" (rule 10), in plain words:** the GitHub repo is public. Stories, scripts, reels, niches and formats are
fully visible on **your** dashboard; they are just never uploaded to GitHub. `agency/workspace/`, `niches/` and generated
formats go in `tools/publish/private_paths.txt`, and only the agency's code is published. New story names go in
`story_markers.txt` as usual.

## The office: what it needs and where the art comes from

- **Layout:**
  - A square tile grid.
  - One open room with **a cabin per agent**: walls, a door, a desk, a chair, a monitor.
  - Your desk with the inbox tray.
  - A meeting table for handoffs and a whiteboard showing the current run.
  - A coffee corner where idle agents wander, and plants.
  - Agents walk between them on A* paths over the grid.
- **Animations per character:**
  - idle (breathing)
  - walk, in 4 isometric directions x 4 frames
  - sit
  - type
  - read
  - carry paper (handoff)
  - think (bubble)
  - celebrate (done)
  - slump with a smoke puff (failed)
  - sleep "zzz" (`paused-usage`)
  - wave (`needs-you`)
- **Event -> behaviour:**

  | Event | What the agent does |
  |---|---|
  | `start` | walks to its cabin, sits |
  | tool call | types, with a bubble naming the tool |
  | handoff | carries paper to the next cabin or the meeting table |
  | idle | goes to coffee |
  | `needs-you` | walks to your desk and waves; a red badge appears |

- **Art sources, in order of preference:**
  1. **Drawn procedurally in our own code** (recommended default). The canvas draws the characters (a head, a body, colour
     per agent) and the furniture from pixel rules. It is ours, so there is no licence question, and it is easy to recolour
     per agent.
  2. **CC0 asset packs:** for example Kenney's isometric packs, or the CC0 sections of OpenGameArt. They need the user's
     approval and a registry row. Watch out: the popular LPC character sprites are **CC-BY-SA / GPL**, not CC0, and need
     attribution.
  3. **AI-generated sprites:** not used. The rights are unclear, and so is per-frame consistency.

  M0 research confirms options 1 and 2, with a licence and a frame count for each.

## Milestones, in order, each with the evidence that closes it

0. **Housekeeping, then the borrow survey (steps 1-2 of "Borrow first").**
   - Catch up the stale MEMORY/CONTEXT (the hook flagged it).
   - `market-researcher` (Haiku) does one bounded lookup per component in the candidates table, plus:
     - (b) pixel art with depth on a no-GPU machine (3D rendered low-res with a palette, 2D parallax, voxel);
     - (c) CC0 isometric office and character sprite sources;
     - (d) the licences of the user-level content skills we would copy.
   - The main session spot-checks the reports, then presents one approval sheet: per repo, the licence, cost, stack,
     security notes, what we would take, and the reason not to.
   - *Evidence:* the registry rows, and the user's per-repo approvals.
0b. **Clone, security pass, understand (steps 3-5).**
   - For each approved repo: clone it, run the security pass, write its UNDERSTANDING.md.
   - Then a per-component verdict: **copy pieces / use as is / write ours**.
   - **ADR 0017** records the agency architecture and these verdicts.
   - *Evidence:* the UNDERSTANDING.md files and the ADR.

**From M1 on, "build" means copy in the approved pieces, then integrate and tune.** Only the parts M0b marked "write ours"
are written by hand.
1. **Bus, live mirror and the first dashboard pages.**
   - What gets built: `db.py`, `server/app.py`, `hooks/emit.py`, `guard.py`, hook entries, and the Home, Run audit and
     Agent pages (read-only).
   - *Evidence:* run `market-researcher` in a session and watch its start, tools and stop live in the browser pane; then
     check its run audit.
2. **The isometric office** on the same stream: rooms, cabins, A* walking, and the animation set above.
   - *Evidence:* a screenshot and a short GIF of agents walking and working on a real run.
3. **Headless orchestrator, roster and usage.**
   - What gets built: cards, permissions files, `runner_claude.py`, `runner_freellm.py`, `usage.py` (ladder, pause,
     resume), and the Task Scheduler entry.
   - First real job: the pixel-look and niche scan.
   - *Evidence:*
     - a run finishes with **no session open** and leaves its report in `workspace/`;
     - a planted usage-limit error pauses a task, and the task resumes at `resume_at`;
     - `guard.py` blocks a planted write outside the Scout's folder.
4. **Chat, feedback, inbox and Telegram.**
   - What gets built: 1-to-1 chat, the feedback -> lesson flow, the approvals table, `telegram.py`.
   - Setup: the user creates the bot with BotFather and puts the token in `.env`. The agent never creates it.
   - *Evidence:*
     - a chat reply from the Scout appears in its own session;
     - a note shows up in that agent's next prompt;
     - a yes from the phone resumes a task.
5. **Formats and the full pipeline.**
   - What gets built: the format library, the Formats page, the first pixel format (from M0's look decision), and the
     Writer -> Animator -> judges chain.
   - *Evidence:* a draft render plus both judges' verdicts, started by one "Make one" click, with the user looking at the
     frames.
6. **The learning loop closed.**
   - *Evidence:* a lesson from run N changes the behaviour or the check in run N+1, and is shown in the audit.

## Risks still open

- **Telegram:** the token is a free key that belongs to the user. Messages pass through Telegram's servers, so they carry
  summaries and localhost links, not full unpublished stories, unless the user opts in.
- **The PC must be on** for scheduled runs (localhost was confirmed).
- **Scope creep:** the office stays as one room with cabins and the animation set until M5 has produced a reel.
- **Not yet verified on this machine:**
  - the hook payload fields (`subagent_type` inside the Agent tool input);
  - the `claude -p` flags on the installed version (`--settings`, `--resume`, the stream-json usage fields);
  - the wording of the usage-limit error.

  Each is checked in M1 or M3 before anything relies on it.

- **Borrowed code:**
  - Popular repos are still not automatically safe: hook handlers run shell commands, and web UIs open local ports. The
    security pass reads the code itself, not just the star count.
  - Upstream projects move fast, so we pin the commit we copied from.
  - A borrowed piece may pull in a stack we don't use (Bun, Vue). If so, it is flagged at approval, with the option to
    port just the logic.

## Files touched outside `agency/`

- `external_tools/agency/`: clones of the approved repos. Gitignored, never edited.
- `agency/THIRD_PARTY.md`, `agency/borrowed/<repo>/UNDERSTANDING.md`.

- `.claude/settings.json`: the mirror and guard hooks.
- `.claude/agents/`: new `director.md`, `writer.md`, `animator.md`. The existing four are reused as they are.
- `.claude/skills/`: only skills whose licence allows copying.
- `tools/publish/private_paths.txt`.
- `docs/REPO_REGISTRY.md`, `decisions/0017-agency-architecture.md`, `ROADMAP.md`, `CONTEXT.md`, `MEMORY.md`.

## Verification

- **M1:** `python agency/server/app.py`, with a `.claude/launch.json` entry so it opens in the browser pane. Run a
  `market-researcher` task, then read the events on the page and in `agency.db`.
- **M3:**
  - close all sessions and trigger `orchestrator.py --tick`, then confirm the report file, the run row and the usage row;
  - run the planted-limit and planted-out-of-scope tests.
- **M4:** send a test approval, answer it on the phone, and confirm the task moves from `needs-you` to `queued`.
- **M5:** the `ship.py` output and both verdicts are in the run folder, and the user looks at the frames. A green check is
  not a good reel.
