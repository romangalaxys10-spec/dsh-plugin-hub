# Model usage

ZCode-style token / model usage section for DeepSeek Harness, built from local session logs.

## What it does

A left-sidebar **Usage** panel plus two agent tools (`usage_report`, `usage_refresh`) that fold every durable `assistant/message` usage record into:

- **Totals** — requests, uncached input, cache read, cache write, output, total, peak prompt
- **By model** (`provider/model`)
- **By day** (local calendar day)
- **Top sessions**

Range tabs: Today · 7 days · 30 days · All time. Copy as Markdown.

## Why cache is separate

Z.ai Coding Plan bills cache reads cheaper than uncached input. A 1M-context GLM session can show hundreds of millions of raw tokens that are almost all cache reads. This panel never adds cache reads into “Uncached in”.

## Source

Read-only scan of `~/.dsh/sessions/*/*/session.v4.jsonl.zstd` (and uncompressed `.jsonl`). Fields:

- `data.usage.inputTokens` / `outputTokens` / `cacheReadTokens` / `cacheWriteTokens` / `totalTokens`
- `data.message.source.model` / `.provider` (`kind: 'model'`)
- `time` for day buckets

Files are cached by mtime+size. Refresh forces a rescan.

## Tools

| Tool | What it does |
| --- | --- |
| `usage_report` | Aggregated usage for a `days` window (default 7; `0` = all time). |
| `usage_refresh` | Force rescan; returns all-time totals. |

## Limits

- No prices hardcoded; Coding Plan credits are not a linear token price.
- Subagent child sessions count if they live in the sessions tree.
- A session that never reported usage is invisible.
- First scan of many large logs can take a few seconds; later loads use the mtime cache.

Apache-2.0 style local tool. No telemetry, no keys.
