// ZCode left-sidebar panel: browse projects/chats, read a transcript, import into DSH.
// Data comes from the zcode-bridge host plugin over /api/zcode-bridge/*.
window.__ModuleLoader__.load({
  id: '@local/zcode-sidebar',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useMemo, useRef } = React

    const PANEL_ID = 'zcode'
    const doFetch = globalThis.fetch.bind(globalThis)

    function apiUrl(path, params) {
      const url = new URL(`api/zcode-bridge/${path}`, document.baseURI)
      const pageToken = new URLSearchParams(location.search).get("token")
      if (pageToken) url.searchParams.set("token", pageToken)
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
        method: 'POST',
        credentials: 'same-origin',
        signal,
        headers: { accept: 'application/json' },
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`)
      return await res.json()
    }

    async function postJson(path, body, signal) {
      const res = await doFetch(apiUrl(path), {
        method: 'POST',
        credentials: 'same-origin',
        signal,
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body ?? {}),
      })
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
      return data
    }

    function fmtWhen(ms) {
      if (!Number.isFinite(ms)) return ''
      const d = new Date(ms)
      const now = Date.now()
      const day = 86_400_000
      if (now - ms < day) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      if (now - ms < 7 * day) return d.toLocaleDateString([], { weekday: 'short' })
      return d.toLocaleDateString([], { month: 'short', day: 'numeric' })
    }

    function baseName(path) {
      if (typeof path !== 'string' || path.length === 0) return '(no cwd)'
      const parts = path.replace(/\/+$/, '').split('/')
      return parts[parts.length - 1] || path
    }

    // ----- styles -----
    const css = {
      page: {
        display: 'flex', flexDirection: 'column', height: '100%',
        minHeight: 0, color: 'inherit', background: 'transparent',
      },
      header: {
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '12px 16px', borderBottom: '1px solid rgba(128,128,128,0.18)',
        flexWrap: 'wrap',
      },
      title: { fontSize: 16, fontWeight: 650, letterSpacing: 0.2 },
      sub: { fontSize: 12, opacity: 0.6 },
      search: {
        flex: 1, minWidth: 180, maxWidth: 420,
        padding: '6px 10px', borderRadius: 8,
        border: '1px solid rgba(128,128,128,0.25)',
        background: 'rgba(128,128,128,0.08)', color: 'inherit',
        outline: 'none', fontSize: 13,
      },
      btn: {
        padding: '6px 10px', borderRadius: 8, cursor: 'pointer',
        border: '1px solid rgba(128,128,128,0.25)',
        background: 'rgba(128,128,128,0.08)', color: 'inherit', fontSize: 13,
      },
      btnPrimary: {
        padding: '6px 12px', borderRadius: 8, cursor: 'pointer',
        border: 'none', background: '#3b82f6', color: '#fff', fontSize: 13, fontWeight: 600,
      },
      btnDisabled: { opacity: 0.5, cursor: 'default' },
      body: { display: 'flex', flex: 1, minHeight: 0 },
      colProjects: {
        width: 240, minWidth: 180, overflowY: 'auto',
        borderRight: '1px solid rgba(128,128,128,0.15)', padding: '8px 6px',
      },
      colSessions: {
        width: 320, minWidth: 240, overflowY: 'auto',
        borderRight: '1px solid rgba(128,128,128,0.15)', padding: '8px 6px',
      },
      colDetail: { flex: 1, overflowY: 'auto', padding: '12px 16px', minWidth: 0 },
      row: {
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '7px 8px', borderRadius: 8, cursor: 'pointer', fontSize: 13,
        whiteSpace: 'nowrap', overflow: 'hidden',
      },
      rowActive: { background: 'rgba(59,130,246,0.18)' },
      rowHover: { background: 'rgba(128,128,128,0.10)' },
      projectName: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' },
      count: { fontSize: 11, opacity: 0.55, fontVariantNumeric: 'tabular-nums' },
      sessTitle: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      empty: { opacity: 0.55, fontSize: 13, padding: 16 },
      pre: {
        whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 12.5, lineHeight: 1.55,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        background: 'rgba(128,128,128,0.06)', borderRadius: 10, padding: 12, marginTop: 10,
      },
      badge: {
        fontSize: 11, padding: '2px 8px', borderRadius: 999,
        background: 'rgba(59,130,246,0.15)', color: '#60a5fa',
      },
      err: {
        margin: '8px 16px', padding: '8px 12px', borderRadius: 8, fontSize: 13,
        background: 'rgba(239,68,68,0.12)', color: '#f87171',
      },
      ok: {
        margin: '8px 16px', padding: '8px 12px', borderRadius: 8, fontSize: 13,
        background: 'rgba(34,197,94,0.12)', color: '#4ade80',
      },
      dir: { fontSize: 12, opacity: 0.7, fontFamily: 'ui-monospace, Menlo, monospace' },
      sectionLabel: {
        fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.6,
        opacity: 0.5, padding: '8px 8px 4px', fontWeight: 600,
      },
    }

    function Icon({ size = 18 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, style: { display: 'block' },
      },
        h('path', { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v9a2.5 2.5 0 0 1-2.5 2.5H9l-4.2 3.4A1 1 0 0 1 3 19.6V5.5Z' }),
        h('path', { d: 'M8 8h8M8 12h5' }),
      )
    }

    function ZcodeIcon() {
      return h(Icon, { size: 18 })
    }

    function ProjectRow({ project, active, onSelect }) {
      const [hover, setHover] = useState(false)
      return h('div', {
        style: { ...css.row, ...(active ? css.rowActive : hover ? css.rowHover : {}) },
        onClick: () => onSelect(project),
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
        title: project.directory,
      },
        h('span', { style: { ...css.projectName, fontWeight: active ? 650 : 400 } }, baseName(project.directory)),
        h('span', { style: css.count }, String(project.sessions)),
      )
    }

    function SessionRow({ session, active, onSelect }) {
      const [hover, setHover] = useState(false)
      return h('div', {
        style: { ...css.row, ...(active ? css.rowActive : hover ? css.rowHover : {}), alignItems: 'flex-start', padding: '8px' },
        onClick: () => onSelect(session),
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
        title: session.title ?? session.id,
      },
        h('div', { style: { flex: 1, minWidth: 0 } },
          h('div', { style: { ...css.sessTitle, fontWeight: active ? 650 : 500, whiteSpace: 'normal', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' } },
            session.title || '(untitled)'),
          h('div', { style: { fontSize: 11, opacity: 0.5, marginTop: 2, display: 'flex', gap: 8 } },
            h('span', {}, `${session.messageCount ?? 0} msgs`),
            h('span', {}, fmtWhen(session.timeUpdated)),
            session.taskType !== 'interactive' ? h('span', {}, session.taskType) : null,
          ),
        ),
      )
    }

    function ZcodePage() {
      const [projects, setProjects] = useState([])
      const [sessions, setSessions] = useState([])
      const [projectId, setProjectId] = useState(null)
      const [selected, setSelected] = useState(null)
      const [detail, setDetail] = useState(null)
      const [query, setQuery] = useState('')
      const [loading, setLoading] = useState(true)
      const [loadingSess, setLoadingSess] = useState(false)
      const [error, setError] = useState(null)
      const [notice, setNotice] = useState(null)
      const [importing, setImporting] = useState(false)
      const [includeSub, setIncludeSub] = useState(false)
      const abortRef = useRef(null)

      const loadProjects = useCallback(async (signal) => {
        const data = await getJson('projects', undefined, signal)
        setProjects(data.projects ?? [])
      }, [])

      const loadSessions = useCallback(async (opts, signal) => {
        setLoadingSess(true)
        try {
          const params = {
            projectId: opts.projectId ?? undefined,
            q: opts.q || undefined,
            subagents: opts.subagents ? 1 : undefined,
            limit: 100,
          }
          const data = await getJson('sessions', params, signal)
          setSessions(data.sessions ?? [])
        } finally {
          setLoadingSess(false)
        }
      }, [])

      useEffect(() => {
        const ctrl = new AbortController()
        setLoading(true)
        setError(null)
        Promise.all([
          loadProjects(ctrl.signal),
          loadSessions({ projectId: null, q: '', subagents: includeSub }, ctrl.signal),
        ]).catch((err) => {
          if (ctrl.signal.aborted) return
          setError(String(err?.message ?? err))
        }).finally(() => {
          if (!ctrl.signal.aborted) setLoading(false)
        })
        return () => ctrl.abort()
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])

      useEffect(() => {
        const ctrl = new AbortController()
        loadSessions({ projectId, q: query, subagents: includeSub }, ctrl.signal)
          .catch((err) => { if (!ctrl.signal.aborted) setError(String(err?.message ?? err)) })
        return () => ctrl.abort()
      }, [projectId, query, includeSub, loadSessions])

      const openDetail = useCallback(async (session) => {
        setSelected(session)
        setDetail(null)
        setNotice(null)
        setError(null)
        const ctrl = new AbortController()
        abortRef.current?.abort()
        abortRef.current = ctrl
        try {
          const data = await getJson('transcript', { sessionId: session.id }, ctrl.signal)
          setDetail(data)
        } catch (err) {
          if (!ctrl.signal.aborted) setError(String(err?.message ?? err))
        }
      }, [])

      const refreshAll = useCallback(() => {
        setLoading(true)
        setError(null)
        Promise.all([
          loadProjects(),
          loadSessions({ projectId, q: query, subagents: includeSub }),
        ]).catch((err) => setError(String(err?.message ?? err)))
          .finally(() => setLoading(false))
      }, [loadProjects, loadSessions, projectId, query, includeSub])

      const importSelected = useCallback(async (target) => {
        if (selected == null || importing) return
        setImporting(true)
        setNotice(null)
        setError(null)
        try {
          const answer = await postJson('import', {
            sessionId: selected.id,
            target: target ?? 'original',
          })
          if (!answer?.ok) throw new Error(answer?.error ?? 'import failed')
          const value = answer.value ?? {}
          const where = value.alreadyImported
            ? `Already imported as ${value.dshSessionId}`
            : `Imported ${value.turns} turns as ${value.dshSessionId}`
          const cwdNote = value.cwd ? ` · cwd ${value.cwd}` : ''
          setNotice(`${where}${cwdNote}`)
          if (!value.alreadyImported && value.dshSessionId) {
            try {
              // Open the imported session if the workspace binding allows it.
              globalThis.__zcodeOpenSession?.(value.dshSessionId)
            } catch { /* opening is best-effort */ }
          }
        } catch (err) {
          setError(String(err?.message ?? err))
        } finally {
          setImporting(false)
        }
      }, [selected, importing])

      const filteredProjects = useMemo(() => {
        if (!query.trim()) return projects
        const q = query.trim().toLowerCase()
        return projects.filter(p =>
          (p.directory ?? '').toLowerCase().includes(q)
          || (p.projectId ?? '').toLowerCase().includes(q),
        )
      }, [projects, query])

      const totalSessions = projects.reduce((sum, p) => sum + (p.sessions ?? 0), 0)

      return h('div', { style: css.page },
        h('div', { style: css.header },
          h(Icon, { size: 20 }),
          h('div', {},
            h('div', { style: css.title }, 'ZCode'),
            h('div', { style: css.sub }, `${projects.length} projects · ${totalSessions} chats (read-only)`),
          ),
          h('input', {
            style: { ...css.search, marginLeft: 'auto' },
            placeholder: 'Search projects or titles…',
            value: query,
            onChange: (e) => setQuery(e.target.value),
            spellCheck: false,
          }),
          h('label', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, opacity: 0.8 } },
            h('input', {
              type: 'checkbox', checked: includeSub,
              onChange: (e) => setIncludeSub(e.target.checked),
            }),
            'subagents',
          ),
          h('button', { style: css.btn, onClick: refreshAll, disabled: loading }, loading ? '…' : 'Refresh'),
        ),
        error ? h('div', { style: css.err }, error) : null,
        notice ? h('div', { style: css.ok }, notice) : null,
        h('div', { style: css.body },
          h('div', { style: css.colProjects },
            h('div', { style: css.sectionLabel }, 'Projects'),
            h('div', {
              style: { ...css.row, ...(projectId === null ? css.rowActive : {}) },
              onClick: () => setProjectId(null),
            },
              h('span', { style: { ...css.projectName, fontWeight: projectId === null ? 650 : 400 } }, 'All projects'),
              h('span', { style: css.count }, String(totalSessions)),
            ),
            filteredProjects.map(p => h(ProjectRow, {
              key: p.projectId,
              project: p,
              active: projectId === p.projectId,
              onSelect: (proj) => setProjectId(proj.projectId),
            })),
            filteredProjects.length === 0 && !loading
              ? h('div', { style: css.empty }, 'No projects match.')
              : null,
          ),
          h('div', { style: css.colSessions },
            h('div', { style: css.sectionLabel }, loadingSess ? 'Chats…' : 'Chats'),
            sessions.map(s => h(SessionRow, {
              key: s.id,
              session: s,
              active: selected?.id === s.id,
              onSelect: openDetail,
            })),
            sessions.length === 0 && !loadingSess
              ? h('div', { style: css.empty }, 'No chats here.')
              : null,
          ),
          h('div', { style: css.colDetail },
            selected == null
              ? h('div', { style: css.empty },
                'Pick a ZCode chat on the left. Import keeps the original working folder so the same files stay usable in ZCode and here.')
              : h('div', {},
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
                  h('div', { style: { fontSize: 15, fontWeight: 650, flex: 1, minWidth: 0 } },
                    detail?.title || selected.title || '(untitled)'),
                  h('span', { style: css.badge }, selected.id),
                ),
                h('div', { style: { ...css.dir, marginTop: 6 } },
                  detail?.directory || selected.directory || '—'),
                h('div', { style: { display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' } },
                  h('button', {
                    style: importing ? { ...css.btnPrimary, ...css.btnDisabled } : css.btnPrimary,
                    onClick: () => importSelected('original'),
                    disabled: importing,
                    title: 'Import as a DSH session in the original ZCode folder',
                  }, importing ? 'Importing…' : 'Open here (original folder)'),
                  h('button', {
                    style: importing ? { ...css.btn, ...css.btnDisabled } : css.btn,
                    onClick: () => importSelected('current'),
                    disabled: importing,
                    title: 'Import into the current DSH workspace',
                  }, 'Open in this workspace'),
                  h('button', {
                    style: css.btn,
                    onClick: () => {
                      const dir = detail?.directory || selected.directory || ''
                      if (dir) void navigator.clipboard?.writeText(dir)
                    },
                    title: 'Copy the folder path (open it in ZCode to keep working there)',
                  }, 'Copy ZCode folder'),
                ),
                h('div', { style: { ...css.sub, marginTop: 8 } },
                  detail
                    ? `${detail.messageCount} messages${detail.truncated ? ' · transcript truncated' : ''}`
                    : 'Loading transcript…',
                ),
                detail?.transcript
                  ? h('pre', { style: css.pre }, detail.transcript)
                  : null,
              ),
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'uiWorkspace'],
      apply(ctx) {
        // The page opens imported sessions through the workspace controller.
        globalThis.__zcodeOpenSession = (id) => {
          try { ctx.uiWorkspace.openSession(id) } catch { /* best-effort */ }
        }
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 15,
          label: 'ZCode',
        }, ZcodeIcon)), 'zcode-sidebar: panellist')
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, ZcodePage)), 'zcode-sidebar: main')
      },
    }
  },
})
