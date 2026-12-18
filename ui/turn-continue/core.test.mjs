// Unit gate for turn-continue pure decisions. Run: node core.test.mjs
import assert from 'node:assert/strict'
import {
  ContinueBudget,
  FollowupBudget,
  MAX_TOKENS_CONTINUE_PROMPT,
  attemptKey,
  followupText,
  isMaxTokensTurnEnd,
  isRetryableFailure,
  maxTokensFollowupText,
  nextDelay,
} from './core.mjs'

let passed = 0
function ok(name, fn) {
  fn()
  passed++
  console.log(`ok ${passed} - ${name}`)
}

ok('transport / timeout / server are retryable', () => {
  for (const code of ['TRANSPORT', 'TIMEOUT', 'SERVER', 'STREAM_CLOSED', 'EMPTY_RESPONSE', 'RATE_LIMIT']) {
    assert.equal(isRetryableFailure({ code, message: 'x' }), true, code)
  }
})

ok('abort / auth / quota / context never continue', () => {
  for (const code of [
    'ABORTED',
    'AUTH',
    'QUOTA',
    'ACCOUNT_QUOTA',
    'MISSING_CREDENTIAL',
    'INVALID_CREDENTIAL',
    'CONTEXT_WINDOW_EXCEEDED',
    'IMAGE_OFFLOAD_REQUIRED',
  ]) {
    assert.equal(isRetryableFailure({ code, message: 'x' }), false, code)
  }
  // even if someone puts ABORTED in codes
  assert.equal(isRetryableFailure({ code: 'ABORTED' }, ['ABORTED']), false)
})

ok('unknown / missing codes are not retryable', () => {
  assert.equal(isRetryableFailure({ code: 'UNKNOWN' }), false)
  assert.equal(isRetryableFailure({}), false)
  assert.equal(isRetryableFailure(null), false)
  assert.equal(isRetryableFailure({ code: 'NOT_IN_LIST' }), false)
})

ok('custom codes list is honored', () => {
  assert.equal(isRetryableFailure({ code: 'MY_GATEWAY_BLIP' }, ['MY_GATEWAY_BLIP']), true)
  assert.equal(isRetryableFailure({ code: 'MY_GATEWAY_BLIP' }), false)
})

ok('nextDelay doubles and caps, jitter stays in range', () => {
  const backoff = { initialDelayMs: 2000, maxDelayMs: 30000, jitterRatio: 0 }
  assert.equal(nextDelay(backoff, 1, () => 0.5), 2000)
  assert.equal(nextDelay(backoff, 2, () => 0.5), 4000)
  assert.equal(nextDelay(backoff, 3, () => 0.5), 8000)
  assert.equal(nextDelay(backoff, 4, () => 0.5), 16000)
  assert.equal(nextDelay(backoff, 5, () => 0.5), 30000)
  assert.equal(nextDelay(backoff, 20, () => 0.5), 30000)
  // jitterRatio 0.5 maps random 0..1 onto 0.5x..1.5x
  const jittered = { initialDelayMs: 1000, maxDelayMs: 10000, jitterRatio: 0.5 }
  assert.equal(nextDelay(jittered, 1, () => 0), 500)
  assert.equal(nextDelay(jittered, 1, () => 1), 1500)
  assert.equal(nextDelay(jittered, 1, () => 0.5), 1000)
  // jitterRatio 1 maps onto 0..2x
  const full = { initialDelayMs: 1000, maxDelayMs: 10000, jitterRatio: 1 }
  assert.equal(nextDelay(full, 1, () => 0), 0)
  assert.equal(nextDelay(full, 1, () => 1), 2000)
})

ok('continue budget grants then exhausts', () => {
  const budget = new ContinueBudget(2)
  const key = attemptKey('session-x', 3, 7)
  assert.equal(key, 'session-x/3/7')
  assert.equal(budget.take(key), true)
  assert.equal(budget.peek(key), 1)
  assert.equal(budget.take(key), true)
  assert.equal(budget.take(key), false)
  assert.equal(budget.peek(key), 2)
  // zero budget never grants
  const none = new ContinueBudget(0)
  assert.equal(none.take(key), false)
})

ok('continue budget retain drops stale keys', () => {
  const budget = new ContinueBudget(4)
  budget.take('a')
  budget.take('b')
  budget.retain(['a'])
  assert.equal(budget.peek('a'), 1)
  assert.equal(budget.peek('b'), 0)
})

ok('followup budget windows and exhausts', () => {
  const now = 1_000_000
  const budget = new FollowupBudget(2, 60_000)
  assert.equal(budget.take('s', now), true)
  assert.equal(budget.take('s', now + 1000), true)
  assert.equal(budget.take('s', now + 2000), false)
  assert.equal(budget.peekCount('s', now + 2000), 2)
  // old samples fall out of the window
  assert.equal(budget.take('s', now + 61_000), true)
  assert.equal(budget.peekCount('s', now + 61_000), 1)
})

ok('zero followup budget never grants', () => {
  const budget = new FollowupBudget(0, 60_000)
  assert.equal(budget.take('s'), false)
})

ok('followupText includes code and clips long messages', () => {
  const long = 'x'.repeat(500)
  const text = followupText('TRANSPORT', long)
  assert.match(text, /TRANSPORT/)
  assert.ok(text.includes('…'))
  assert.ok(text.length < 500)
  assert.match(followupText('TIMEOUT', ''), /TIMEOUT error/)
})

ok('max-tokens turn/end is detected, other endings are not', () => {
  assert.equal(isMaxTokensTurnEnd({ type: 'turn/end', data: { reason: { kind: 'max-tokens' } } }), true)
  assert.equal(isMaxTokensTurnEnd({ type: 'turn/end', data: { reason: { kind: 'completed' } } }), false)
  assert.equal(isMaxTokensTurnEnd({ type: 'turn/end', data: { reason: { kind: 'aborted' } } }), false)
  assert.equal(isMaxTokensTurnEnd({ type: 'assistant/message' }), false)
  assert.equal(isMaxTokensTurnEnd({}), false)
  assert.equal(isMaxTokensTurnEnd(null), false)
  assert.equal(isMaxTokensTurnEnd(undefined), false)
})

ok('max-tokens followup escalates with streak and stays resume-first', () => {
  const first = maxTokensFollowupText(1)
  assert.match(first, /Output token limit hit/)
  assert.match(first, /Resume directly/)
  assert.match(first, /no apology/i)
  assert.match(first, /smaller pieces/)
  assert.doesNotMatch(first, /compact/)
  const three = maxTokensFollowupText(3)
  assert.match(three, /Append or patch only/)
  const six = maxTokensFollowupText(6)
  assert.match(six, /automatic continue #6/)
  assert.match(six, /\/compact/)
  assert.ok(MAX_TOKENS_CONTINUE_PROMPT.length > 40)
})

console.log(`\n${passed} assertions passed`)
