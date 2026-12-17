# turn-continue

**Auto-continue** transport-failed turns (ETIMEDOUT / AggregateError) and a
manual retry control on the failed turn. Does not change the agent loop.

## QA

- Syntax OK (index.js, client.js, core.mjs)
- core.test.mjs: 10 assertions passed
- package.json, cordis.patch.yml, locale en/zh, DETAIL.md, icon
- inject: dsh-client-ui-chat, ui-conversation, ui-session
