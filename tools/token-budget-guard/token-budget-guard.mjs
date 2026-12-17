// dsh token-budget guard — per-session spend ceiling over the `llm/stream` waterfall.
//
// After each completed stream, accumulates the provider-reported OUTPUT-side usage
// (outputTokens + reasoningTokens + cacheWriteTokens) per session. When the budget
// is exhausted, the next request for that session throws LlmError('TOKEN_BUDGET_EXCEEDED')
// into the stream — the agent loop commits a failed attempt and stops instead of
// silently running up the bill. Input tokens are excluded on purpose: conversation
// re-sends the whole prompt each turn, so input-dominant sums would trip the
// budget on short chats; output-side work is the thing that actually grows.
//
// Config:
//   budgetTokens: number     hard ceiling of output-side billed tokens per session (required)
//   warnAtRatio?: number     default 0.8 — log a warning once at the threshold
//   stateDir?: string        default <cwd>/.dsh-token-budget (JSON ledger, survives restarts)
//
// Install in a profile patch:
//   - insert:
//       - id: token-budget-guard
//         name: '~/.dsh/improve/token-budget-guard.mjs'
//         config:
//           budgetTokens: 2000000
import { LlmError } from '@deepseek-ai/dsh-llm'
import { defineTool } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

export const name = 'token-budget-guard'
export const inject = ['llm', 'tools']

export const Config = z.object({
  budgetTokens: z.number().min(1),
  warnAtRatio: z.number().min(0).max(1).default(0.8),
  stateDir: z.string().default(join(process.cwd(), '.dsh-token-budget')),
})

export function apply(ctx, config) {
  const budget = Number(config.budgetTokens)
  if (!Number.isFinite(budget) || budget <= 0)
    throw new Error('token-budget-guard: budgetTokens must be a positive number')
  const warnAt = Number.isFinite(config.warnAtRatio) ? config.warnAtRatio : 0.8
  const stateDir = config.stateDir ?? join(process.cwd(), '.dsh-token-budget')

  // Per-session ledger: sessionId -> { outputTokens, warns, lastProvider, lastModel }
  const ledgers = new Map()
  const BUDGET_CODE = 'TOKEN_BUDGET_EXCEEDED'

  function persist() {
    try {
      mkdirSync(stateDir, { recursive: true })
      writeFileSync(join(stateDir, 'ledger.json'), JSON.stringify(Object.fromEntries(ledgers), null, 1))
    } catch {
      /* ledger persistence is best-effort */
    }
  }
  try {
    const p = join(stateDir, 'ledger.json')
    if (existsSync(p)) for (const [k, v] of Object.entries(JSON.parse(readFileSync(p, 'utf8')))) ledgers.set(k, v)
  } catch {
    /* corrupt ledger: start fresh */
  }
  function ledgerFor(sid) {
    let l = ledgers.get(sid)
    if (!l) {
      l = { outputTokens: 0, warns: 0 }
      ledgers.set(sid, l)
      persist()
    }
    return l
  }
  const budgetFailure = (sid, l) => ({
    message: `Token budget of ${budget} output-side tokens per session exhausted (billed ${l.outputTokens}). Stop and converge the remaining work.`,
    code: BUDGET_CODE,
  })

  ctx.on('llm/stream', function budgetGuard(options, next) {
    const sid = String(options.sessionId ?? 'unknown')
    const l = ledgerFor(sid)
    if (l.outputTokens >= budget) {
      // Fail the whole stream up-front: a thrown LlmError is normalized to a
      // terminal error by the stream pipeline and the agent loop's retry
      // waterfall — no partial generation after the ceiling.
      return (async function* () {
        throw new LlmError(budgetFailure(sid, l).message, BUDGET_CODE)
      })()
    }

    const inner = next()
    return (async function* () {
      let sawErrorFinish = false
      for await (const chunk of inner) {
        if (chunk.type === 'usage' && chunk.usage) {
          const u = chunk.usage
          const n =
            (u.outputTokens ?? 0) +
            (u.reasoningTokens ?? 0) +
            (u.cacheWriteTokens ?? 0)
          if (n > 0) {
            l.outputTokens += n
            l.lastProvider = options.provider
            l.lastModel = options.model
            if (l.outputTokens >= Math.floor(budget * warnAt) && l.warns === 0) {
              l.warns++
              ctx.logger?.warn?.(
                `token-budget-guard: session ${sid} at ${Math.round((l.outputTokens / budget) * 100)}% of ${budget}-token budget`,
              )
            }
            persist()
          }
        }
        if (chunk.type === 'finish' && chunk.reason === 'error') sawErrorFinish = true
        yield chunk
      }
      if (!sawErrorFinish && l.outputTokens >= budget)
        yield { type: 'finish', reason: 'error', failure: budgetFailure(sid, l) }
    })()
  })

  ctx.tools.register(
    defineTool({
      name: 'token_budget',
      description:
        'Read the per-session token ledger behind the token-budget guard: billed output-side tokens vs the configured budget. Use it to decide whether to converge, split work, or stop.',
      parameters: {
        session: { type: 'string', description: 'Session id to inspect; omit for the session the guard is currently tracking' },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            session: { type: 'string' },
            billedTokens: { type: 'number' },
            budgetTokens: { type: 'number' },
            ratioPct: { type: 'number' },
            status: { type: 'string', enum: ['ok', 'warn', 'exhausted'] },
            lastProvider: { type: 'string' },
            lastModel: { type: 'string' },
          },
        },
        render: (_args, v) => [{ type: 'text', text: JSON.stringify(v, null, 2) }],
      },
      async execute(args) {
        const sid = args.session ?? [...ledgers.keys()].find((k) => k !== 'unknown') ?? 'unknown'
        const l = ledgerFor(sid)
        const status = l.outputTokens >= budget ? 'exhausted' : l.outputTokens >= budget * warnAt ? 'warn' : 'ok'
        return {
          session: sid,
          billedTokens: l.outputTokens,
          budgetTokens: budget,
          ratioPct: Math.round((l.outputTokens / budget) * 100),
          status,
          ...(l.lastProvider ? { lastProvider: l.lastProvider, lastModel: l.lastModel } : {}),
        }
      },
    }),
  )

  ctx.logger?.info?.(`token-budget-guard: budget=${budget} warnAt=${warnAt} stateDir=${stateDir} sessions=${ledgers.size}`)
}
