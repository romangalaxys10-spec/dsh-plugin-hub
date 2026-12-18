# turn-continue

**Auto-continue** transport-failed turns (ETIMEDOUT / AggregateError) and a
manual retry control on the failed turn. Does not change the agent loop.

**1.1.0** also resumes `max-tokens` turns ("Output token limit reached")
ZCode-style: a short resume user message after ~400ms, with escalating
guidance on consecutive cuts (patch, then checklist / `/compact`).

## QA

- Syntax OK (index.js, client.js, core.mjs)
- core.test.mjs: 12 assertions passed
- package.json, cordis.patch.yml, locale en/zh, DETAIL.md, icon
- inject: agents + dsh-client-ui-chat, ui-conversation, ui-session
