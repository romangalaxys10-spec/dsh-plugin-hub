# zcode-bridge

Work on the same **ZCode** (Z.ai desktop) sessions in DeepSeek Harness.

ZCode stores its corpus in ~/.zcode/cli/db/db.sqlite. This plugin opens that DB
**read-only** (PRAGMA query_only = 1). ZCode's DB is never written.

## Tools

- **zcode_projects** — list project directories
- **zcode_sessions** — list sessions (filter by project / title / cwd)
- **zcode_read_session** — render one session as a transcript
- **zcode_import_session** — import as a real stored DSH Session
- **zcode_import_sessions** — batch-import a project

Imported sessions keep original cwd, title, createdAt, and conversation history
(user/assistant text, reasoning, tool calls). They land in the matching DSH workspace.

## Config

- dbPath: ~/.zcode/cli/db/db.sqlite
- maxToolOutputChars: 12000
- maxReasoningChars: 20000
- maxTranscriptChars: 48000
- defaultImportLimit: 25
- autoWorkspace: true

## Requirements

- Node 22+ (node:sqlite)
- ZCode desktop with ~/.zcode/cli/db/db.sqlite

## Install

Copy zcode-bridge.mjs to ~/.dsh/profiles/web/plugins/ and add the block from sample/cordis.patch.example.yml. Restart DSH.

## QA

- Syntax OK
- Exports name / apply / Config
- Runtime: DB present (session=339, message=79819, part=245549). Read-only open OK.
- Full tool path needs DSH runtime (sessionPersistence, workspaceRegistry).
