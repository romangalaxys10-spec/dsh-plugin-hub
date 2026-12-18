# Rommark's DeepSeek Harness Plugins Hub

[![GitHub](https://img.shields.io/badge/GitHub-romangalaxys10--spec-181717?logo=github)](https://github.com/romangalaxys10-spec/dsh-plugin-hub)
[![GitLab](https://img.shields.io/badge/GitLab-ryzen.advanced-fc6d26?logo=gitlab)](https://gitlab.com/ryzen.advanced/dsh-plugin-hub)
[![license](https://img.shields.io/badge/license-MIT-green)](./LICENSE)
[![plugins](https://img.shields.io/badge/plugins-11-FF385C)](#plugins)

**Prefer GitHub?** https://github.com/romangalaxys10-spec/dsh-plugin-hub
**Prefer GitLab?** https://gitlab.com/ryzen.advanced/dsh-plugin-hub

Both remotes are mirrors. Same commits, same tags. Pick whichever you already use.

Rommark's collection of custom **DeepSeek Harness** plugins: host tools that register agent tools, and UI bundles that add sidebar / conversation surfaces.

Everything here was in daily use on a Mac (Apple silicon) DSH profile before it was packed. No session logs, no API keys, no SSH hosts, no chat transcripts.

## Plugins

### Tools (host .mjs — they register agent tools)

| Plugin | Tools | What it does |
|---|---|---|
| **blender-bridge** | blender_execute, blender_status | Drive a live Blender Lab MCP bridge (TCP 127.0.0.1:9876). Run Python in the open Blender session. |
| **laya-router** | laya_choose, laya_score, laya_bool, laya_decide, triage_ticket | Local MLX typed decisions (~10-50 ms). No cloud, no generation. Apple silicon. |
| **media-tools** | kokoro_speech, video_mux | Local Kokoro TTS (24 kHz WAV, optional VO chain) + ffmpeg mux with explicit stream mapping. |
| **token-budget-guard** | (llm/stream interceptor) | Hard per-session output-side token ceiling. Stops the agent when the budget is gone. |
| **zcode-bridge** | zcode_projects, zcode_sessions, zcode_read_session, zcode_import_session, zcode_import_sessions | Browse ZCode (Z.ai desktop) sessions and import them as real DSH sessions. Read-only on the ZCode DB. |

### UI (sidebar / conversation bundles)

| Plugin | Surface | What it does |
|---|---|---|
| **visual-browser** | Right sidebar | Antigravity-style live browser: embeds the local agent-browser dashboard and pipes the stream into DSH. |
| **zcode-sidebar** | Left sidebar | Browse ZCode projects / chats, read a transcript, import into DSH. |
| **ax-ssh** | Left sidebar | SSH console + google/ax Agent Executor tasks, xterm.js PTY. |
| **open-skydive** | Conversation tools | Open Skydive desktop steering: observe, locate, decide, annotate, act after approval. |
| **rea** | Left sidebar | REA reverse-engineering console + REA MCP connection. |
| **turn-continue** | Conversation | Auto-continue transport-failed turns; ZCode-style resume of output-token-limit cuts; manual retry control. |
| **model-usage** | Left sidebar | ZCode-style model token usage: per model, per day, per session, from local DSH logs. Cache reads shown separately. |

## Install

DSH reads plugins from two places:

1. **Host tools** — a .mjs file registered in cordis.patch.yml (name: points at the file).
2. **UI bundles** — a folder with package.json (dsh.client) + index.js / client.js, linked into the profile node_modules.

Full walk-through: [INSTALL.md](./INSTALL.md)

### Fast path (this Mac)

    git clone https://github.com/romangalaxys10-spec/dsh-plugin-hub.git
    cd dsh-plugin-hub
    ./install.sh

install.sh copies tools into ~/.dsh/profiles/web/plugins/, links UI packs into ~/.dsh/profiles/web/node_modules/@local/, and prints the cordis.patch.yml block to paste.

GitLab clone:

    git clone https://gitlab.com/ryzen.advanced/dsh-plugin-hub.git
    cd dsh-plugin-hub
    ./install.sh

Then restart dsh web (or the Desktop app) so Cordis mounts the new plugins.

### Per-plugin install

Every plugin has its own README.md with config, requirements, and first-run notes:

- tools/blender-bridge
- tools/laya-router
- tools/media-tools
- tools/token-budget-guard
- tools/zcode-bridge
- ui/visual-browser
- ui/zcode-sidebar
- ui/ax-ssh
- ui/open-skydive
- ui/rea
- ui/turn-continue
- ui/model-usage

A complete, **secret-free** Cordis patch is in sample/cordis.patch.example.yml. Copy the blocks you want into ~/.dsh/profiles/web/cordis.patch.yml.

## Requirements

| | Minimum |
|---|---|
| DSH | >= 0.2.0 (tested on 0.2.3-alpha.3) |
| Node | 22+ (Node 24 recommended; node:sqlite needs 22+) |
| OS | macOS (Apple silicon for Laya / Kokoro). Linux should work for most tools. |

Per-plugin extras live in that plugin's README.

## Security

- No API keys, tokens, passwords, SSH hosts, or chat transcripts are in this repo.
- Open Skydive reads keys from **DSH credential records** or env — never from the session log.
- zcode-bridge opens the ZCode SQLite file **read-only** (PRAGMA query_only = 1). ZCode's DB is never written.
- ax-ssh never stores passwords or keys — the real ssh / ax ssh process in the PTY handles auth.
- Default paths use os.homedir(). Nothing is hardcoded to a username.

If you find a secret, stop. Do not commit it. Open an issue.

## Mirrors

| | URL |
|---|---|
| GitHub (primary) | https://github.com/romangalaxys10-spec/dsh-plugin-hub |
| GitLab (mirror) | https://gitlab.com/ryzen.advanced/dsh-plugin-hub |

Push to both:

    git remote add origin https://github.com/romangalaxys10-spec/dsh-plugin-hub.git
    git remote add gitlab  https://gitlab.com/ryzen.advanced/dsh-plugin-hub.git
    git push origin main
    git push gitlab main

## License

[MIT](./LICENSE) © Rommark
