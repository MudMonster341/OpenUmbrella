# 02 — Live mirror, usage limits, Claude Code headless facts (Haiku, 2026-11-19)

**Spot-check (main session, GitHub API + raw files, 2026-11-19):**
- disler/claude-code-hooks-multi-agent-observability: **no licence** (API `None`, `LICENSE` 404). Do not use. 1,572 stars, last push 2026-02-08.
- ccusage: the repo has moved (API 301); `apps/ccusage/LICENSE` is **MIT**, so it's usable.
- simple10/agents-observe: MIT, 738 stars, pushed 2026-09-04. Its README says it **needs Docker + Node + bash** and installs as a
  Claude Code plugin. That's heavy for this Windows machine.
- phuryn/claude-usage MIT (2,319, 2026-07-10); Claude-Code-Usage-Monitor MIT (8,810, 2026-07-05). Both match the report.

**Answer (researcher):** two are safe to reuse:
- ccusage (MIT): JSON output, 5-hour blocks
- Claude-Code-Usage-Monitor (MIT): predicts limits

disler's repo has no licence. It is not clearly settled whether a personal script running `claude -p` on a Pro/Max login is
allowed; the legal page leans toward API keys for anything built on the SDK. What happens when a headless run hits the usage
limit (exit code, reset time) is not documented.

| Repo | Licence | Stars / last push | Stack | Notes | Take / reason not |
|---|---|---|---|---|---|
| disler/...-observability | **none** | 1,572 / 2026-02-08 | Bun + TS + SQLite, Vue 3, Python hooks (uv) | captures prompts and transcripts; no server auth | hook -> `POST /events` pattern (idea only) / no licence |
| ryoppippi/ccusage | MIT | ~19.5k / 2026-11-19 | npx/bunx, Rust part | parses `~/.claude` JSONL; `--json`; `blocks` = 5-hour windows; pulls LiteLLM pricing (has `--offline`) | parser / reset time in blocks unconfirmed |
| Maciek-roboblog/Claude-Code-Usage-Monitor | MIT | 8,810 / 2026-07-05 | Python 3.9+, pip `claude-monitor` | Windows steps documented; P90 limit estimate, burn rate; optional experimental OAuth usage endpoint | estimator logic / terminal UI only |
| phuryn/claude-usage | MIT | 2,319 / 2026-07-10 | **Python stdlib only**, localhost:8080, Chart.js CDN | read-only JSONL dashboard | closest to our stack / no 5-hour view |
| simple10/agents-observe | MIT | 738 / 2026-09-04 | TS; Docker + Node + bash | live multi-agent observability, replay, token stats | UI ideas / Docker on Windows |
| xaviguardia/claudedashboard | MIT | - | Python | calls undocumented `api.anthropic.com/api/oauth/usage` with the local OAuth token; macOS keychain | **do not use**: undocumented endpoint |

**Official docs (code.claude.com), as reported:**
- **Flags:** `-p`, `--output-format text|json|stream-json`, `--include-partial-messages`, `--resume/-r`, `--continue`,
  `--session-id <uuid>`, `--settings`, `--allowedTools`, `--permission-mode`, `--append-system-prompt`, `--model`,
  `--max-budget-usd` (print mode), `--bare`.
- **Result:** the stream-json `result` message carries cost and session metadata; json has `total_cost_usd` and a per-model
  cost. Costs are client-side estimates.
- **Exit code:** non-zero on failure; SIGTERM gives 143.
- **Hooks:** 33 events, including SessionStart, PreToolUse, PostToolUse, SubagentStart, SubagentStop, Stop, SessionEnd.
  - Fields on every hook: `session_id`, `transcript_path`, `cwd`, `permission_mode`, `hook_event_name`, `agent_id`,
    `agent_type`.
  - PreToolUse adds `tool_name`, `tool_input`, `tool_use_id`.
  - SubagentStop adds `agent_transcript_path`, `last_assistant_message`.
- **Rate limits:** the statusline JSON carries `rate_limits.five_hour.used_percentage` and `resets_at` (Unix seconds).
  **This is the official live usage signal.**
- **Limit error text:** "You've hit your session limit" / "You've hit your weekly limit". Headless exit code and output at the
  limit: not verified.
- **Subscription in scripts:** `--bare` does not use the subscription login. SDK developers "should use API key
  authentication". Third parties may not route requests through plan credentials for other users. The personal case is not
  stated outright (inferred: a personal script on your own login is ordinary use).
