# Usage tools: what we take for `agency/core/usage.py` (2026-11-20)

The three repos were read by an Explore agent; the main session spot-checked two claims against the source (marked ✔).
- Repos (all MIT):
  - Claude-Code-Usage-Monitor `c59a83bf`
  - ccusage `7e789e8b`
  - claude-usage `3eea1544`
- They are in `external_tools/agency/`. Line references point at those commits.

## The short version

- **ccusage is now Rust.** `apps/ccusage/src/cli.js` only launches a native binary, and the logic lives in
  `rust/adapters/claude/src/` and `rust/crates/`. We use it as a **specification to port**, not code to copy.
- **Usage-Monitor's useful logic is about 500 lines, but it is tied to numpy, pydantic, rich and pytz.** We port the logic
  to stdlib.
- **claude-usage is pure stdlib.** Its schema, subagent attribution and server skeleton are the closest to our stack.
- **No tool knows the real Pro limit.**
  - Usage-Monitor's Pro numbers (19,000 tokens / $18 / 250 messages) are hard-coded guesses with
    `confidence="local_estimate"`. ✔ `core/plans.py:51-57`
  - They are counted on input+output tokens only, not cache tokens.
  - **The only official number is the status line's `rate_limits.five_hour.{used_percentage, resets_at}`.** Claude Code
    passes it to the statusline command on stdin.
  - It exists **only for interactive sessions**. Headless `claude -p` has no status line, so unattended runs fall back to
    a JSONL estimate plus limit-hit detection.

## How the pieces work

| Need | Best source | Rule |
|---|---|---|
| Find the logs | ccusage `home.rs:104-137` | `CLAUDE_CONFIG_DIR` (comma-separated), else `~/.config/claude` and `~/.claude`; a dir counts only if it holds `projects/` |
| Parse | ccusage `daily.rs:415-488, 533-576` | `timestamp, sessionId, requestId, isSidechain, isApiErrorMessage, costUSD, message.{usage,model,id}`; subagent usage also under `data.message.message` |
| Dedup | ccusage `lib.rs:392-415`, `daily.rs:922-935` | key = message.id + requestId; non-sidechain beats sidechain, then the larger token total wins. (Usage-Monitor's "first wins" undercounts streamed messages.) |
| Per-agent attribution | claude-usage `scanner.py:235-260` | `isSidechain`, `agentId`, or a `/subagents/` path |
| 5-hour blocks | ccusage `blocks.rs:53-168` | start = first entry floored to the UTC hour; new block when > 5 h past start or a > 5 h gap; active while now < end and last entry < 5 h ago. **The floor-to-hour is a guess at Anthropic's window, not documented** |
| Limit hit | ccusage `lib.rs:840-865` ✔ (`b"Claude AI usage limit reached"`, line 847), Usage-Monitor `data/analyzer.py:254-420` | an `isApiErrorMessage` line `Claude AI usage limit reached|<epoch>` gives the reset time; Usage-Monitor also parses system / tool_result text and `wait N minutes` |
| Official % | Usage-Monitor `output/official.py:1-147` | read statusline stdin; `_clean_pct` guards a known bug where an epoch leaks into the percent field; treat a capture older than 600 s as stale |
| Estimate the ceiling | Usage-Monitor `core/p90_calculator.py:17-49` | P90 of past finished blocks that hit a limit (stdlib `statistics.quantiles`) |
| Burn rate | Usage-Monitor `core/calculations.py:94-188`; ccusage `blocks.rs:599-652` | tokens/min over the last hour; project to block end; warn > 80 %, exceed > 100 % |
| Ledger store | claude-usage `scanner.py:50-131, 615-808` | `turns` table with a unique message_id; incremental scan per file |

## Port list (what goes into `agency/core/usage.py`)

1. Find the data dirs (ccusage `home.rs` rules), ~25 lines.
2. An incremental scanner that stores a **byte offset** per file, not a line count, and skips a half-written last line
   until it is complete. ~120 lines.
3. Dedup, with an **upsert where the larger total wins** (ccusage rule; not claude-usage's `INSERT OR IGNORE`). ~40 lines.
4. Subagent attribution (claude-usage), ~40 lines.
5. Blocks, burn rate, projection (ccusage `blocks.rs`), ~200 lines.
6. Limit-hit detection and reset time (ccusage `lib.rs` + Usage-Monitor analyzer), ~120 lines.
7. Official-percent capture: a status-line wrapper that **runs the user's existing status line first** (the pixel-agents
   pattern) and sends only `rate_limits` to our localhost server. ~100 lines.
8. P90 ceiling estimate, seeded with our own measured blocks rather than 19k. ~35 lines.

Every ported function carries a header comment naming the source repo, commit, file and licence, and is listed in
`agency/THIRD_PARTY.md`.

## Do not copy

- Usage-Monitor `output/api_usage.py`: it calls the **undocumented** `api.anthropic.com/api/oauth/usage` with the user's
  token.
- ccusage pricing fetch (`ccusage-core/src/pricing.rs:103-104`): it calls LiteLLM on GitHub and models.dev. We use local
  `costUSD` or a static table instead.
- Usage-Monitor's Pro limits taken as truth, its "first wins" dedup, and its rich/pydantic UI.
- From claude-usage:
  - the 2.3k-line HTML template (CDN Chart.js, an `api.github.com` update check from the browser);
  - `POST /api/rescan` with no auth or Origin check;
  - the `0.0.0.0` bind option;
  - its line-count scan and first-wins insert (both bugs).

## Open questions this leaves

- **Pro limits.** What the Pro 5-hour limit is in tokens is unknown. We measure it ourselves: log each block's total
  whenever a limit hit is detected.
- **Window start.** Whether Anthropic's window really starts on the hour is unknown. The status line's `resets_at` from an
  interactive session can calibrate it.
