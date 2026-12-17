# visual-browser

**Antigravity-style live browser** in the DSH right sidebar.

Embeds the local agent-browser dashboard (localhost:4848) and pipes the stream
into DSH so you can watch the agent control Chrome without a desktop window.

## Install

    ./install.sh
    npm i -g agent-browser
    agent-browser install
    agent-browser dashboard start

Add the visual-browser block from sample/cordis.patch.example.yml. Restart DSH.

## Use

1. Refresh DSH.
2. Open a conversation.
3. Visual Browser should auto-open on the right (width > 768px).
4. Phone / Tablet / Desktop buttons resize the mirrored Chrome.

The dashboard is served under /agent-browser on the DSH origin so the WebSocket
passes the same-origin check. Open-standalone is the fallback.

## QA

- Syntax OK (index.js, client.js)
- package.json, cordis.patch.yml, locale en/zh, icon, DETAIL.md
- inject: dsh-client-locale, ui-renderer, ui-session, ui-sidebar-right
- Runtime: dashboard 200 on localhost:4848; agent-browser sessions work
