/**
 * Browser half of Visual Browser.
 *
 * Registers one right-Sidebar page kind that embeds the local agent-browser
 * dashboard (http://localhost:4848) so the user can watch the agent control
 * Chrome while chatting. The plugin owns its tab type, body, title, auto-open
 * subscription, and teardown: unloading closes only this kind's occurrences.
 */
window.__ModuleLoader__.load({
  id: '@dsh-local/view-62403706-d9d9-4289-a606-69b96ba04970',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const PKG_ID = '@dsh-local/view-62403706-d9d9-4289-a606-69b96ba04970'
    const KIND = 'view-62403706/visual-browser'
    const NS = 'visualBrowser'
    const DASHBOARD_URL = 'http://localhost:4848'
    const STANDALONE_URL = 'http://localhost:4848'
    const STYLE_ID = 'vb62403706-style'
    const AUTO_OPEN_QUERY = '(width > 768px)'
    const PROBE_TIMEOUT_MS = 4000
    const RETRY_POLL_MS = 4000

    const EN = {
      'tab.title': 'Visual Browser',
      'guide.title': 'Visual Browser',
      'guide.description': 'Watch the agent control Chrome',
      'type.label': 'Visual Browser',
      'status.live': 'Live',
      'status.connecting': 'Connecting',
      'status.offline': 'Offline',
      'reload': 'Reload dashboard',
      'external': 'Open dashboard in a new tab',
      'frame.title': 'agent-browser dashboard',
      'offline.title': 'Dashboard isn’t running',
      'offline.hint': 'Start the dashboard, then retry. This panel embeds http://localhost:4848 only.',
      'offline.commandLabel': 'Start command',
      'retry': 'Retry',
      'loading': 'Loading dashboard…',
      'embed.hint': 'Live mirror of the agent’s Chrome. Click in the panel to interact.',
      'viewport.label': 'Viewport',
      'viewport.phone': 'Phone',
      'viewport.tablet': 'Tablet',
      'viewport.desktop': 'Desktop',
    }

    const ZH = {
      'tab.title': '可视化浏览器',
      'guide.title': '可视化浏览器',
      'guide.description': '实时观看智能体操控 Chrome',
      'type.label': '可视化浏览器',
      'status.live': '已连接',
      'status.connecting': '连接中',
      'status.offline': '未启动',
      'reload': '重新加载仪表盘',
      'external': '在新标签页打开仪表盘',
      'frame.title': 'agent-browser 仪表盘',
      'offline.title': '仪表盘未运行',
      'offline.hint': '请先启动仪表盘，然后重试。此面板仅内嵌 http://localhost:4848。',
      'offline.commandLabel': '启动命令',
      'retry': '重试',
      'loading': '正在加载仪表盘…',
      'embed.hint': '实时画面为智能体操控的 Chrome。点击面板即可操作。',
      'viewport.label': '视口',
      'viewport.phone': '手机',
      'viewport.tablet': '平板',
      'viewport.desktop': '桌面',
    }

    const CSS = `
.vb62403706-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--dsw-alias-bg-base, transparent);
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  line-height: 1.45;
}
.vb62403706-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, transparent);
  flex: none;
  min-width: 0;
}
.vb62403706-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--dsw-alias-state-idle-primary, #8a94a3);
}
.vb62403706-dot[data-state="live"] {
  background: var(--dsw-alias-state-success-primary, #22a06b);
}
.vb62403706-dot[data-state="connecting"] {
  background: var(--dsw-alias-state-warn-primary, #d97706);
  animation: vb62403706-pulse 1.2s ease-in-out infinite;
}
.vb62403706-dot[data-state="offline"] {
  background: var(--dsw-alias-state-error-primary, #d64545);
}
@keyframes vb62403706-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}
@media (prefers-reduced-motion: reduce) {
  .vb62403706-dot[data-state="connecting"] { animation: none; }
}
.vb62403706-state {
  flex: none;
  color: var(--dsw-alias-label-secondary, inherit);
  white-space: nowrap;
}
.vb62403706-url {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-secondary, inherit);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  user-select: none;
}
.vb62403706-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.vb62403706-btn:hover { background: color-mix(in srgb, currentColor 12%, transparent); }
.vb62403706-btn:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, #4a65e8);
  outline-offset: 1px;
}
.vb62403706-btn:disabled { opacity: 0.4; cursor: default; }
.vb62403706-view {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
}
.vb62403706-frame {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  background: #111;
  object-fit: contain;
  cursor: crosshair;
}
.vb62403706-size {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 2px 6px;
  border-radius: 6px;
  background: rgba(0,0,0,0.55);
  color: #fff;
  font-size: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  pointer-events: none;
  user-select: none;
}
.vb62403706-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 16px;
  text-align: center;
  background: var(--dsw-alias-bg-base, transparent);
  color: var(--dsw-alias-label-secondary, inherit);
}
.vb62403706-emptyTitle {
  margin: 0;
  font-size: 13px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary, inherit);
}
.vb62403706-emptyHint {
  margin: 0;
  max-width: 36ch;
  overflow-wrap: anywhere;
}
.vb62403706-cmd {
  display: inline-block;
  max-width: 100%;
  overflow-wrap: anywhere;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2, color-mix(in srgb, currentColor 8%, transparent));
  color: var(--dsw-alias-label-primary, inherit);
  user-select: all;
}
.vb62403706-retry {
  margin-top: 4px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border: 0;
  border-radius: 8px;
  background: var(--dsw-alias-brand-primary, #4a65e8);
  color: var(--dsw-alias-bg-base, #fff);
  font-size: 12px;
  cursor: pointer;
}
.vb62403706-retry:hover { filter: brightness(1.08); }
.vb62403706-retry:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, #4a65e8);
  outline-offset: 2px;
}
.vb62403706-chip-icon {
  flex: none;
  vertical-align: -2px;
  margin-right: 4px;
}
.vb62403706-modes {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px 8px;
  flex: none;
  border-bottom: 1px solid var(--dsw-alias-border-l1, transparent);
}
.vb62403706-mode {
  flex: 1 1 0;
  min-width: 0;
  padding: 3px 6px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, inherit);
  font-size: 11px;
  line-height: 1.3;
  cursor: pointer;
  text-align: center;
}
.vb62403706-mode:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
.vb62403706-mode:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, #4a65e8);
  outline-offset: 1px;
}
.vb62403706-mode-on {
  background: var(--dsw-alias-bg-layer-2, color-mix(in srgb, currentColor 12%, transparent));
  color: var(--dsw-alias-label-primary, inherit);
  font-weight: 500;
}
`

    /** Shared 16 px monitor glyph; the owner supplies the accessible label. */
    function MonitorGlyph({ size = 16, className }) {
      return h('svg', {
        width: size,
        height: size,
        className,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.2,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('rect', { x: 1.75, y: 2.5, width: 12.5, height: 9.5, rx: 1.5 }),
      h('path', { d: 'M1.75 5.4h12.5' }),
      h('path', { d: 'M7.1 7.3l3.1 1.8-3.1 1.8z', fill: 'currentColor', stroke: 'none' }),
      h('path', { d: 'M5.4 14h5.2' }),
      h('path', { d: 'M8 12v2' }),
      )
    }

    function ReloadGlyph({ size = 14 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.3,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M13.2 8a5.2 5.2 0 1 1-1.6-3.75' }),
      h('path', { d: 'M13.4 2.6v2.6h-2.6' }),
      )
    }

    function ExternalGlyph({ size = 14 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.3,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
      },
      h('path', { d: 'M6.5 3.5H3.8A1.3 1.3 0 0 0 2.5 4.8v7.4a1.3 1.3 0 0 0 1.3 1.3h7.4a1.3 1.3 0 0 0 1.3-1.3V9.5' }),
      h('path', { d: 'M9.5 2.5h4v4' }),
      h('path', { d: 'M13.2 2.8 7.8 8.2' }),
      )
    }

    /** Guide-card glyph matching the bundle icon at icon size. */
    function GuideIcon(props) {
      const size = typeof props?.size === 'number' ? props.size : 16
      return h(MonitorGlyph, { size, className: props?.className })
    }

    function useTranslate(props, fallback) {
      return typeof props?.t === 'function' ? props.t : (key) => fallback[key] ?? key
    }

    async function fetchStreamInfo(signal) {
      const response = await fetch('/agent-browser/stream-info', {
        method: 'GET',
        cache: 'no-store',
        signal,
      })
      if (!response.ok) throw new Error(`stream-info ${response.status}`)
      const data = await response.json()
      if (!data || !Number.isFinite(data.port)) throw new Error('no stream port')
      return data
    }

    const VIEWPORT_MODES = [
      ['phone', 'viewport.phone'],
      ['tablet', 'viewport.tablet'],
      ['desktop', 'viewport.desktop'],
    ]

    async function applyViewportMode(mode) {
      const response = await fetch('/agent-browser/viewport', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ mode }),
      })
      if (!response.ok) throw new Error(`viewport ${response.status}`)
      return response.json()
    }

    /** One Sidebar occurrence: toolbar plus the embedded dashboard. */
    function VisualBrowserBody(props) {
      const t = useTranslate(props, EN)
      const useTabInfo = props?.useTabInfo
      const tabInfo = typeof useTabInfo === 'function' ? useTabInfo() : undefined
      const tab = tabInfo?.tab
      const [epoch, setEpoch] = React.useState(0)
      const [status, setStatus] = React.useState('connecting')
      const [mode, setMode] = React.useState('desktop')
      const [modeBusy, setModeBusy] = React.useState(false)
      const [pageUrl, setPageUrl] = React.useState('')
      const [frameSize, setFrameSize] = React.useState('')
      const canvasRef = React.useRef(null)
      const sockRef = React.useRef(null)
      const frameRef = React.useRef(null)

      const reload = React.useCallback(() => {
        setStatus('connecting')
        setEpoch((value) => value + 1)
      }, [])

      const changeMode = React.useCallback((next) => {
        if (next === mode || modeBusy) return
        setMode(next)
        setModeBusy(true)
        applyViewportMode(next)
          .catch(() => undefined)
          .finally(() => setModeBusy(false))
      }, [mode, modeBusy])

      React.useEffect(() => {
        if (typeof tab?.actions?.bindCommands !== 'function') return undefined
        return tab.actions.bindCommands({ refresh: reload })
      }, [tab?.actions, reload])

      React.useEffect(() => {
        if (tab?.signal instanceof AbortSignal && tab.signal.aborted) return undefined
        const controller = new AbortController()
        const onAbort = () => controller.abort()
        tab?.signal?.addEventListener?.("abort", onAbort)
        setStatus("connecting")
        // The dashboard is same-origin to its own WebSocket. Embedding it directly
        // on localhost:4848 lets its JS open that socket; DSH only hosts the frame.
        fetch("http://localhost:4848/", { mode: "no-cors", cache: "no-store", signal: controller.signal })
          .then(() => { if (!controller.signal.aborted) setStatus("live") })
          .catch(() => { if (!controller.signal.aborted) setStatus("offline") })
        const timer = setTimeout(() => {
          if (controller.signal.aborted) return
          controller.abort()
          setStatus((current) => (current === "connecting" ? "live" : current))
        }, 2500)
        return () => {
          clearTimeout(timer)
          controller.abort()
          tab?.signal?.removeEventListener?.("abort", onAbort)
        }
      }, [epoch, tab?.id])
      if (tab === undefined) {
        return h('div', { className: 'vb62403706-root' },
          h('div', { className: 'vb62403706-empty' },
            h('p', { className: 'vb62403706-emptyTitle' }, t('tab.title')),
          ),
        )
      }

      const statusText = t(`status.${status}`)

      return h('div', { className: 'vb62403706-root' },
        h('div', { className: 'vb62403706-bar' },
          h('span', {
            className: 'vb62403706-dot',
            'data-state': status,
            'aria-hidden': true,
          }),
          h('span', { className: 'vb62403706-state' }, statusText),
          h('span', { className: 'vb62403706-url', title: pageUrl || STANDALONE_URL }, pageUrl || STANDALONE_URL),
          h('button', {
            type: 'button',
            className: 'vb62403706-btn',
            'aria-label': t('reload'),
            title: t('reload'),
            onClick: reload,
          }, h(ReloadGlyph)),
          h('button', {
            type: 'button',
            className: 'vb62403706-btn',
            'aria-label': t('external'),
            title: t('external'),
            onClick: () => { window.open(STANDALONE_URL, '_blank', 'noopener,noreferrer') },
          }, h(ExternalGlyph)),
        ),
        h('div', { className: 'vb62403706-modes', role: 'group', 'aria-label': t('viewport.label') },
          VIEWPORT_MODES.map(([id, key]) => h('button', {
            key: id,
            type: 'button',
            className: 'vb62403706-mode' + (mode === id ? ' vb62403706-mode-on' : ''),
            'aria-pressed': mode === id,
            disabled: modeBusy,
            title: t(key),
            onClick: () => { changeMode(id) },
          }, t(key))),
        ),
        h('div', { className: 'vb62403706-view' },
          h('iframe', {
            key: epoch,
            className: 'vb62403706-frame',
            src: DASHBOARD_URL,
            title: t('frame.title'),
            allow: 'fullscreen; storage-access',
            onLoad: () => setStatus('live'),
          }),
          frameSize
            ? h('span', { className: 'vb62403706-size' }, frameSize)
            : null,
          status === 'offline'
            ? h('div', { className: 'vb62403706-empty', role: 'status' },
                h(MonitorGlyph, { size: 28 }),
                h('p', { className: 'vb62403706-emptyTitle' }, t('offline.title')),
                h('p', { className: 'vb62403706-emptyHint' }, t('offline.hint')),
                h('div', {},
                  h('span', { className: 'vb62403706-state' }, t('offline.commandLabel')),
                  ' ',
                  h('code', { className: 'vb62403706-cmd' }, 'agent-browser dashboard start'),
                ),
                h('button', {
                  type: 'button',
                  className: 'vb62403706-retry',
                  onClick: reload,
                }, t('retry')),
              )
            : null,
        ),
      )
    }

    /** Tab chip: monitor glyph plus the localized type name. */
    function VisualBrowserTitle(props) {
      const t = useTranslate(props, EN)
      return h(React.Fragment, null,
        h(MonitorGlyph, { size: 14, className: 'vb62403706-chip-icon' }),
        t('tab.title'),
      )
    }

    return {
      inject: ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight'],
      apply(ctx) {
        ctx.effect(() => {
          const owned = []
          const keep = (disposer) => {
            if (typeof disposer === 'function') owned.push(disposer)
            return disposer
          }
          const drop = () => {
            while (owned.length > 0) {
              try { owned.pop()() } catch { /* already gone */ }
            }
          }

          const previous = document.getElementById(STYLE_ID)
          if (previous !== null) previous.remove()
          const sheet = document.createElement('style')
          sheet.id = STYLE_ID
          sheet.textContent = CSS
          document.head.append(sheet)

          // A leftover namespace from an interrupted reload must not block activation.
          try { keep(ctx.locale.register(NS, 'en', EN)) } catch { /* already registered */ }
          try { keep(ctx.locale.register(NS, 'zh', ZH)) } catch { /* already registered */ }
          const t = ctx.locale.bind(NS)

          try {
            keep(ctx.sidebarRightTabs.register({
              id: PKG_ID,
              kind: KIND,
              priority: 'extension',
              keepMounted: true,
              title: () => t('tab.title'),
              guide: [{
                id: 'open',
                order: 28,
                title: () => t('guide.title'),
                description: () => t('guide.description'),
                icon: GuideIcon,
              }],
            }))
            keep(ctx.slots.inject('sidebar.right.pane.tab', () =>
              ctx.slots.register({
                name: 'sidebar.right.pane.tab',
                key: PKG_ID,
                locale: NS,
              }, VisualBrowserBody),
            ))
            keep(ctx.slots.inject('sidebar.right.pane.tab.title', () =>
              ctx.slots.register({
                name: 'sidebar.right.pane.tab.title',
                key: PKG_ID,
                locale: NS,
              }, VisualBrowserTitle),
            ))
          } catch (error) {
            drop()
            sheet.remove()
            throw error
          }

          const isOpenIn = (sessionId) => {
            const open = ctx.sidebarRight.openTabs.getSnapshot()
            return open.some((item) => item.sessionId === sessionId && item.kind === KIND)
          }

          const openOnce = (sessionId) => {
            let attempts = 0
            const tryOpen = () => {
              attempts += 1
              try {
                if (ctx.sidebarRight.mounted.getSnapshot() !== sessionId) return
                if (isOpenIn(sessionId)) return
                ctx.sidebarRight.openTab(KIND)
              } catch {
                // The seat may not have minted this Session's store yet.
                if (attempts < 25) setTimeout(tryOpen, 120)
              }
            }
            tryOpen()
          }

          const seen = new Set()
          const maybeOpen = (sessionId) => {
            if (typeof sessionId !== 'string' || sessionId.length === 0) return
            if (seen.has(sessionId)) return
            seen.add(sessionId)
            if (typeof matchMedia === 'function' && !matchMedia(AUTO_OPEN_QUERY).matches) return
            if (isOpenIn(sessionId)) return
            // Defer: `mounted` changes before the seat renders and mints the store.
            setTimeout(() => {
              if (ctx.sidebarRight.mounted.getSnapshot() !== sessionId) return
              if (isOpenIn(sessionId)) return
              openOnce(sessionId)
            }, 50)
          }

          const stopMounted = ctx.sidebarRight.mounted.subscribe(maybeOpen)
          maybeOpen(ctx.sidebarRight.mounted.getSnapshot())

          return () => {
            // Stop auto-open first so a late mounted event cannot reopen us.
            stopMounted()
            // Close only this kind's occurrences; leave every other tab alone.
            let open = []
            try { open = ctx.sidebarRight.openTabs.getSnapshot() } catch { open = [] }
            for (const item of open) {
              if (item.kind !== KIND) continue
              try { ctx.sidebarRight.closeIn(item.sessionId, item.tabId) } catch { /* already gone */ }
            }
            drop()
            sheet.remove()
          }
        }, 'visual-browser: lifetime')
      },
    }
  },
})
