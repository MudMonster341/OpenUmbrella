# Third-party code in `agency/`

Every file or function copied or ported from another project is listed here, with:
- its source and the commit it came from
- its licence
- which files it went into, and what we changed

Copied files also keep their original licence header and get a "copied from" line. The clones in `external_tools/agency/`
are pristine reference copies at these commits.

| Source | Licence | Commit | Copied / ported into | Changes |
|---|---|---|---|---|
| [pixel-agents](https://github.com/pixel-agents-hq/pixel-agents) `server/src/providers/hook/claude/claude.ts` (`formatToolStatus` 31-77, `normalizeHookEvent` 153-279) | MIT, (c) 2026 Pablo De Lucca | `4dd14d61` | `agency/core/hooks/emit.py` (`tool_status`, `normalize`), ported to Python 2026-11-20 | keeps `agent_id`/`agent_type` (the original ignores them), keeps truncated input/output for the audit, adds PowerShell/MCP names, writes SQLite instead of POSTing |
| pixel-agents `server/src/wsAuth.ts` (idea only, no code) | MIT | `4dd14d61` | `agency/server/app.py` Host-header check | reject non-localhost Host headers (DNS rebinding) |
| pixel-agents office engine: 41 files under `core/src/` and `webview-ui/src/` (the runtime import closure of `officeState`, `renderer`, `gameLoop`, `layoutSerializer`, `floorTiles`, `wallTiles`, `spriteData`; list in `agency/office/vendor_copy.mjs`) | MIT, (c) 2026 Pablo De Lucca (LICENSE copied alongside) | `4dd14d61` | `agency/office/vendor/pixel-agents/` (copied 2026-11-20 by `vendor_copy.mjs`; header on every file) | one patch: React's `useSyncExternalStore` import in `contextGauge.ts` replaced by a stub. Types are stripped at build time by Node's own `stripTypeScriptTypes` (`agency/office/build.mjs`), not esbuild |
| pixel-agents `webview-ui/src/hooks/useExtensionMessages.ts` (event -> `OfficeState` calls, idea and call order only) | MIT | `4dd14d61` | `agency/office/static/office/main.js` (`apply`) | our own mapping from our hook events; roster agents keep fixed cabins; extra parallel runs become the engine's helper characters |
| **Not copied:** pixel-agents `public/assets/**` (furniture, floors, walls, pets, font) | **no licence stated** (licence check 2026-11-20: PR #117 and #315 name none; open issue #355 asks and has no answer; the characters' source, JIK-A-4 Metro City, is CC0 but the current sheets are rebuilt from wardrobe parts) | - | - | all office art is ours, drawn in code: `agency/office/static/office/art.js` |
| [ccusage](https://github.com/ryoppippi/ccusage) `rust/adapters/claude/src/home.rs:104-137`, `daily.rs:415-488, 533-576`, `lib.rs:392-415, 840-865`, `blocks.rs:53-168, 599-652` (logic only; the source is Rust) | MIT | `7e789e8b` | `agency/core/usage.py` (`data_dirs`, `_line`, `_upsert_turn`, `blocks`, `summary`, `RE_EPOCH`), ported to Python 2026-11-21 | stdlib SQLite ledger; dedup is an upsert (main thread beats sidechain, then the larger total); no pricing fetch |
| [Claude-Code-Usage-Monitor](https://github.com/Maciek-roboblog/Claude-Code-Usage-Monitor) `data/analyzer.py:254-420`, `core/calculations.py:94-188`, `core/p90_calculator.py:17-49` (logic only) | MIT | `c59a83bf` | `agency/core/usage.py` (`RE_WAIT`, burn rate, P90 ceiling), ported 2026-11-21 | no numpy/pydantic/rich; the ceiling is seeded only with our measured limit-hit blocks, never its hard-coded Pro guesses; its OAuth usage endpoint is not used |
| [claude-usage](https://github.com/phuryn/claude-usage) `scanner.py:50-131, 235-260` (logic only) | MIT | `3eea1544` | `agency/core/usage.py` (`scan`, subagent attribution), ported 2026-11-21 | a byte offset per file instead of a line count, and a half-written last line is left for the next scan |
