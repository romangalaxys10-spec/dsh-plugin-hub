# zcode-sidebar

Left-sidebar **ZCode** project / chat browser for DeepSeek Harness.

Browse projects, list chats, read a transcript, import into DSH.
Data comes from the zcode-bridge host plugin (read-only ZCode SQLite).

## Install

1. Install tools/zcode-bridge first.
2. Link this UI pack (install.sh does it).
3. Refresh DSH. Click ZCode in the left sidebar.

## QA

- Syntax OK (index.js, client.js)
- package.json complete
- inject: dsh-client-ui-sidebar, ui-layout, ui-workspace
- Needs zcode-bridge host tools
