/**
 * Pure decision helpers for turn-continue. No Host imports, so the unit gate
 * can run in a bare Node process.
 */

export const DEFAULT_RETRYABLE_CODES = Object.freeze([
  'TRANSPORT',
  'TIMEOUT',
  'SERVER',
  'STREAM_CLOSED',
  'EMPTY_RESPONSE',
  'RATE_LIMIT',
  'MALFORMED_RESPONSE',
])

/** Codes that must never auto-continue: user cancel, auth, quota, context, config. */
export const NEVER_CONTINUE_CODES = Object.freeze([
  'ABORTED',
  'ACCOUNT_QUOTA',
  'ACCOUNT_SIGN_IN_REQUIRED',
  'ACCOUNT_TOKEN_INVALID',
  'AUTH',
  'CLIENT_UPGRADE_REQUIRED',
  'CONTEXT_WINDOW_EXCEEDED',
  'IMAGE_OFFLOAD_REQUIRED',
  'INVALID_CREDENTIAL',
  'MISSING_CREDENTIAL',
  'QUOTA',
])

/**
 * @param {{ code?: unknown }} failure
 * @param {readonly string[]} codes
 * @returns {boolean}
 */
export function isRetryableFailure(failure, codes = DEFAULT_RETRYABLE_CODES) {
  if (failure === null || typeof failure !== 'object') return false
  const code = failure.code
  if (typeof code !== 'string' || code.length === 0) return false
  if (code === 'ABORTED') return false
  if (NEVER_CONTINUE_CODES.includes(code)) return false
  return codes.includes(code)
}

/**
 * Exponential backoff with symmetric jitter, capped at maxDelayMs.
 * @param {{
 *   initialDelayMs: number
 *   maxDelayMs: number
 *   jitterRatio: number
 * }} backoff
 * @param {number} attempt one-based
 * @param {() => number} [random]
 * @returns {number}
 */
export function nextDelay(backoff, attempt, random = Math.random) {
  const safeAttempt = Number.isFinite(attempt) && attempt > 0 ? attempt : 1
  const exponent = Math.min(safeAttempt - 1, 16)
  const base = Number.isFinite(backoff.initialDelayMs) && backoff.initialDelayMs > 0
    ? backoff.initialDelayMs
    : 500
  const cap = Number.isFinite(backoff.maxDelayMs) && backoff.maxDelayMs > 0
    ? backoff.maxDelayMs
    : 30_000
  const ratio = Number.isFinite(backoff.jitterRatio)
    ? Math.min(Math.max(backoff.jitterRatio, 0), 1)
    : 0.2
  const exponential = Math.min(base * 2 ** exponent, cap)
  const jitter = 1 - ratio + 2 * ratio * random()
  return Math.max(0, Math.min(exponential * jitter, cap))
}

/** Stable per-attempt identity inside one Agent. */
export function attemptKey(agentId, turn, step) {
  return `${String(agentId)}/${Number(turn)}/${Number(step)}`
}

/**
 * Bounded extra-continue ledger. Keys are attemptKey strings; each accepted
 * continue increments. take() returns false once max is reached.
 */
export class ContinueBudget {
  #max
  #map = new Map()

  constructor(maxContinues) {
    this.#max = Number.isSafeInteger(maxContinues) && maxContinues >= 0
      ? maxContinues
      : 0
  }

  get max() { return this.#max }

  /** @returns {number} continues already granted for this key. */
  peek(key) { return this.#map.get(key) ?? 0 }

  /**
   * Grant one extra continue.
   * @returns {boolean} false when the budget is exhausted.
   */
  take(key) {
    const used = this.peek(key)
    if (used >= this.#max) return false
    this.#map.set(key, used + 1)
    return true
  }

  /** Drop keys other than the listed live keys, so the map cannot grow unbounded. */
  retain(liveKeys) {
    const keep = new Set(liveKeys)
    for (const key of [...this.#map.keys()]) {
      if (!keep.has(key)) this.#map.delete(key)
    }
  }
}

/**
 * Sliding-window followup limiter, so a long outage cannot loop new turns forever.
 */
export class FollowupBudget {
  #max
  #windowMs
  #map = new Map()

  constructor(maxFollowups, windowMs) {
    this.#max = Number.isSafeInteger(maxFollowups) && maxFollowups >= 0 ? maxFollowups : 0
    this.#windowMs = Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 30 * 60 * 1000
  }

  /**
   * Reserve one followup for this Agent.
   * @returns {boolean} false when the recent window is exhausted.
   */
  take(agentId, now = Date.now()) {
    const cutoff = now - this.#windowMs
    const recent = (this.#map.get(agentId) ?? []).filter(at => at > cutoff)
    if (recent.length >= this.#max) {
      this.#map.set(agentId, recent)
      return false
    }
    recent.push(now)
    this.#map.set(agentId, recent)
    return true
  }

  peekCount(agentId, now = Date.now()) {
    const cutoff = now - this.#windowMs
    return (this.#map.get(agentId) ?? []).filter(at => at > cutoff).length
  }
}

/**
 * Truncate provider error text for the followup prompt.
 * @param {string} message
 */
export function clipFailure(message, max = 240) {
  if (typeof message !== 'string') return ''
  return message.length <= max ? message : `${message.slice(0, max - 1)}…`
}

/**
 * Followup body sent as the next user message after a terminal transport failure.
 * @param {string} code
 * @param {string} message
 */
export function followupText(code, message) {
  const detail = clipFailure(message)
  return `The previous turn failed with a retryable ${code} error${detail ? `: ${detail}` : ''}. `
    + 'Continue the task from exactly where it stopped. Do not repeat completed work, '
    + 'and do not apologize for the interruption.'
}

/**
 * ZCode-style resume after the model hit the output-token ceiling.
 * DSH ends that turn as `max-tokens` (a successful finish, not an error),
 * so this is a new-turn followup, not an `agent/request-error` retry.
 */
export const MAX_TOKENS_CONTINUE_PROMPT = Object.freeze(
  'Output token limit hit. Resume directly. No apology, no recap of what you were doing. '
  + 'Pick up mid-thought if that is where the cut happened. '
  + 'Break remaining work into smaller pieces. '
  + 'Prefer one tool call or one file chunk at a time.',
)

/**
 * @param {{ type?: unknown, data?: { reason?: { kind?: unknown } } }} event
 * @returns {boolean}
 */
export function isMaxTokensTurnEnd(event) {
  if (event === null || typeof event !== 'object') return false
  if (event.type !== 'turn/end') return false
  return event.data?.reason?.kind === 'max-tokens'
}

/**
 * Followup body after a max-tokens turn. Later streaks push smaller steps
 * and, eventually, an explicit compact/split suggestion so a 1M-context
 * session cannot silently loop full-file rewrites.
 * @param {number} streak one-based count of consecutive max-tokens turns
 */
export function maxTokensFollowupText(streak) {
  const n = Number.isSafeInteger(streak) && streak > 0 ? streak : 1
  if (n >= 6) {
    return MAX_TOKENS_CONTINUE_PROMPT
      + ` This is automatic continue #${n} after an output-token cut. `
      + 'Before more output, write a short remaining-work checklist to a file, '
      + 'then execute only the next checkbox. Consider /compact or a fresh session '
      + 'seeded with that checklist if context pressure is high.'
  }
  if (n >= 3) {
    return MAX_TOKENS_CONTINUE_PROMPT
      + ' Stop rewriting large artifacts from scratch. Append or patch only the remaining piece.'
  }
  return MAX_TOKENS_CONTINUE_PROMPT
}
