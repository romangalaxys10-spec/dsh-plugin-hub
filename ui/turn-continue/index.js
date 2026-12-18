/**
 * Host half of turn-continue.
 *
 * Two sanctioned recovery layers sit on the existing agent-loop seam:
 *
 * 1. `agent/request-error` waterfall, downstream of `dsh-llm-retry`. When the
 *    provider-owned normal policy has given up (or was absent) and the failure
 *    is a retryable transport/server code, wait out a longer local backoff and
 *    return `{ kind: 'retry' }`. The same step is then re-derived and the same
 *    request sent again, which is the harness's own auto-continue.
 * 2. When that budget is exhausted and the turn is about to close with the
 *    same retryable failure, queue one followup user message so a fresh turn
 *    resumes from durable history. A sliding window caps this so a multi-hour
 *    outage cannot spin unattended.
 * 3. `turn/end` with `reason.kind === 'max-tokens'` is a successful finish
 *    whose output hit the ceiling (UI: "Output token limit reached"). That is
 *    not a request error. We queue a ZCode-style resume followup so very long
 *    sessions keep moving instead of stopping at every ceiling.
 *
 * Cancellation, auth, quota, context overflow, and other deterministic
 * failures are never continued.
 *
 * This module intentionally imports no `@deepseek-ai/*` runtime package: a
 * profile-linked workspace package cannot resolve those specifiers. Message
 * construction and config validation stay local.
 */

import { randomUUID } from 'node:crypto'
import {
  ContinueBudget,
  DEFAULT_RETRYABLE_CODES,
  FollowupBudget,
  attemptKey,
  followupText,
  isMaxTokensTurnEnd,
  isRetryableFailure,
  maxTokensFollowupText,
  nextDelay,
} from './core.mjs'

export const name = 'turn-continue'

export const inject = ['agents']

/** Defaults applied when the loader omits a field. */
export const defaults = Object.freeze({
  enabled: true,
  maxContinues: 6,
  initialDelayMs: 2_000,
  maxDelayMs: 30_000,
  jitterRatio: 0.2,
  codes: [...DEFAULT_RETRYABLE_CODES],
  autoFollowup: true,
  followupDelayMs: 2_000,
  maxFollowups: 5,
  followupWindowMs: 30 * 60 * 1000,
  maxTokensContinue: true,
  maxTokensContinues: 16,
  maxTokensDelayMs: 400,
  maxTokensWindowMs: 6 * 60 * 60 * 1000,
})

function bool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}

function intIn(value, fallback, min, max) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) return fallback
  return Math.min(Math.max(value, min), max)
}

function numIn(value, fallback, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(Math.max(value, min), max)
}

function codesIn(value, fallback) {
  if (!Array.isArray(value)) return [...fallback]
  const next = value.filter(code => typeof code === 'string' && code.length > 0)
  return next.length === 0 ? [...fallback] : next
}

/** Validate and default loader config without a schemastery runtime. */
export function resolveConfig(input = {}) {
  const raw = typeof input === 'object' && input !== null ? input : {}
  return Object.freeze({
    enabled: bool(raw.enabled, defaults.enabled),
    maxContinues: intIn(raw.maxContinues, defaults.maxContinues, 0, 64),
    initialDelayMs: numIn(raw.initialDelayMs, defaults.initialDelayMs, 50, 60_000),
    maxDelayMs: numIn(raw.maxDelayMs, defaults.maxDelayMs, 100, 300_000),
    jitterRatio: numIn(raw.jitterRatio, defaults.jitterRatio, 0, 1),
    codes: codesIn(raw.codes, defaults.codes),
    autoFollowup: bool(raw.autoFollowup, defaults.autoFollowup),
    followupDelayMs: numIn(raw.followupDelayMs, defaults.followupDelayMs, 0, 60_000),
    maxFollowups: intIn(raw.maxFollowups, defaults.maxFollowups, 0, 64),
    followupWindowMs: numIn(raw.followupWindowMs, defaults.followupWindowMs, 60_000, 24 * 60 * 60 * 1000),
    maxTokensContinue: bool(raw.maxTokensContinue, defaults.maxTokensContinue),
    maxTokensContinues: intIn(raw.maxTokensContinues, defaults.maxTokensContinues, 0, 64),
    maxTokensDelayMs: numIn(raw.maxTokensDelayMs, defaults.maxTokensDelayMs, 0, 60_000),
    maxTokensWindowMs: numIn(raw.maxTokensWindowMs, defaults.maxTokensWindowMs, 60_000, 7 * 24 * 60 * 60 * 1000),
  })
}

/**
 * Local UserMessage factory matching the durable shape (`id`, `role: 'user'`,
 * `content`, `source`). The Host's `createUserMessage` also deep-freezes and
 * brands the id; a UUID string is the runtime brand.
 */
function createUserMessage(input) {
  return Object.freeze({
    ...input,
    role: 'user',
    id: randomUUID(),
  })
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {Record<string, unknown>} [config]
 */
export function apply(ctx, config) {
  const c = resolveConfig(config)
  const backoff = {
    initialDelayMs: c.initialDelayMs,
    maxDelayMs: c.maxDelayMs,
    jitterRatio: c.jitterRatio,
  }
  const continues = new ContinueBudget(c.maxContinues)
  const followups = new FollowupBudget(c.maxFollowups, c.followupWindowMs)
  const maxTokenTakes = new ContinueBudget(c.maxTokensContinues)
  const maxTokenWindow = new FollowupBudget(c.maxTokensContinues, c.maxTokensWindowMs)
  /** @type {Map<string, number>} agent id -> last max-tokens turn number */
  const maxTokenTurns = new Map()
  const lifetime = new AbortController()
  /** @type {Set<Promise<unknown>>} */
  const active = new Set()

  function track(promise) {
    const wrapped = promise.finally(() => active.delete(wrapped))
    active.add(wrapped)
    return wrapped
  }

  /** Cancellable sleep that resolves false when aborted. */
  function delay(ms, signal) {
    if (signal.aborted) return Promise.resolve(false)
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', onAbort)
        resolve(true)
      }, ms)
      function onAbort() {
        clearTimeout(timer)
        resolve(false)
      }
      signal.addEventListener('abort', onAbort, { once: true })
    })
  }

  function scheduleFollowup(agent, turn, failure) {
    if (!c.autoFollowup) return
    if (!followups.take(agent.id)) {
      ctx.logger?.warn?.(
        'turn-continue: followup window exhausted for session %s; leaving the failed turn for the Auto retry button',
        agent.id,
      )
      return
    }
    const text = followupText(failure.code, failure.message)
    const timer = setTimeout(() => {
      if (lifetime.signal.aborted) return
      try {
        // Pending input means the user already steered or queued something.
        if (agent.inbox.hasPending) return
        agent.followup(createUserMessage({
          content: [{ type: 'text', text }],
          source: { kind: 'user' },
        }))
        ctx.logger?.info?.('turn-continue: queued followup for session %s after turn %s', agent.id, turn)
      } catch (error) {
        ctx.logger?.warn?.('turn-continue: followup enqueue failed: %o', error)
      }
    }, c.followupDelayMs)
    lifetime.signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
  }

  const disposeListener = ctx.on('agent/request-error', (payload, next) => {
    if (!c.enabled || lifetime.signal.aborted) return next()
    return track(recover(payload, next))
  })

  /**
   * Output-token ceiling: the turn already finished successfully as max-tokens.
   * Wake a new turn with a resume prompt instead of leaving the "Output token
   * limit reached" row for the user to click.
   */
  const disposeMaxTokens = c.maxTokensContinue
    ? ctx.on('session/event', (session, event) => {
        if (!c.enabled || lifetime.signal.aborted) return
        if (event?.type !== 'turn/end') return
        const agent = ctx.agents?.get?.(session.id)
        if (agent === undefined || agent.session !== session) return
        if (!isMaxTokensTurnEnd(event)) {
          // Any other ending (completed, aborted, error) resets the streak.
          maxTokenTurns.set(agent.id + ':streak', 0)
          return
        }
        const turn = Number(event.data?.turn)
        const last = maxTokenTurns.get(agent.id)
        const streak = last !== undefined && Number.isSafeInteger(last) && turn === last + 1
          ? (maxTokenTurns.get(agent.id + ':streak') ?? 1) + 1
          : 1
        maxTokenTurns.set(agent.id, turn)
        maxTokenTurns.set(agent.id + ':streak', streak)

        if (!maxTokenWindow.take(agent.id)) {
          ctx.logger?.info?.(
            'turn-continue: max-tokens window exhausted for session %s after %s turns',
            agent.id, turn,
          )
          return
        }
        if (!maxTokenTakes.take(agent.id)) {
          ctx.logger?.info?.(
            'turn-continue: max-tokens continue budget exhausted for session %s at turn %s',
            agent.id, turn,
          )
          return
        }
        const timer = setTimeout(() => {
          if (lifetime.signal.aborted) return
          try {
            if (agent.inbox.hasPending) return
            agent.followup(createUserMessage({
              content: [{ type: 'text', text: maxTokensFollowupText(streak) }],
              source: { kind: 'user' },
            }))
            ctx.logger?.info?.(
              'turn-continue: queued max-tokens resume for session %s after turn %s (streak %s)',
              agent.id, turn, streak,
            )
          } catch (error) {
            ctx.logger?.warn?.('turn-continue: max-tokens followup failed: %o', error)
          }
        }, c.maxTokensDelayMs)
        lifetime.signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
      })
    : undefined

  async function recover(payload, next) {
    const { agent, turn, step, failure, signal } = payload
    let downstream
    try {
      downstream = await next()
    } catch (error) {
      // A downstream recovery crash must not hide the original failure; treat
      // it as "no retry from downstream" and let this policy decide.
      ctx.logger?.warn?.('turn-continue: downstream recovery failed: %o', error)
      downstream = undefined
    }
    if (downstream?.kind === 'retry') return downstream
    if (signal.aborted) return downstream
    if (!isRetryableFailure(failure, c.codes)) return downstream

    const key = attemptKey(agent.id, turn, step)
    if (!continues.take(key)) {
      ctx.logger?.info?.(
        'turn-continue: extra-continue budget exhausted at %s; %s',
        key, failure.code,
      )
      scheduleFollowup(agent, turn, failure)
      return downstream
    }

    const attempt = continues.peek(key)
    const delayMs = nextDelay(backoff, attempt)
    ctx.logger?.info?.(
      'turn-continue: scheduling extra continue %s/%s in %sms (%s)',
      turn, step, Math.round(delayMs), failure.code,
    )
    const elapsed = await delay(delayMs, signal)
    if (!elapsed || signal.aborted || lifetime.signal.aborted) return downstream
    // Keep the live-key set bounded: this step plus a small tail.
    continues.retain([key])
    return { kind: 'retry' }
  }

  ctx.effect(async () => {
    disposeListener()
    disposeMaxTokens?.()
    lifetime.abort(new Error('turn-continue disposed'))
    await Promise.allSettled([...active])
  }, 'turn-continue: abort active recovery')
}
