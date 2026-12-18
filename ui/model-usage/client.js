// Model usage left-sidebar panel. Data from /api/model-usage/* on the Host.
window.__ModuleLoader__.load({
  id: '@local/model-usage',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useMemo } = React

    const PANEL_ID = 'usage'
    const doFetch = globalThis.fetch.bind(globalThis)

    function apiUrl(path, params) {
      const url = new URL(`api/model-usage/${path}`, document.baseURI)
      const pageToken = new URLSearchParams(location.search).get('token')
      if (pageToken) url.searchParams.set('token', pageToken)
      if (params) {
        const qs = new URLSearchParams()
        for (const [k, v] of Object.entries(params)) {
          if (v !== undefined && v !== null && v !== '') qs.set(k, String(v))
        }
        url.search = qs.toString()
      }
      return url.href
    }

    async function getJson(path, params, signal) {
      const res = await doFetch(apiUrl(path, params), {
        method: 'GET',
        credentials: 'same-origin',
        signal,
        headers: { accept: 'application/json' },
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`)
      return res.json()
    }

    function fmt(n) {
      if (!Number.isFinite(n)) return '0'
      if (n >= 1_000_000_000) return (n / 1e9).toFixed(n >= 1e10 ? 1 : 2) + 'B'
      if (n >= 1_000_000) return (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + 'M'
      if (n >= 10_000) return (n / 1e3).toFixed(1) + 'k'
      return n.toLocaleString()
    }

    function pct(part, total) {
      if (!total) return '0%'
      return Math.round((part / total) * 100) + '%'
    }

    function shortModel(key) {
      // provider/model -> model (provider)
      const i = key.indexOf('/')
      if (i < 0) return key
      const provider = key.slice(0, i)
      const model = key.slice(i + 1)
      return `${model} (${provider})`
    }

    const css = {
      page: {
        display: 'flex', flexDirection: 'column', height: '100%',
        minHeight: 0, color: 'inherit', background: 'transparent',
        fontFamily: 'inherit',
      },
      header: {
        display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
        padding: '12px 16px', borderBottom: '1px solid rgba(128,128,128,0.18)',
      },
      title: { fontSize: 16, fontWeight: 650, letterSpacing: 0.2 },
      sub: { fontSize: 12, opacity: 0.6 },
      tabs: { display: 'flex', gap: 4, marginLeft: 'auto' },
      tab: {
        padding: '5px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 12,
        border: '1px solid rgba(128,128,128,0.25)',
        background: 'transparent', color: 'inherit',
      },
      tabActive: {
        padding: '5px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 12,
        border: 'none', background: '#3964FE', color: '#fff', fontWeight: 600,
      },
      body: { flex: 1, overflowY: 'auto', padding: '12px 16px 24px', display: 'flex', flexDirection: 'column', gap: 16 },
      cards: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 },
      card: {
        padding: '10px 12px', borderRadius: 10,
        border: '1px solid rgba(128,128,128,0.18)',
        background: 'rgba(128,128,128,0.06)',
      },
      cardLabel: { fontSize: 11, opacity: 0.65, marginBottom: 4 },
      cardValue: { fontSize: 18, fontWeight: 700, fontVariantNumeric: 'tabular-nums' },
      cardSub: { fontSize: 11, opacity: 0.55, marginTop: 2 },
      section: { fontSize: 13, fontWeight: 650, marginTop: 4 },
      table: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
      th: {
        textAlign: 'right', padding: '6px 8px', fontWeight: 600, opacity: 0.65,
        borderBottom: '1px solid rgba(128,128,128,0.18)', whiteSpace: 'nowrap',
      },
      thLeft: { textAlign: 'left' },
      td: {
        textAlign: 'right', padding: '6px 8px',
        fontVariantNumeric: 'tabular-nums',
        borderBottom: '1px solid rgba(128,128,128,0.08)', whiteSpace: 'nowrap',
      },
      tdLeft: { textAlign: 'left', maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      bar: {
        height: 4, borderRadius: 2, background: '#3964FE', minWidth: 2,
      },
      note: { fontSize: 11, opacity: 0.55, lineHeight: 1.4 },
      btn: {
        padding: '5px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 12,
        border: '1px solid rgba(128,128,128,0.25)',
        background: 'rgba(128,128,128,0.08)', color: 'inherit',
      },
      empty: { padding: 24, textAlign: 'center', opacity: 0.6, fontSize: 13 },
      err: { padding: 12, fontSize: 12, color: '#ef4444' },
    }

    function StatCard({ label, value, sub }) {
      return h('div', { style: css.card },
        h('div', { style: css.cardLabel }, label),
        h('div', { style: css.cardValue }, value),
        sub ? h('div', { style: css.cardSub }, sub) : null,
      )
    }

    function Bar({ part, total }) {
      const w = total > 0 ? Math.max(2, Math.round((part / total) * 72)) : 0
      return h('div', { style: { width: 72, background: 'rgba(128,128,128,0.15)', borderRadius: 3, overflow: 'hidden' } },
        h('div', { style: { ...css.bar, width: w } }))
    }

    function toMarkdown(data) {
      const t = data.totals
      const lines = []
      lines.push(`# Model usage (${data.days === 0 ? 'all time' : `last ${data.days} day(s)`})`)
      lines.push('')
      lines.push(`Requests: ${t.requests}  ·  Sessions: ${data.sessionCount}  ·  Models: ${data.modelCount}`)
      lines.push(`Uncached in: ${t.inputTokens}  ·  Cache read: ${t.cacheReadTokens}  ·  Cache write: ${t.cacheWriteTokens}`)
      lines.push(`Output: ${t.outputTokens}  ·  Total: ${t.totalTokens}  ·  Peak prompt: ${t.peakPromptTokens}`)
      lines.push('')
      lines.push('## By model')
      lines.push('')
      lines.push('| Model | Req | Uncached in | Cache read | Output | Total |')
      lines.push('|---|---:|---:|---:|---:|---:|')
      for (const m of data.models) {
        lines.push(`| ${m.key} | ${m.requests} | ${m.inputTokens} | ${m.cacheReadTokens} | ${m.outputTokens} | ${m.totalTokens} |`)
      }
      lines.push('')
      lines.push('## By day')
      lines.push('')
      lines.push('| Day | Req | Uncached in | Cache read | Output | Total |')
      lines.push('|---|---:|---:|---:|---:|---:|')
      for (const d of data.days) {
        lines.push(`| ${d.key} | ${d.requests} | ${d.inputTokens} | ${d.cacheReadTokens} | ${d.outputTokens} | ${d.totalTokens} |`)
      }
      return lines.join('\n')
    }

    function UsagePage(props) {
      const close = typeof props?.close === 'function' ? props.close : null
      const [range, setRange] = useState(7)
      const [data, setData] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [copied, setCopied] = useState(false)

      const load = useCallback(async (days, signal) => {
        setLoading(true)
        setError('')
        try {
          const next = await getJson('summary', { days }, signal)
          setData(next)
        } catch (e) {
          if (e?.name !== 'AbortError') setError(e?.message || 'failed')
        } finally {
          setLoading(false)
        }
      }, [])

      useEffect(() => {
        const ac = new AbortController()
        load(range, ac.signal)
        return () => ac.abort()
      }, [range, load])

      const refresh = useCallback(() => {
        setLoading(true)
        doFetch(apiUrl('refresh'), { method: 'POST', credentials: 'same-origin' })
          .then((r) => r.json())
          .then(() => load(range))
          .catch((e) => setError(e?.message || 'refresh failed'))
      }, [range, load])

      const copy = useCallback(() => {
        if (!data) return
        const md = toMarkdown(data)
        void navigator.clipboard?.writeText(md)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }, [data])

      const t = data?.totals
      const maxModel = data?.models?.[0]?.totalTokens ?? 0

      return h('div', { style: css.page },
        h('div', { style: css.header },
          h('div', {},
            h('div', { style: css.title }, 'Model usage'),
            h('div', { style: css.sub },
              data
                ? `${data.sessionCount} sessions · ${data.modelCount} models · scanned ${data.scanned}`
                : 'local session logs'),
          ),
          h('div', { style: css.tabs },
            [[0, 'All'], [1, 'Today'], [7, '7d'], [30, '30d']].map(([days, label]) =>
              h('button', {
                key: label,
                style: range === days ? css.tabActive : css.tab,
                onClick: () => setRange(days),
              }, label),
            ),
          ),
          h('button', { style: css.btn, onClick: refresh, disabled: loading }, loading ? '…' : 'Refresh'),
          h('button', { style: css.btn, onClick: copy, disabled: !data }, copied ? 'Copied' : 'MD'),
          close ? h('button', { style: css.btn, onClick: close }, 'Close') : null,
        ),
        h('div', { style: css.body },
          error ? h('div', { style: css.err }, error) : null,
          loading && !data ? h('div', { style: css.empty }, 'Scanning session logs…') : null,
          data && t ? (
            h(React.Fragment, null,
              h('div', { style: css.cards },
                h(StatCard, { label: 'Requests', value: fmt(t.requests), sub: `${data.sessionCount} sessions` }),
                h(StatCard, { label: 'Uncached in', value: fmt(t.inputTokens), sub: pct(t.inputTokens, t.totalTokens) }),
                h(StatCard, { label: 'Cache read', value: fmt(t.cacheReadTokens), sub: pct(t.cacheReadTokens, t.totalTokens) }),
                h(StatCard, { label: 'Output', value: fmt(t.outputTokens), sub: pct(t.outputTokens, t.totalTokens) }),
                h(StatCard, { label: 'Total', value: fmt(t.totalTokens), sub: `peak ${fmt(t.peakPromptTokens)}` }),
              ),
              h('div', { style: css.note },
                'Cache-read tokens are billed cheaper on coding plans. Uncached in is the non-cached prompt. Peak is the largest single prompt (input + cache).'),
              t.requests === 0
                ? h('div', { style: css.empty }, 'No usage in this window.')
                : null,

              data.models.length > 0
                ? h('div', { style: css.section }, 'By model')
                : null,
              data.models.length > 0
                ? h('table', { style: css.table },
                    h('thead', {},
                      h('tr', {},
                        h('th', { style: css.thLeft }, 'Model'),
                        h('th', { style: css.th }, 'Req'),
                        h('th', { style: css.th }, 'Uncached'),
                        h('th', { style: css.th }, 'Cache'),
                        h('th', { style: css.th }, 'Out'),
                        h('th', { style: css.th }, 'Total'),
                        h('th', { style: css.th }, ''),
                      ),
                    ),
                    h('tbody', {},
                      data.models.map((m) =>
                        h('tr', { key: m.key },
                          h('td', { style: css.tdLeft, title: m.key }, shortModel(m.key)),
                          h('td', { style: css.td }, fmt(m.requests)),
                          h('td', { style: css.td }, fmt(m.inputTokens)),
                          h('td', { style: css.td }, fmt(m.cacheReadTokens)),
                          h('td', { style: css.td }, fmt(m.outputTokens)),
                          h('td', { style: css.td }, h('strong', {}, fmt(m.totalTokens))),
                          h('td', { style: css.td }, h(Bar, { part: m.totalTokens, total: maxModel })),
                        ),
                      ),
                    ),
                  )
                : null,

              data.days.length > 0
                ? h('div', { style: css.section }, 'By day')
                : null,
              data.days.length > 0
                ? h('table', { style: css.table },
                    h('thead', {},
                      h('tr', {},
                        h('th', { style: css.thLeft }, 'Day'),
                        h('th', { style: css.th }, 'Req'),
                        h('th', { style: css.th }, 'Uncached'),
                        h('th', { style: css.th }, 'Cache'),
                        h('th', { style: css.th }, 'Out'),
                        h('th', { style: css.th }, 'Total'),
                      ),
                    ),
                    h('tbody', {},
                      data.days.slice(0, 31).map((d) =>
                        h('tr', { key: d.key },
                          h('td', { style: css.tdLeft }, d.key),
                          h('td', { style: css.td }, fmt(d.requests)),
                          h('td', { style: css.td }, fmt(d.inputTokens)),
                          h('td', { style: css.td }, fmt(d.cacheReadTokens)),
                          h('td', { style: css.td }, fmt(d.outputTokens)),
                          h('td', { style: css.td }, h('strong', {}, fmt(d.totalTokens))),
                        ),
                      ),
                    ),
                  )
                : null,

              data.sessions.length > 0
                ? h('div', { style: css.section }, 'Top sessions')
                : null,
              data.sessions.length > 0
                ? h('table', { style: css.table },
                    h('thead', {},
                      h('tr', {},
                        h('th', { style: css.thLeft }, 'Session'),
                        h('th', { style: css.th }, 'Project'),
                        h('th', { style: css.th }, 'Req'),
                        h('th', { style: css.th }, 'Total'),
                      ),
                    ),
                    h('tbody', {},
                      data.sessions.map((s) =>
                        h('tr', { key: s.key },
                          h('td', { style: css.tdLeft, title: s.title }, s.title || s.key),
                          h('td', { style: css.tdLeft }, s.project),
                          h('td', { style: css.td }, fmt(s.requests)),
                          h('td', { style: css.td }, fmt(s.totalTokens)),
                        ),
                      ),
                    ),
                  )
                : null,
            )
          ) : null,
        ),
      )
    }

    function UsageIcon() {
      return h('svg', {
        viewBox: '0 0 36 36', width: 20, height: 20, 'aria-hidden': true,
        style: { display: 'block' },
      },
        h('rect', { x: 6, y: 18, width: 5, height: 12, rx: 1.5, fill: 'currentColor', opacity: 0.7 }),
        h('rect', { x: 14, y: 12, width: 5, height: 18, rx: 1.5, fill: 'currentColor', opacity: 0.85 }),
        h('rect', { x: 22, y: 6, width: 5, height: 24, rx: 1.5, fill: 'currentColor' }),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        // Sidebar panel (optional second surface).
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 18,
          label: 'Usage',
        }, UsageIcon))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, UsagePage))
        // Settings section — the surface the user asked for.
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'model-usage',
          order: 80,
          label: 'Model usage',
        }, UsagePage))
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: 'model-usage',
          order: 80,
          label: 'Model usage',
        }, UsageIcon))
      },
    }
  },
})
