// Model usage — graphical dashboard (donut, stacked bars, sparkline, gauges).
// Data from /api/model-usage/* on the Host. No chart libs; SVG + CSS only.
window.__ModuleLoader__.load({
  id: '@local/model-usage',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useMemo } = React

    const PANEL_ID = 'usage'
    const doFetch = globalThis.fetch.bind(globalThis)

    const C = {
      input: '#f59e0b',
      cache: '#3964FE',
      output: '#10b981',
      cacheWrite: '#a855f7',
      grid: 'rgba(128,128,128,0.18)',
      text: 'var(--dsw-alias-fg, inherit)',
      muted: 'rgba(128,128,128,0.65)',
      surface: 'var(--dsw-alias-surface, rgba(128,128,128,0.06))',
      border: 'var(--dsw-alias-border, rgba(128,128,128,0.18))',
      accent: '#3964FE',
    }
    const PALETTE = ['#3964FE', '#10b981', '#f59e0b', '#a855f7', '#ef4444', '#06b6d4', '#f97316', '#ec4899']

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
      return Math.round(n).toLocaleString()
    }

    function pct(part, total) {
      if (!total) return '0%'
      return Math.round((part / total) * 100) + '%'
    }

    function shortModel(key) {
      const i = key.indexOf('/')
      if (i < 0) return key
      const provider = key.slice(0, i)
      const model = key.slice(i + 1)
      return `${model}`
    }

    function providerOf(key) {
      const i = key.indexOf('/')
      return i < 0 ? '' : key.slice(0, i)
    }

    function modelColor(i) {
      return PALETTE[i % PALETTE.length]
    }

    function niceDay(key) {
      // 2026-12-18 -> Dec 18
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '')
      if (!m) return key
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    }

    // ---------- SVG pieces ----------

    function Donut({ totals, size = 168 }) {
      const parts = [
        { label: 'Uncached in', value: totals.inputTokens, color: C.input },
        { label: 'Cache read', value: totals.cacheReadTokens, color: C.cache },
        { label: 'Cache write', value: totals.cacheWriteTokens, color: C.cacheWrite },
        { label: 'Output', value: totals.outputTokens, color: C.output },
      ].filter((p) => p.value > 0)
      const total = totals.totalTokens || parts.reduce((s, p) => s + p.value, 0) || 1
      const r = size / 2 - 14
      const cx = size / 2
      const cy = size / 2
      const stroke = 18
      const circ = 2 * Math.PI * r
      let offset = 0
      const arcs = parts.map((p, i) => {
        const frac = p.value / total
        const len = frac * circ
        const dash = `${Math.max(0, len - 2)} ${circ - Math.max(0, len - 2)}`
        const rot = (offset / circ) * 360 - 90
        offset += len
        return { ...p, dash, rot, frac, i }
      })
      return h('div', { style: { display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' } },
        h('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}`, role: 'img', 'aria-label': 'Token mix donut' },
          h('circle', { cx, cy, r, fill: 'none', stroke: 'rgba(128,128,128,0.12)', strokeWidth: stroke }),
          arcs.map((a) =>
            h('circle', {
              key: a.label,
              cx, cy, r,
              fill: 'none',
              stroke: a.color,
              strokeWidth: stroke,
              strokeDasharray: a.dash,
              strokeLinecap: 'butt',
              transform: `rotate(${a.rot} ${cx} ${cy})`,
              style: { transition: 'stroke-dasharray .5s ease' },
            },
              h('title', null, `${a.label}: ${fmt(a.value)} (${pct(a.value, total)})`),
            ),
          ),
          h('text', {
            x: cx, y: cy - 4, textAnchor: 'middle',
            fill: 'currentColor', fontSize: 18, fontWeight: 700,
            style: { fontVariantNumeric: 'tabular-nums' },
          }, fmt(total)),
          h('text', {
            x: cx, y: cy + 16, textAnchor: 'middle',
            fill: C.muted, fontSize: 10,
          }, 'total tokens'),
        ),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 160 } },
          arcs.map((a) =>
            h('div', { key: a.label, style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 } },
              h('span', { style: { width: 10, height: 10, borderRadius: 3, background: a.color, flex: 'none' } }),
              h('span', { style: { flex: 1, opacity: 0.8 } }, a.label),
              h('span', { style: { fontVariantNumeric: 'tabular-nums', fontWeight: 600 } }, fmt(a.value)),
              h('span', { style: { opacity: 0.55, width: 36, textAlign: 'right' } }, pct(a.value, total)),
            ),
          ),
          parts.length === 0
            ? h('div', { style: { fontSize: 12, opacity: 0.6 } }, 'No usage in this window.')
            : null,
        ),
      )
    }

    function DayBars({ days, height = 160 }) {
      // days: newest first; take 14 and reverse so time flows left→right
      const list = (days || []).slice(0, 14).slice().reverse()
      if (!list.length) return null
      const max = Math.max(1, ...list.map((d) => d.totalTokens))
      const w = 100 / list.length
      return h('div', { style: { width: '100%' } },
        h('div', { style: { fontSize: 11, opacity: 0.6, marginBottom: 6 } },
          `Daily total · last ${list.length} day${list.length === 1 ? '' : 's'} · peak ${fmt(max)}`),
        h('div', {
          style: {
            display: 'flex', alignItems: 'flex-end', gap: 4, height,
            padding: '0 2px',
          },
        },
          list.map((d) => {
            const hTotal = Math.max(4, (d.totalTokens / max) * (height - 22))
            const hIn = d.totalTokens ? (d.inputTokens / d.totalTokens) * hTotal : 0
            const hCache = d.totalTokens ? (d.cacheReadTokens / d.totalTokens) * hTotal : 0
            const hOut = d.totalTokens ? (d.outputTokens / d.totalTokens) * hTotal : 0
            const hCw = d.totalTokens ? (d.cacheWriteTokens / d.totalTokens) * hTotal : 0
            return h('div', {
              key: d.key,
              title: `${niceDay(d.key)}\nUncached ${fmt(d.inputTokens)}\nCache ${fmt(d.cacheReadTokens)}\nOutput ${fmt(d.outputTokens)}\nTotal ${fmt(d.totalTokens)}`,
              style: {
                flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
                alignItems: 'center', cursor: 'default', minWidth: 0,
              },
            },
              h('div', {
                style: {
                  width: '100%', maxWidth: 28, display: 'flex', flexDirection: 'column',
                  justifyContent: 'flex-end', height: hTotal, borderRadius: 4, overflow: 'hidden',
                  transition: 'height .45s cubic-bezier(.2,.8,.2,1)',
                },
              },
                h('div', { style: { height: hIn, background: C.input, transition: 'height .45s ease' } }),
                h('div', { style: { height: hCache, background: C.cache, transition: 'height .45s ease' } }),
                h('div', { style: { height: hCw, background: C.cacheWrite, transition: 'height .45s ease' } }),
                h('div', { style: { height: hOut, background: C.output, transition: 'height .45s ease' } }),
              ),
              h('div', { style: { fontSize: 9, opacity: 0.55, marginTop: 4, whiteSpace: 'nowrap' } },
                niceDay(d.key).split(' ')[0]),
            )
          }),
        ),
        h('div', { style: { display: 'flex', gap: 12, marginTop: 8, fontSize: 11, opacity: 0.7, flexWrap: 'wrap' } },
          legendRow(),
        ),
      )
    }

    function legendRow() {
      return [
        ['Uncached', C.input],
        ['Cache read', C.cache],
        ['Cache write', C.cacheWrite],
        ['Output', C.output],
      ].map(([label, color]) =>
        h('span', { key: label, style: { display: 'inline-flex', alignItems: 'center', gap: 4 } },
          h('span', { style: { width: 8, height: 8, borderRadius: 2, background: color } }),
          label,
        ),
      )
    }

    function ModelBars({ models }) {
      if (!models?.length) return null
      const max = Math.max(1, ...models.map((m) => m.totalTokens))
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
        models.slice(0, 12).map((m, i) => {
          const color = modelColor(i)
          const w = Math.max(3, (m.totalTokens / max) * 100)
          const inW = m.totalTokens ? (m.inputTokens / m.totalTokens) * w : 0
          const cacheW = m.totalTokens ? (m.cacheReadTokens / m.totalTokens) * w : 0
          const outW = m.totalTokens ? (m.outputTokens / m.totalTokens) * w : 0
          const cwW = m.totalTokens ? (m.cacheWriteTokens / m.totalTokens) * w : 0
          return h('div', { key: m.key, style: { display: 'flex', flexDirection: 'column', gap: 4 } },
            h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 12 } },
              h('span', {
                style: {
                  fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap', flex: 1, minWidth: 0,
                },
                title: m.key,
              }, shortModel(m.key)),
              h('span', { style: { opacity: 0.5, fontSize: 11 } }, providerOf(m.key)),
              h('span', { style: { fontVariantNumeric: 'tabular-nums', fontWeight: 700 } }, fmt(m.totalTokens)),
              h('span', { style: { opacity: 0.5, fontSize: 11 } }, `${m.requests} req`),
            ),
            h('div', {
              title: `Uncached ${fmt(m.inputTokens)} · Cache ${fmt(m.cacheReadTokens)} · Output ${fmt(m.outputTokens)}`,
              style: {
                height: 12, borderRadius: 6, overflow: 'hidden',
                background: 'rgba(128,128,128,0.12)', display: 'flex',
              },
            },
              h('div', { style: { width: `${inW}%`, background: C.input, transition: 'width .5s ease' } }),
              h('div', { style: { width: `${cacheW}%`, background: C.cache, transition: 'width .5s ease' } }),
              h('div', { style: { width: `${cwW}%`, background: C.cacheWrite, transition: 'width .5s ease' } }),
              h('div', { style: { width: `${outW}%`, background: C.output, transition: 'width .5s ease' } }),
            ),
          )
        }),
      )
    }

    function Spark({ days }) {
      const list = (days || []).slice(0, 21).slice().reverse()
      if (list.length < 2) return null
      const w = 220
      const hgt = 48
      const max = Math.max(1, ...list.map((d) => d.totalTokens))
      const pts = list.map((d, i) => {
        const x = (i / (list.length - 1)) * w
        const y = hgt - (d.totalTokens / max) * (hgt - 6) - 3
        return [x, y]
      })
      const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
      const area = `${path} L${w},${hgt} L0,${hgt} Z`
      return h('svg', { width: '100%', height: hgt, viewBox: `0 0 ${w} ${hgt}`, preserveAspectRatio: 'none' },
        h('path', { d: area, fill: C.cache, opacity: 0.12 }),
        h('path', { d: path, fill: 'none', stroke: C.cache, strokeWidth: 2, strokeLinejoin: 'round', strokeLinecap: 'round' }),
        pts.map((p, i) =>
          h('circle', { key: i, cx: p[0], cy: p[1], r: 2.5, fill: C.cache },
            h('title', null, `${niceDay(list[i].key)}: ${fmt(list[i].totalTokens)}`)),
        ),
      )
    }

    function Gauge({ value, max, label }) {
      const frac = max > 0 ? Math.min(1, value / max) : 0
      const size = 120
      const r = 46
      const cx = size / 2
      const cy = size / 2 + 8
      const circ = Math.PI * r // semicircle
      const len = frac * circ
      return h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 } },
        h('svg', { width: size, height: size * 0.62, viewBox: `0 0 ${size} ${size * 0.62}` },
          h('path', {
            d: `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`,
            fill: 'none', stroke: 'rgba(128,128,128,0.15)', strokeWidth: 10, strokeLinecap: 'round',
          }),
          h('path', {
            d: `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`,
            fill: 'none', stroke: C.accent, strokeWidth: 10, strokeLinecap: 'round',
            strokeDasharray: `${len} ${circ}`,
            style: { transition: 'stroke-dasharray .5s ease' },
          },
            h('title', null, `${label}: ${fmt(value)} / ${fmt(max)}`),
          ),
          h('text', { x: cx, y: cy - 8, textAnchor: 'middle', fontSize: 14, fontWeight: 700, fill: 'currentColor' }, fmt(value)),
        ),
        h('div', { style: { fontSize: 11, opacity: 0.6 } }, label),
      )
    }

    function SessionRows({ sessions }) {
      if (!sessions?.length) return null
      const max = Math.max(1, ...sessions.map((s) => s.totalTokens))
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
        sessions.slice(0, 10).map((s, i) =>
          h('div', { key: s.key, style: { display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 } },
            h('span', {
              style: {
                width: 22, height: 22, borderRadius: 11, flex: 'none',
                display: 'grid', placeItems: 'center',
                background: modelColor(i), color: '#fff', fontSize: 10, fontWeight: 700,
              },
            }, String(i + 1)),
            h('div', { style: { flex: 1, minWidth: 0 } },
              h('div', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 550 } },
                s.title || s.key),
              h('div', { style: { opacity: 0.5, fontSize: 11 } }, s.project),
            ),
            h('div', {
              style: {
                width: 80, height: 8, borderRadius: 4, overflow: 'hidden',
                background: 'rgba(128,128,128,0.12)', flex: 'none',
              },
            },
              h('div', {
                style: {
                  width: `${Math.max(3, (s.totalTokens / max) * 100)}%`,
                  height: '100%', background: modelColor(i), transition: 'width .5s ease',
                },
              }),
            ),
            h('span', { style: { fontVariantNumeric: 'tabular-nums', fontWeight: 650, width: 56, textAlign: 'right' } },
              fmt(s.totalTokens)),
          ),
        ),
      )
    }

    // ---------- page ----------

    const css = {
      page: {
        display: 'flex', flexDirection: 'column', height: '100%',
        minHeight: 0, color: 'inherit', background: 'transparent',
      },
      header: {
        display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
        padding: '14px 18px 10px',
        background: 'linear-gradient(135deg, rgba(57,100,254,0.12), rgba(16,185,129,0.08) 60%, transparent)',
        borderBottom: '1px solid rgba(128,128,128,0.15)',
      },
      title: { fontSize: 18, fontWeight: 750, letterSpacing: '-0.02em' },
      sub: { fontSize: 12, opacity: 0.6 },
      tabs: { display: 'flex', gap: 4, marginLeft: 'auto', flexWrap: 'wrap' },
      tab: {
        padding: '6px 12px', borderRadius: 999, cursor: 'pointer', fontSize: 12,
        border: '1px solid rgba(128,128,128,0.25)',
        background: 'transparent', color: 'inherit',
        transition: 'all .15s ease',
      },
      tabActive: {
        padding: '6px 12px', borderRadius: 999, cursor: 'pointer', fontSize: 12,
        border: 'none', background: 'linear-gradient(135deg, #3964FE, #5B82FF)',
        color: '#fff', fontWeight: 650,
        boxShadow: '0 2px 8px rgba(57,100,254,0.35)',
      },
      body: {
        flex: 1, overflowY: 'auto', padding: '14px 18px 28px',
        display: 'flex', flexDirection: 'column', gap: 16,
      },
      card: {
        padding: '14px 16px', borderRadius: 14,
        border: '1px solid rgba(128,128,128,0.15)',
        background: 'var(--dsw-alias-surface, rgba(128,128,128,0.05))',
      },
      cardTitle: { fontSize: 12, fontWeight: 650, opacity: 0.7, marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.04em' },
      grid2: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 },
      kpis: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 },
      kpi: {
        padding: '10px 12px', borderRadius: 12,
        background: 'linear-gradient(160deg, rgba(57,100,254,0.10), rgba(128,128,128,0.04))',
        border: '1px solid rgba(128,128,128,0.12)',
      },
      kpiLabel: { fontSize: 10, opacity: 0.6, textTransform: 'uppercase', letterSpacing: '0.05em' },
      kpiValue: { fontSize: 20, fontWeight: 750, fontVariantNumeric: 'tabular-nums', marginTop: 2 },
      kpiSub: { fontSize: 11, opacity: 0.55, marginTop: 2 },
      btn: {
        padding: '6px 12px', borderRadius: 999, cursor: 'pointer', fontSize: 12,
        border: '1px solid rgba(128,128,128,0.25)',
        background: 'rgba(128,128,128,0.08)', color: 'inherit',
      },
      note: { fontSize: 11, opacity: 0.55, lineHeight: 1.5 },
      empty: { padding: 32, textAlign: 'center', opacity: 0.6, fontSize: 13 },
      err: {
        padding: 12, fontSize: 12, borderRadius: 10,
        background: 'rgba(239,68,68,0.12)', color: '#ef4444', whiteSpace: 'pre-wrap',
      },
      mixRow: { display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' },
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
      const peakRef = t ? Math.max(t.peakPromptTokens, t.peakTotalTokens, 1) : 1

      return h('div', { style: css.page },
        h('div', { style: css.header },
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { style: css.title }, '⚡ Model usage'),
            h('div', { style: css.sub },
              data
                ? `${data.sessionCount} sessions · ${data.modelCount} models · ${data.scanned} logs scanned`
                : 'local session logs'),
          ),
          h('div', { style: css.tabs },
            [[0, 'All'], [1, 'Today'], [7, '7 days'], [30, '30 days']].map(([days, label]) =>
              h('button', {
                key: label,
                style: range === days ? css.tabActive : css.tab,
                onClick: () => setRange(days),
              }, label),
            ),
          ),
          h('button', { style: css.btn, onClick: refresh, disabled: loading }, loading ? 'Scanning…' : 'Refresh'),
          h('button', { style: css.btn, onClick: copy, disabled: !data }, copied ? 'Copied ✓' : 'Markdown'),
          close ? h('button', { style: css.btn, onClick: close }, 'Close') : null,
        ),
        h('div', { style: css.body },
          error ? h('div', { style: css.err }, error) : null,
          loading && !data ? h('div', { style: css.empty }, 'Scanning session logs…') : null,
          data && t ? (
            h(React.Fragment, null,

              h('div', { style: css.kpis },
                h('div', { style: css.kpi },
                  h('div', { style: css.kpiLabel }, 'Requests'),
                  h('div', { style: css.kpiValue }, fmt(t.requests)),
                  h('div', { style: css.kpiSub }, `${data.sessionCount} sessions`),
                ),
                h('div', { style: css.kpi },
                  h('div', { style: css.kpiLabel }, 'Uncached in'),
                  h('div', { style: { ...css.kpiValue, color: C.input } }, fmt(t.inputTokens)),
                  h('div', { style: css.kpiSub }, pct(t.inputTokens, t.totalTokens)),
                ),
                h('div', { style: css.kpi },
                  h('div', { style: css.kpiLabel }, 'Cache read'),
                  h('div', { style: { ...css.kpiValue, color: C.cache } }, fmt(t.cacheReadTokens)),
                  h('div', { style: css.kpiSub }, pct(t.cacheReadTokens, t.totalTokens)),
                ),
                h('div', { style: css.kpi },
                  h('div', { style: css.kpiLabel }, 'Output'),
                  h('div', { style: { ...css.kpiValue, color: C.output } }, fmt(t.outputTokens)),
                  h('div', { style: css.kpiSub }, pct(t.outputTokens, t.totalTokens)),
                ),
                h('div', { style: css.kpi },
                  h('div', { style: css.kpiLabel }, 'Total'),
                  h('div', { style: css.kpiValue }, fmt(t.totalTokens)),
                  h('div', { style: css.kpiSub }, 'peak ' + fmt(t.peakPromptTokens)),
                ),
              ),

              h('div', { style: css.grid2 },
                h('div', { style: css.card },
                  h('div', { style: css.cardTitle }, 'Token mix'),
                  h('div', { style: css.mixRow }, h(Donut, { totals: t })),
                ),
                h('div', { style: css.card },
                  h('div', { style: css.cardTitle }, 'Peak prompt'),
                  h('div', { style: { display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' } },
                    h(Gauge, { value: t.peakPromptTokens, max: peakRef, label: 'Peak prompt' }),
                    h(Gauge, { value: t.peakTotalTokens, max: peakRef, label: 'Peak request' }),
                    h('div', { style: { flex: 1, minWidth: 160 } },
                      h('div', { style: css.note },
                        'Peak prompt is the largest single prompt (uncached + cache).',
                        ' Peak request includes output. On a 1M window these are the numbers that matter for ceiling risk.',
                      ),
                      h('div', { style: { marginTop: 10 } }, h(Spark, { days: data.days })),
                    ),
                  ),
                ),
              ),

              h('div', { style: css.card },
                h('div', { style: css.cardTitle }, 'Daily tokens'),
                h(DayBars, { days: data.days }),
              ),

              h('div', { style: css.card },
                h('div', { style: css.cardTitle }, 'By model'),
                h(ModelBars, { models: data.models }),
              ),

              h('div', { style: css.card },
                h('div', { style: css.cardTitle }, 'Top sessions'),
                h(SessionRows, { sessions: data.sessions }),
              ),

              h('div', { style: css.note },
                'Cache-read tokens are billed cheaper on coding plans. Uncached in is the non-cached prompt. Figures come from local session logs only — no portal, no key.',
              ),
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
        h('rect', { x: 5, y: 20, width: 6, height: 11, rx: 2, fill: 'currentColor', opacity: 0.55 }),
        h('rect', { x: 15, y: 12, width: 6, height: 19, rx: 2, fill: 'currentColor', opacity: 0.8 }),
        h('rect', { x: 25, y: 5, width: 6, height: 26, rx: 2, fill: 'currentColor' }),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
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
