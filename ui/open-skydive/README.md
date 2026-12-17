# open-skydive

**Open Skydive** desktop steering as native DSH tools: observe, locate, decide,
annotate, act after approval. Speech and OCR stay local.

## Install

Link the pack (install.sh). Start Open Skydive with SKYDIVE_MCP_PORT and SKYDIVE_MCP_TOKEN
for live annotations, or use driver=native.

Keys (VALEN_API_KEY, DEEPSEEK_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY, SKYDIVE_MCP_TOKEN)
come from DSH credential records or env. Never from the session log. Never from this repo.

Full surface: docs/DETAIL.md

## QA

- Syntax OK (index.js + engine/*.mjs + client.js)
- package.json, cordis.patch.yml, locale en/zh, DETAIL.md, icon
- inject: dsh-client-ui-conversation
- Secrets are env / credential records only. No keys in this pack.
