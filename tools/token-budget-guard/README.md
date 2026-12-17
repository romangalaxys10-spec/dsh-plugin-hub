# token-budget-guard

Hard **per-session output-side token ceiling** over the llm/stream waterfall.

After each completed stream it accumulates outputTokens + reasoningTokens + cacheWriteTokens.
When the budget is gone, the next request throws TOKEN_BUDGET_EXCEEDED and the agent stops.

Input tokens are excluded on purpose: conversation re-sends the whole prompt each turn.

## Config

- budgetTokens: 2000000 (required)
- warnAtRatio: 0.8
- stateDir: ~/.dsh/token-budget-ledger

## Install

Copy token-budget-guard.mjs to ~/.dsh/profiles/web/plugins/ and add the block from sample/cordis.patch.example.yml. Restart DSH.

## QA

- Syntax OK
- Exports name / apply / Config
- Intercepts llm/stream (needs DSH runtime to fully exercise)
- Ledger persists to stateDir/ledger.json
