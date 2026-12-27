# pixel-agents: what we take for the office (2026-11-20)

- **Source:** pixel-agents-hq/pixel-agents, MIT (Copyright 2026 Pablo De Lucca), commit `4dd14d61`, in
  `external_tools/agency/pixel-agents/`.
- **How it was read:** an Explore agent read the repo. The main session spot-checked these claims against the source (✔):
  - `TILE_SIZE = 16`
  - the `idle / walk / type` states
  - `--dangerously-skip-permissions` passed when `bypassPermissions` is set (`server/src/providers/hook/claude/claude.ts:132`)
  - the 127.0.0.1 default bind
  - the statusline usage bridge

## The short version

- **The office engine copies cleanly without React:** grid, pathfinding, character state machine, sprite cache, Canvas 2D
  drawing and game loop. It needs one esbuild bundle, because the code is TypeScript with JSON imports.
- **The server is Node/Fastify, so we don't copy it.** Our backend stays Python stdlib. We port two small pieces to Python:
  - the hook-event mapping (`claude.ts:31-77, 153-279`, ~170 lines)
  - the hook script (`hooks/claude-hook.ts`: stdin JSON -> POST, ~30 lines)
- **It is top-down (3/4 view), not isometric.** World-to-screen maths is inlined across the drawing code (16 uses in
  `renderer.ts`, 19 in `officeState.ts`, 7 in hit-testing), and all the art faces the front. **Isometric means a new renderer,
  new hit-testing and new art.** The state machine, pathfinding and seat logic would survive.

## How it works

- **Activity detection:** hooks first; the JSONL transcripts are polled every 500 ms as a fallback and for detail.
  - Events used: SessionStart/End, Stop, PermissionRequest, Notification, Pre/PostToolUse(+Failure), SubagentStart/Stop,
    TeammateIdle, TaskCompleted.
  - A subagent is identified from the parent's Task/Agent tool start plus SubagentStart's `agent_type`.
  - A headless session is held as "pending" until a confirming event arrives (`hookEventHandler.ts:231-283`).
- **UI messages** (`core/asyncapi.yaml:202-420`):
  - `agentCreated`, `agentClosed`, `agentStatus`
  - `agentToolStart` / `agentToolDone`, `agentToolPermission`
  - `subagentToolStart` / `subagentToolDone`

  These map onto `OfficeState` calls (`webview-ui/src/hooks/useExtensionMessages.ts:510-640`). **That mapping is what our SSE
  handler reproduces.**
- **Renderer:**
  - plain Canvas 2D (no PixiJS); sprites are hex-colour arrays cached per integer zoom, with smoothing off
  - everything is Y-sorted before drawing
  - 16 px tiles, BFS pathfinding on a 4-connected grid
  - characters walk at 48 px/s
  - typing vs. reading is chosen by tool name; idle characters wander; subagents stay near their lead
- **Character art:**
  - 16x32 frames: 3 direction rows (left is right, mirrored) x 8 frames (walk 1-3, type 1-2, read 1-2, seated)
  - assembled from wardrobe layers, so we export finished sheets once
  - furniture comes as folders with a `manifest.json` each

## Copy list (into `agency/office/`, each file keeps its MIT header plus a "copied from" line)

| Files (under `webview-ui/src/office/` unless noted) | ~lines |
|---|---|
| `layout/tileMap.ts`, `engine/gameLoop.ts`, `projection.ts`, `sprites/spriteCache.ts`, `sprites/spriteData.ts` + bubble JSONs | ~525 |
| `engine/characters.ts` | 455 |
| `engine/renderer.ts` (`renderTileGrid` / `renderScene` / `renderFrame` only) | ~350 of 997 |
| `engine/officeState.ts`, cut down to seats, agents, tools, bubbles, subagents, `update` | ~500 of 1,322 |
| `layout/layoutSerializer.ts`, `layout/furnitureCatalog.ts`, `wallTiles.ts`, `floorTiles.ts`, `colorize.ts` | ~1,300 |
| `engine/seatPlacement.ts`, `layout/workstations.ts`, `engine/blink.ts`, `types.ts` + part of `constants.ts` | ~680 |
| `core/src/assets/characterSheet.ts`, `seatedFrame.ts` | 151 |
| `public/assets/**` | **only after the art licence check below** |

That is about 4,000 TS lines before trimming. Our own additions:
- an SSE client that maps our events onto `OfficeState`
- an esbuild step (needs approval: a dev dependency)
- the new states the plan asks for: sleep (`paused-usage`), wave (`needs-you`), carry paper (handoff), slump (failure)

## Do not copy

- **The Fastify server, `wsAuth`, `agentRuntime`, `fileWatcher`, `sessionRouter`.** Node-only; our SQLite + SSE backend
  replaces them. We take ideas only, such as buffering partial lines when tailing JSONL.
- **`terminal/*`, the PTY launchers, `standaloneAgentLauncher`.** They spawn shells and **can pass
  `--dangerously-skip-permissions`** (`claude.ts:132`). That conflicts with our plan's rule that `bypassPermissions` is never
  used.
- **The settings installer as is.** It edits the user-level `~/.claude/settings.json` (after in-app consent). Our hooks go in
  the **project's** `.claude/settings.json`, written deliberately. Its backup and atomic-write rules are a good reference.
- **The statusline bridge as is.** It runs the user's statusline through `spawn(..., {shell: true})`. We write our own,
  smaller wrapper.
- **The React UI**, the wardrobe editor, music, terminals, the layout editor (~2,000 lines of React), the AsyncAPI code
  generation, and the VS Code adapter.
- **Security notes for anything we do run:**
  - CORS allows any origin (`httpServer.ts:101`).
  - The hook script sends **full tool inputs** to every registered server.

## Art licence: unresolved, blocks copying `public/assets/**`

- **The code is MIT.** The repo has a single root `LICENSE`.
- **Characters:** the README (line 40) only says they are "based on" JIK-A-4's Metro City pack. The survey reported that
  pack as CC0 on itch; not re-verified.
- **Furniture and tiles:** the changelog (line 248) calls them "open-source assets" without naming a licence.
- **Font and pets:** the FS Pixel Sans font and the pet sprites carry no stated licence.
- **Before any art is copied:** check each source page. Until then, the copied engine draws our own procedural art.
- **Checked 2026-11-20 (Haiku `market-researcher`, spot-read by the main session):**
  - Metro City is CC0, but the current character sheets are rebuilt from wardrobe parts.
  - PR #117 (furniture, floors, walls) names no source or licence.
  - PR #315 (pets) names no artist or licence.
  - FS Pixel Sans is listed as OFL by third-party sites only; one says personal use only.
  - Issue #355 asks the question and is open with no answer.
  - **Verdict: none of `public/assets/**` is copied.** The office art is ours (`agency/office/static/office/art.js`).
