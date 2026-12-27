# 01 — Pixel office repos, isometric libraries, sprite sources (Haiku, 2026-11-19)

**Spot-check (main session):** Pixel Agents' stars and push date re-checked against the GitHub API, see the note at the end.

**Answer (researcher):** **Pixel Agents (MIT, ~10.3k stars, pushed 2026-11-19) is the strongest fit.** It reads Claude Code
hooks or JSONL transcripts and ships a standalone `npx pixel-agents` browser mode. Its art is credited to the JIK-A-4
MetroCity pack (CC0 on itch), which is **top-down, not isometric**, and the repo states no separate art licence. Isometric
sprites are the real gap: no Kenney isometric pack with 4-direction walk cycles was found; LPC is share-alike.

| Repo | Licence | Stars / last push / commits | Stack, keys | Windows | Security notes |
|---|---|---|---|---|---|
| pixel-agents-hq/pixel-agents (pablodelucca URL redirects) | MIT | 10,297 / 2026-11-19 / 235 | TypeScript; Node 20+ CLI, VS Code 1.105+; no key | listed supported | hook events to discovered local servers; `?token=` URL is a secret; LAN/Tailscale optional; package.json not read |
| paulrobello/claude-office | MIT | 624 / 2026-11-11 / 241 | Next.js + PixiJS front, FastAPI (Python 3.13+), Node 20+, Make install | claimed; Make/shell installers | localhost-only default; summaries via local `claude` CLI, no key |
| ractive/clawffice | MIT | 2 / 2026-05-03 / 9 | Phaser 3, Bun, Vite | not mentioned | needs paid LimeZu art packs |
| pixtuoid/pixtuoid | MIT | 574 / 2026-11-19 / 2,080 | Rust terminal app | experimental, unsigned | "no outbound connections"; terminal, not browser |
| KalebKE/PixelOffice | Apache-2.0 | 12 / 2026-08-01 / 74 | Kotlin/LibGDX desktop, Python hooks | not stated | UDP receiver, no auth, loopback default |
| a16z-infra/ai-town | MIT | 10,831 / 2026-11-16 / 1,151 | Convex + TypeScript | **WSL2 required** | Convex account or Docker; paid keys for OpenAI/Together; not a Claude Code tool |

| Rendering / sprites | Licence | Facts | Caveat |
|---|---|---|---|
| PixiJS | MIT | 48.9k stars, pushed 2026-11-17 | size ~858 KB min / 244 KB gz (third-party figure, unverified) |
| Phaser | MIT | 40.7k stars, pushed 2026-08-21 | full build size not found |
| Isomer / Obelisk.js / traviso.js | MIT | isometric canvas libs | Isomer stale (2016/2022); others from snippets only |
| Kenney isometric packs | CC0 | no isometric character set on kenney.nl | one 8-direction character reported in Isometric Prototypes (unverified) |
| Puny Characters (OpenGameArt) | CC0 (snippet) | 16x16, 8-direction walk | not fetched |
| LPC sprites | CC-BY-SA 3.0 / GPL 3.0 | mostly top-down | share-alike, not isometric |
| JIK-A-4 MetroCity | CC0 (itch page) | Pixel Agents' art | top-down |

Not verified: whether Pixel Agents' webview renderer can be vendored; its install scripts; whether claude-office and
pixtuoid use hooks or JSONL; official minified sizes. Recommended first check: Pixel Agents' browser mode and its art files.

**Spot-check result 2026-11-19 (GitHub API, main session):** pixel-agents-hq/pixel-agents 10,297 stars, pushed 2026-11-19, MIT,
not archived; paulrobello/claude-office 624 stars, pushed 2026-11-11, MIT. Both match the report.
