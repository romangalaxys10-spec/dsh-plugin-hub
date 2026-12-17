# Turn auto-continue

Connection failures such as `Connection error.: AggregateError (ETIMEDOUT)` close a
turn after the provider retry policy is exhausted (five attempts by default). This
bundle adds two recovery layers and a manual control, without changing the agent
loop or the provider retry schema.

## What it does

1. **Extra continues on the same step.** After `dsh-llm-retry` gives up, this
   plugin waits out a longer local backoff (default 2s doubling to 30s, up to
   six extra attempts) and returns `{ kind: 'retry' }` on `agent/request-error`.
   The loop then re-derives the same step and sends the request again.
2. **One followup turn.** If the turn still closes with a retryable code, the
   plugin queues a short continuation user message. Durable history is intact,
   so the model resumes from the last committed step. A sliding 30-minute
   window (five followups by default) stops a long outage from looping.
3. **Auto retry button.** The Client half replaces the `turn-error` chat row
   with the same status line plus **Auto retry**. Clicking it sends a queued
   continuation prompt on the live Session.

## Never continued

`ABORTED`, auth, sign-in, quota (`QUOTA` / `ACCOUNT_QUOTA`), context window
exceeded, image offload, and invalid credentials stay terminal. User or parent
cancellation is never retried.

## Config

All fields are optional; defaults are shown.

```yaml
- id: turn-continue
  name: '@local/turn-continue'
  config:
    enabled: true
    maxContinues: 6
    initialDelayMs: 2000
    maxDelayMs: 30000
    jitterRatio: 0.2
    codes: [TRANSPORT, TIMEOUT, SERVER, STREAM_CLOSED, EMPTY_RESPONSE, RATE_LIMIT, MALFORMED_RESPONSE]
    autoFollowup: true
    followupDelayMs: 2000
    maxFollowups: 5
    followupWindowMs: 1800000
```

Set `autoFollowup: false` if you only want the button. Set `maxContinues: 0`
to skip same-step extra continues and rely on followup plus the button.

## Limitations

- The followup is a real user message. It appears in the transcript.
- Extra continues reuse the same step, so a provider that is hard-down still
  spends the extra attempts before the followup (or the button) takes over.
- The button needs a bound Session; it is disabled while that Session is
  already running a turn.
