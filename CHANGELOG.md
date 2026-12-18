# Changelog

All notable changes to Rommark's DeepSeek Harness Plugins Hub.
Format: Keep a Changelog (https://keepachangelog.com/en/1.1.0/).

## [1.1.0] - 2026-12-18

### Added
- **model-usage** — ZCode-style Usage sidebar for DSH. Scans local session logs
  (`session.v4.jsonl.zstd`) and folds `assistant/message` usage into per-model,
  per-day, and per-session totals. Cache reads stay separate from uncached
  input. Tools: `usage_report`, `usage_refresh`.

### Added
- **turn-continue 1.1.0** — ZCode-style auto-resume after `turn/end` `max-tokens`
  ("Output token limit reached"). Long sessions no longer stop at the ceiling.
  Consecutive cuts escalate: smaller pieces, then a checklist plus `/compact`.
  Budget: 24 continues / 6 hours (configurable). Transport retry unchanged.

### Changed
- turn-continue now injects `agents` so the Host listener can follow up the
  live Agent after a max-tokens turn.

## [1.0.0] - 2026-12-17

### Added
- First public pack of the DSH plugins that were in daily use on this Mac.

#### Tools
- **blender-bridge** — blender_execute / blender_status over the Blender Lab TCP bridge (127.0.0.1:9876).
- **laya-router** — local MLX typed decisions: choose, score, bool, decide, triage_ticket.
- **media-tools** — kokoro_speech (optional Apple-ad VO chain) and video_mux (explicit stream mapping).
- **token-budget-guard** — per-session output-side token ceiling; throws TOKEN_BUDGET_EXCEEDED when done.
- **zcode-bridge** — read-only ZCode SQLite browser + importer into real DSH sessions.

#### UI
- **visual-browser** — Antigravity-style right-sidebar live browser around agent-browser.
- **zcode-sidebar** — left-sidebar ZCode project / chat browser.
- **ax-ssh** — left-sidebar SSH + google/ax Agent Executor console (xterm.js PTY).
- **open-skydive** — Open Skydive desktop steering as native DSH tools.
- **rea** — REA reverse-engineering console in the left sidebar.
- **turn-continue** — auto-continue transport-failed turns + manual retry.

### Security
- No API keys, tokens, passwords, SSH hosts, or chat transcripts are committed.
- Default paths use os.homedir(). Nothing is hardcoded to a username.
- Sample Cordis patch uses placeholders, not the author's private keys.

[1.1.0]: https://github.com/romangalaxys10-spec/dsh-plugin-hub/releases/tag/v1.1.0
[1.0.0]: https://github.com/romangalaxys10-spec/dsh-plugin-hub/releases/tag/v1.0.0
