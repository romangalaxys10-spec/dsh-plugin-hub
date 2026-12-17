/**
 * Browser half of turn-continue.
 *
 * Replaces the shipped `turn-error` Chat node renderer with the same status
 * row plus an Auto retry control. The control sends one queued continuation
 * prompt through the live Session binding, so a failed turn can be resumed
 * without retyping it. Cancellation, sign-out, and process-interrupt rows
 * keep the stopped summary and still offer the button, because those are
 * exactly the turns a user most often wants to resume.
 */
window.__ModuleLoader__.load({
  id: '@local/turn-continue',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const CONTINUE_TEXT = 'Continue from the failed turn. Resume exactly where you stopped; do not repeat completed work.'

    function useLang() {
      try {
        const lang = typeof navigator !== 'undefined' ? navigator.language : 'en'
        return typeof lang === 'string' && lang.toLowerCase().startsWith('zh') ? 'zh' : 'en'
      } catch { return 'en' }
    }

    const COPY = {
      en: {
        retry: 'Auto retry',
        retrying: 'Retrying…',
        failed: 'Retry failed',
        stopped: 'Turn stopped',
        hint: 'Send a continuation prompt',
      },
      zh: {
        retry: '自动重试',
        retrying: '重试中…',
        failed: '重试失败',
        stopped: '本轮已停止',
        hint: '发送续跑提示',
      },
    }

    function isRunning(snapshot) {
      return snapshot?.running === true
    }

    function TurnErrorWithRetry(ctx) {
      return function TurnErrorWithRetry(props) {
        const node = props?.node?.data ?? props?.node ?? {}
        const t = typeof props?.t === 'function' ? props.t : null
        const sessionId = props?.sessionId
        const useSession = props?.useSession
        const lang = useLang()
        const copy = COPY[lang]
        const [pending, setPending] = React.useState(false)
        const [error, setError] = React.useState(null)

        const running = React.useMemo(() => {
          if (typeof useSession !== 'function') return false
          try {
            return isRunning(useSession(snapshot => snapshot))
          } catch { return false }
        }, [useSession])

        const code = typeof node.code === 'string' ? node.code : undefined
        const message = typeof node.message === 'string' && node.message.length > 0
          ? node.message
          : 'The turn failed.'
        const title = code === 'ACCOUNT_SIGNED_OUT' || code === 'INTERRUPTED'
          ? (t ? t('message.taskStopped') : copy.stopped)
          : (t ? t('message.turnError') : 'This turn failed')

        const disabled = pending || running || typeof sessionId !== 'string' || sessionId.length === 0

        async function retry() {
          if (disabled) return
          setPending(true)
          setError(null)
          try {
            const binding = ctx.sessions.binding(sessionId)
            if (!binding) throw new Error('session is not bound')
            const result = await binding.session.prompt(
              [{ type: 'text', text: CONTINUE_TEXT }],
              'queue',
            )
            if (result && result.ok === false) {
              throw new Error(result.error?.message ?? String(result.error?.code ?? 'prompt refused'))
            }
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause))
          } finally {
            setPending(false)
          }
        }

        const row = {
          display: 'grid',
          gridTemplateColumns: '10px minmax(0, 1fr) auto',
          gap: '8px',
          alignItems: 'start',
          padding: '2px 0',
          fontSize: 'var(--dsh-content-font-size-secondary, 13px)',
          lineHeight: 'calc(20px + var(--dsh-content-font-delta-secondary, 0px))',
        }
        const dot = {
          width: '8px',
          height: '8px',
          marginTop: '6px',
          borderRadius: '50%',
          background: 'var(--dsw-alias-state-error-primary, #d64545)',
        }
        const copyBox = { minWidth: 0, overflowWrap: 'anywhere' }
        const titleStyle = {
          marginRight: '6px',
          color: 'var(--dsw-alias-state-error-primary, #d64545)',
          fontWeight: 600,
        }
        const msgStyle = { color: 'var(--dsw-alias-label-secondary, inherit)' }
        const codeStyle = {
          color: 'var(--dsw-alias-label-tertiary, inherit)',
          font: 'var(--dsw-font-markdown-code-block-small, 12px monospace)',
        }
        const btn = {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          padding: '3px 10px',
          borderRadius: '999px',
          border: '1px solid var(--dsw-border-subtle, rgba(128,128,128,0.35))',
          background: 'var(--dsw-fill-subtle, transparent)',
          color: 'var(--dsw-alias-label-primary, inherit)',
          font: 'inherit',
          fontSize: '12px',
          lineHeight: '16px',
          cursor: disabled ? 'default' : 'pointer',
          opacity: disabled ? 0.55 : 1,
          whiteSpace: 'nowrap',
          alignSelf: 'center',
        }

        const children = [
          h('span', { key: 'dot', style: dot, 'aria-hidden': true }),
          h('div', { key: 'copy', style: copyBox }, [
            h('span', { key: 'title', style: titleStyle }, title),
            h('span', { key: 'msg', style: msgStyle }, message),
            error !== null
              ? h('div', { key: 'err', style: { ...msgStyle, color: 'var(--dsw-alias-state-error-primary, #d64545)' } },
                `${copy.failed}: ${error}`)
              : null,
          ]),
          h('button', {
            key: 'retry',
            type: 'button',
            style: btn,
            title: copy.hint,
            disabled,
            onClick: () => { void retry() },
          }, pending ? copy.retrying : copy.retry),
        ]
        if (code !== undefined) {
          // Keep the shipped code badge by folding it into the copy block.
          children[1] = h('div', { key: 'copy', style: copyBox }, [
            h('span', { key: 'title', style: titleStyle }, title),
            h('span', { key: 'msg', style: msgStyle }, message),
            ' ',
            h('code', { key: 'code', style: codeStyle }, code),
            error !== null
              ? h('div', { key: 'err', style: { ...msgStyle, color: 'var(--dsw-alias-state-error-primary, #d64545)' } },
                `${copy.failed}: ${error}`)
              : null,
          ])
        }
        return h('div', { role: 'status', style: row }, children)
      }
    }

    return {
      inject: ['slots', 'sessions'],
      apply(ctx) {
        const Component = TurnErrorWithRetry(ctx)
        ctx.slots.inject('conversation.chat.node', () => ctx.slots.register({
          name: 'conversation.chat.node',
          key: 'turn-error',
          locale: 'chat',
        }, Component))
      },
    }
  },
})
