# 0017 — The agency: a local agent studio, built by borrowing first

**Date:** 2026-11-20
**Status:** **Accepted** (architecture approved by the user in plan mode, 2026-11-19).
**Office projection decided 2026-11-20:** the user chose **top-down first** (see below).
**Relates to:** `agency/ARCHITECTURE.md`; ADR 0002 (zero-key) and ADR 0003 (approval gate); CLAUDE.md rules 1, 7 and 10;
REPO_REGISTRY §14.

## Context

The 3D story reels take days per part. The user wants a new reel account: many niches, a pixel look with depth. First,
though, they want a **local agent studio**:
- specialist agents, each with its own model, folder, permissions and skills;
- a live **pixel office** where you can see who is doing what;
- chat, feedback and an audit trail;
- an inbox and Telegram approvals;
- unattended runs that survive usage limits.

The user's direction:
> "see what can be taken from open source systems and we dont need to create it again ... clone and then copy the pieces
> of code we need, into our project and then build upon it ... understand first then we use ... if you dont understand,
> build it from scratch."

## Decisions

| Question | Options | Chosen | Cost / consequence |
|---|---|---|---|
| What runs the agents | (a) Agent SDK + API key; (b) the `claude` CLI on the user's subscription; (c) free LLMs only | **(b)**, with free LLMs as extra "interns" | **Zero key.** CLI 2.1.329 installed on the claude.ai **Pro** login. Pro has the tightest limits, and a trivial headless call carries ~44k cached input tokens. The docs do not state outright that personal scripted use is allowed; our reading is yes |
| Build or borrow | (a) write it all; (b) borrow whole apps; (c) copy understood pieces and tune them | **(c)** | Four MIT repos cloned at pinned commits. Every copied file is attributed in `agency/THIRD_PARTY.md`. AGPL, unlicensed and non-commercial code is never copied |
| Backend | (a) pixel-agents' Fastify server; (b) Python stdlib (SQLite + http.server + SSE) | **(b)** | Matches `tools/`; no Node server. The hook mapping (~170 lines) and the hook script (~30) are ported from pixel-agents to Python |
| Office engine | (a) write a canvas office from scratch; (b) copy pixel-agents' engine (~4k TS lines) | **(b)** | One esbuild bundle step (a dev dependency; needs approval). Its React UI, terminals, PTY launchers and `--dangerously-skip-permissions` path are **not** copied |
| Usage tracking | (a) our own estimate; (b) port the JSONL ledger, blocks and limit detection from ccusage / Usage-Monitor / claude-usage, plus the official statusline `rate_limits` | **(b)** | No tool knows the real Pro limit, so we measure it ourselves. The statusline number exists only in interactive sessions; unattended runs rely on the estimate plus limit-hit detection. Usage-Monitor's undocumented OAuth endpoint is excluded |
| Hooks | (a) user-level `~/.claude/settings.json` (as pixel-agents does); (b) the project's `.claude/settings.json` | **(b)** | Everything stays project-local, as the user asked |

## The office projection: decided 2026-11-20, top-down first

The user answered "Top-down first". The copied pixel-agents engine is used in its own 3/4 top-down view, with cabins built
from its walls and furniture. Isometric is a later upgrade, and is not scheduled. The two options as they were put to the
user:

The user chose an **isometric** office. pixel-agents is a **top-down 3/4 view**, and its world-to-screen maths is inlined
throughout. Isometric means a new renderer, new hit-testing and new art. Only the state machine, pathfinding and seats carry
over.

- **(1) Top-down first.** The copied engine works almost as is. It already Y-sorts for depth and has walls and furniture, so
  cabins are feasible. Isometric becomes a later upgrade.
- **(2) Isometric now.** We copy the logic and write a new projection and renderer. The art then has to be drawn
  procedurally, because no CC0 isometric character set with walk cycles was found.

## Consequences

- `agency/borrowed/<repo>/UNDERSTANDING.md` is required before anything from that repo is copied.
- **pixel-agents' art has no clear licence.** The README only says "based on" Metro City (reported CC0); the furniture,
  tiles, font and pets have no stated licence. Its `public/assets/**` is not copied until each source is checked. Until
  then, the office uses our own procedural art.
- Not approved this round: claude-office, and the Telegram repos (tg-claude-bot, Claude-to-IM-skill). Telegram will need
  one of them or our own.


## Amendment, 2026-11-20 (M2): no esbuild; no pixel-agents art

- **Bundling:**
  - The options: (a) esbuild as a dev dependency, which needs approval; (b) Node's own `stripTypeScriptTypes`.
  - **Chosen: (b).** All 41 copied engine files are erasable TypeScript: no enums, no namespaces, no parameter
    properties. Browsers load the stripped ES modules directly, and line numbers are kept.
  - The cost: the API is experimental (ROADMAP A4).
- **Art:**
  - A Haiku licence check found no licence stated for pixel-agents' furniture, floors, walls, pets or font. Issue #355
    asks and has no answer.
  - **All office art is ours, drawn in code** (`agency/office/static/office/art.js`).
  - Kenney's packs (CC0, checked 2026-11-20) are a candidate if the user wants richer art. Downloading one needs approval.


## Amendment, 2026-11-21 (M3): how headless runs are started and fenced

| Question | Options | Chosen | Cost / consequence |
|---|---|---|---|
| Who starts a queued task | (a) a Windows Task Scheduler tick; (b) the dashboard server starts `runner_claude.py --drain` after a POST, plus a 60 s resume watch | **(b)** for M3 | No system change. Nothing runs while the server is down. The scheduler entry is persistent system configuration, so it needs the user's yes (ROADMAP A12) |
| Which settings a headless run sees | (a) all sources; (b) `--setting-sources project` plus the card's `--settings` file | **(b)** | User- and local-level allow rules and plugins cannot leak in. The project hooks still fire. About 25k tokens a run, against ~44k measured with everything loaded |
| What a headless run may do without asking | (a) the default mode; (b) `defaultMode: dontAsk`, `disableBypassPermissionsMode: disable`, `--permission-prompts none` | **(b)** | Anything not allowed is denied, never prompted. The runner refuses to build a command or use a settings file that allows a bypass |
| How the run knows it is the Scout | (a) `--agent` only; (b) `--agent` plus environment tags read by the hooks | **(b)** | Verified on CLI 2.1.329: with `--agent`, hook payloads carry `agent_type`. The tags add the run id and the task id, and tell `guard.py` to fail closed |
| Process hygiene | - | the runner calls `claude.exe` directly, not npm's `claude.cmd`, and sends the task text on stdin | Dashboard text never reaches `cmd.exe`. The desktop app's ~30 `CLAUDE*`/`ANTHROPIC*` variables (proxy URL, tokens) are stripped, so a run uses the CLI's own Pro login (`apiKeySource: none`) |
| Limit detection | (a) ccusage's `Claude AI usage limit reached` + epoch form; (b) also the wording this CLI really writes | **(b)** | Read from this machine's own logs: "You've hit your 5-hour limit · resets 6pm (Asia/Dubai)" and the weekly, session and monthly-spend variants. Only API-error messages, error results and stderr are read, so a report about limits cannot pause a run |

