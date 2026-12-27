# 03 — Web chat, kanban, Telegram, agency frameworks (Haiku, 2026-11-19)

**Spot-check (main session):** not yet spot-checked. The researcher could not read last-push dates for any repo; check the
commits tab before deciding. Sunsetting/deprecation notices for vibe-kanban and Crystal were confirmed on the repo pages
by the researcher.

**Answer (researcher):** none is a clear fit. vibe-kanban is sunsetting, Crystal is deprecated. claudecodeui (AGPL-3.0) is
the only live web chat UI: copyleft, serves on the LAN by default, Windows self-hosting and named-session resume unverified.
For Telegram, tg-claude-bot (MIT) is the only one found with inline approvals plus `/resume <id>`, but it has 17 stars and
no Windows statement.

| Repo | Licence (class) | Stars / commits | Stack, Windows | Paid key / cloud | Security notes | Copy / reason not |
|---|---|---|---|---|---|---|
| siteboon/claudecodeui | AGPL-3.0-or-later (copyleft) | 14.7k / 926 | Node 22+ via npx; self-hosted Windows not verified | none stated | port 3001, reachable from LAN; no telemetry seen | web chat + session UI / **AGPL: never copied**, LAN exposure |
| BloopAI/vibe-kanban | Apache-2.0 | 28.7k / 2,093 | Rust + JS (inferred) | uses agent auth | **sunsetting**; PostHog analytics (off if key empty) | kanban board / no upstream to track |
| stravu/crystal | MIT | 3.1k / 672 | Node (inferred) | none stated | **deprecated** (replaced by Nimbalyst, Feb 2026) | worktree-per-session pattern / deprecated |
| smtg-ai/claude-squad | AGPL-3.0 | 8.8k / 223 | Go; needs tmux + gh; no Windows | none | local terminals only | isolation idea / AGPL, tmux |
| xhyumiracle/tg-claude-bot | MIT | 17 / 175 | Python 3.11+, uv; systemd; Windows not mentioned | Telegram token, Claude Code CLI | chat allowlist, owner-only bash | **best feature match**: inline approvals, `/resume` / tiny, Linux-first |
| jsayubi/ccgram | MIT | 26 / 116 | TypeScript; launchd/systemd only | Telegram token | approval IPC via `/tmp` files | PermissionRequest hook Allow/Deny/Always/Defer / no Windows |
| webcomunicasolutions/claude-telegram-hook | MIT | 1 / 17 | Bash + curl + jq; WSL only | Telegram token | **errors default to ALLOW** (fail-open) | risk filter idea / fail-open, 1 star |
| op7418/Claude-to-IM-skill | MIT | 2.9k / 46 | Node 20+, shell | bot creds, Claude Code CLI | no inbound listeners; 5-min auto-deny; SECURITY.md | permission-gateway pattern (`canUseTool` -> buttons) / Windows unknown |
| OpenBMB/ChatDev | Apache-2.0 | 34.8k | Python | LLM key required | n/a | ideas: YAML roles + workflows |
| FoundationAgents/MetaGPT | MIT | 71.4k | Python | LLM key required | n/a | ideas: SOP roles |
| crewAIInc/crewAI | MIT | 61.1k | Python | OpenAI key by default (Ollama possible) | n/a | ideas: Crews vs Flows |

Not verified: last push dates; claudecodeui named-session resume and native Windows; Anthropic's own Telegram plugin (seen
only in a search result); Nimbalyst's licence; tg-claude-bot's whisper model size.
