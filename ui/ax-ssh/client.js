// AX SSH — left-sidebar panel: tasks, xterm SSH, YAML apply, google/ax console.
window.__ModuleLoader__.load({
  id: '@local/ax-ssh',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback, useMemo, useRef } = React

    const PANEL_ID = 'ax-ssh'
    const doFetch = globalThis.fetch.bind(globalThis)
    let xtermReady = null
    const live = { sessions: [], activeId: null, holders: new Map() }

    function apiUrl(path) {
      const url = new URL('api/ax-ssh/' + path, document.baseURI)
      const token = new URLSearchParams(location.search).get('token')
      if (token) url.searchParams.set("token", token)
      return url.href
    }

    async function rpc(op, extra) {
      const res = await doFetch(apiUrl('rpc'), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(Object.assign({ op }, extra || {})),
      })
      return await res.json().catch(() => ({ ok: false, error: 'HTTP ' + res.status }))
    }

    function loadCssOnce(href) {
      if (document.querySelector('link[data-ax-ssh-xterm]')) return
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = href
      link.setAttribute('data-ax-ssh-xterm', '1')
      document.head.append(link)
    }

    function loadScript(src) {
      return new Promise((resolve, reject) => {
        const s = document.createElement('script')
        s.src = src
        s.onload = resolve
        s.onerror = () => reject(new Error('failed to load ' + src))
        document.head.append(s)
      })
    }

    function ensureXterm() {
      if (xtermReady) return xtermReady
      loadCssOnce(apiUrl('xterm.css'))
      xtermReady = (async () => {
        if (!globalThis.Terminal) await loadScript(apiUrl("xterm.js"))
        if (!globalThis.FitAddon) await loadScript(apiUrl("fit.js"))
        if (!globalThis.Terminal) throw new Error('xterm.js did not expose Terminal')
        return { Terminal: globalThis.Terminal, FitAddon: globalThis.FitAddon && globalThis.FitAddon.FitAddon }
      })().catch((err) => { xtermReady = null; throw err })
      return xtermReady
    }

    const css = {
      page: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0, color: "inherit", background: "transparent" },
      header: { display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", borderBottom: "1px solid rgba(128,128,128,0.18)", flexWrap: "wrap" },
      title: { fontSize: 16, fontWeight: 650, letterSpacing: 0.2 },
      sub: { fontSize: 12, opacity: 0.6 },
      btn: { padding: "6px 10px", borderRadius: 8, cursor: "pointer", border: "1px solid rgba(128,128,128,0.25)", background: "rgba(128,128,128,0.08)", color: "inherit", fontSize: 13 },
      btnPrimary: { padding: "6px 12px", borderRadius: 8, cursor: "pointer", border: "none", background: "#1a73e8", color: "#fff", fontSize: 13, fontWeight: 600 },
      btnDanger: { padding: "4px 8px", borderRadius: 6, cursor: "pointer", border: "1px solid rgba(234,67,53,0.4)", background: "rgba(234,67,53,0.08)", color: "#ea4335", fontSize: 12 },
      tabbar: { display: "flex", gap: 4, padding: "8px 12px 0", borderBottom: "1px solid rgba(128,128,128,0.15)" },
      tab: { padding: "7px 14px", borderRadius: "8px 8px 0 0", cursor: "pointer", fontSize: 13, color: "inherit", opacity: 0.65, border: "1px solid transparent", borderBottom: "none", background: "none" },
      tabActive: { opacity: 1, fontWeight: 600, background: "rgba(26,115,232,0.12)", borderColor: "rgba(128,128,128,0.15)" },
      body: { flex: 1, minHeight: 0, overflow: "auto", padding: "12px 16px" },
      row: { display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(128,128,128,0.15)", marginBottom: 8 },
      input: { padding: "7px 10px", borderRadius: 8, border: "1px solid rgba(128,128,128,0.25)", background: "rgba(128,128,128,0.08)", color: "inherit", outline: "none", fontSize: 13, width: "100%", boxSizing: "border-box" },
      label: { display: "flex", flexDirection: "column", gap: 4, fontSize: 12, opacity: 0.8, flex: 1, minWidth: 140 },
      err: { margin: "8px 0", padding: "8px 12px", borderRadius: 8, fontSize: 13, background: "rgba(239,68,68,0.12)", color: "#f87171" },
      ok: { margin: "8px 0", padding: "8px 12px", borderRadius: 8, fontSize: 13, background: "rgba(52,168,83,0.12)", color: "#34a853" },
      empty: { opacity: 0.55, fontSize: 13, padding: 16 },
      pre: { whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: 12, lineHeight: 1.5, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", background: "rgba(128,128,128,0.06)", borderRadius: 10, padding: 12, margin: 0 },
      yaml: { width: "100%", minHeight: 220, resize: "vertical", padding: 12, borderRadius: 10, border: "1px solid rgba(128,128,128,0.25)", background: "rgba(128,128,128,0.06)", color: "inherit", font: "12.5px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace", outline: "none", boxSizing: "border-box" },
      dot: { width: 8, height: 8, borderRadius: 99, display: "inline-block" },
      termWrap: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 },
      termBar: { display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", flexWrap: "wrap" },
      termHost: { flex: 1, minHeight: 0, padding: "0 8px 8px" },
      chip: { fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "rgba(26,115,232,0.15)", color: "#8ab4f8" },
      grid: { display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" },
    }

    function Icon(props) {
      const size = (props && props.size) || 18
      return h("svg", {
        width: size, height: size, viewBox: "0 0 36 36", fill: "none",
        "aria-hidden": true, style: { display: "block" },
      },
        h("rect", { x: 2.5, y: 5, width: 31, height: 26, rx: 7, fill: "#1a73e8" }),
        h("path", { d: "M9 18.5l4.5 3.5L9 25.5", stroke: "#34A853", "stroke-width": 2.4, "stroke-linecap": "round", "stroke-linejoin": "round" }),
        h("path", { d: "M16.5 25.5h10", stroke: "#FBBC05", "stroke-width": 2.4, "stroke-linecap": "round" }),
        h("text", { x: 18, y: 14, fontFamily: "Menlo, monospace", fontSize: 6, fontWeight: 700, fill: "#fff", textAnchor: "middle" }, "AX"),
      )
    }

    function PanelIcon() { return h(Icon, { size: 18 }) }

    function Dot(props) {
      return h("span", { style: { display: "inline-block", width: 8, height: 8, borderRadius: 99, background: props.on ? "#34a853" : "#9aa0a6" } })
    }

    const SAMPLE_YAML = [
      "apiVersion: ax.io/v1alpha1",
      "kind: Task",
      "metadata:",
      "  name: hello",
      "spec:",
      "  goal:",
      "    text: Say hello and list /workspace.",
      "  debug: true  # enables ax ssh",
    ].join("\n")


    function TaskRow(props) {
      const t = props.task
      const [busy, setBusy] = useState(false)
      const running = String(t.state || "").toLowerCase() === "running"
      const act = async (action) => {
        setBusy(true)
        try { await rpc("taskAction", { name: t.name, action }) } catch {}
        props.onChanged && props.onChanged()
        setBusy(false)
      }
      const ssh = () => props.onSsh(t.name)
      return h("div", { style: css.row },
        h("div", { style: { flex: 1, minWidth: 0 } },
          h("div", { style: { fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, t.name),
          h("div", { style: { fontSize: 11, opacity: 0.6, display: "flex", gap: 10, marginTop: 2 } },
            h("span", null, t.atespace || "default"),
            h("span", { style: running ? { color: "#34a853", fontWeight: 600 } : { color: "#fbbc05", fontWeight: 600 } }, t.state || "?"),
            t.age ? h("span", null, t.age) : null,
          ),
        ),
        h("button", { style: css.btn, onClick: ssh, title: "Open ax ssh in the Terminal tab" }, "SSH"),
        h("button", { style: css.btn, onClick: () => act("resume"), disabled: busy }, "Resume"),
        h("button", { style: css.btn, onClick: () => act("suspend"), disabled: busy }, "Suspend"),
        h("button", { style: css.btnDanger, onClick: () => act("delete"), disabled: busy }, "Delete"),
      )
    }

    function TasksView(props) {
      const [tasks, setTasks] = useState([])
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState(null)
      const [clusterDown, setClusterDown] = useState(false)
      const load = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
          const r = await rpc("tasks")
          if (!r.ok) {
            setClusterDown(Boolean(r.clusterDown))
            throw new Error(r.error || "ax get tasks failed")
          }
          setClusterDown(false)
          setTasks(r.tasks || [])
        } catch (err) {
          setError(String(err.message || err))
          setTasks([])
        } finally { setLoading(false) }
      }, [])
      useEffect(() => { load() }, [load])
      if (clusterDown || error) {
        return h("div", null,
          h("div", { style: { ...css.row, flexDirection: "column", alignItems: "flex-start", gap: 8, padding: 16 } },
            h("div", { style: { fontWeight: 650, fontSize: 15 } }, "AX cluster isn't running"),
            h("div", { style: { ...css.sub, marginTop: 4 } },
              "Tasks and ax ssh need a running AX cluster. Plain SSH still works — open the Terminal tab."),
            h("div", { style: { ...css.pre, marginTop: 8, maxHeight: 140, overflow: "auto" } }, error),
            h("div", { style: { display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" } },
              h("button", { style: css.btnPrimary, onClick: props.onTerminal }, "Open SSH terminal"),
              h("button", {
                style: css.btnPrimary,
                onClick: () => props.onCmd && props.onCmd("ax local start", "ax local start"),
              }, "Start local cluster"),
              h("button", {
                style: css.btn,
                onClick: () => props.onCmd && props.onCmd("ax local status -o json", "ax local status"),
              }, "Check status"),
              h("button", { style: css.btn, onClick: load, disabled: loading }, loading ? "…" : "Retry"),
            ),
            h("div", { style: { ...css.sub, marginTop: 12 } },
              "First time on this Mac? Start Docker Desktop or OrbStack, or: brew install docker colima && colima start. Then Start local cluster. SSH to other hosts does not need this."),
          ),
        )
      }
      return h("div", null,
        h("div", { style: { display: "flex", gap: 8, alignItems: "center", marginBottom: 10 } },
          h("button", { style: css.btnPrimary, onClick: props.onTerminal }, "Open SSH terminal"),
          h("button", { style: css.btn, onClick: load, disabled: loading }, loading ? "Loading..." : "Refresh"),
          h("span", { style: css.sub }, tasks.length + " tasks"),
        ),
        tasks.map((t) => h(TaskRow, { key: t.name, task: t, onChanged: load, onSsh: props.onSsh })),
        !loading && !error && tasks.length === 0 ? h("div", { style: css.empty }, "No AX tasks. Apply a Task on the Apply tab, or ax create -f task.yaml.") : null,
      )
    }

    function ApplyView() {
      const [yaml, setYaml] = useState(SAMPLE_YAML)
      const [busy, setBusy] = useState(false)
      const [out, setOut] = useState(null)
      const apply = async () => {
        setBusy(true)
        setOut(null)
        try {
          const r = await rpc("apply", { yaml })
          setOut(r)
        } catch (err) { setOut({ ok: false, error: String(err.message || err) }) }
        setBusy(false)
      }
      return h("div", null,
        h("div", { style: { display: "flex", gap: 8, alignItems: "center", marginBottom: 8 } },
          h("button", { style: css.btnPrimary, onClick: apply, disabled: busy }, busy ? "Applying..." : "ax apply -f -"),
          h("span", { style: css.sub }, "Paste ax.io/v1alpha1 YAML (Task, Workspace, Gateway, Model)"),
        ),
        h("textarea", { style: css.yaml, value: yaml, onChange: (e) => setYaml(e.target.value), spellCheck: false }),
        out ? h("div", { style: out.ok ? css.ok : css.err },
          out.ok ? "Applied." : (out.error || "failed"),
          out.stdout || out.stderr ? h("pre", { style: { ...css.pre, marginTop: 8 } }, (out.stdout || "") + (out.stderr || "")) : null,
        ) : null,
      )
    }


    function TermView(props) {
      // sessions: [{ id, title, closed }]
      const [sessions, setSessions] = useState(live.sessions)
      const [activeId, setActiveId] = useState(live.activeId)
      const [hosts, setHosts] = useState([])
      const [form, setForm] = useState({ host: "", user: "", port: "22", key: "" })
      const [connectErr, setConnectErr] = useState(null)
      const [showForm, setShowForm] = useState(true)
      const holders = useRef(live.holders)
      const activeRef = useRef(null)
      const termHostRef = useRef(null)
      activeRef.current = activeId

      useEffect(() => {
        rpc("sshHosts").then((r) => { if (r.ok) setHosts(r.hosts || []) }).catch(() => {})
      }, [])

      useEffect(() => {
        live.sessions = sessions
        live.activeId = activeId
      }, [sessions, activeId])

      const open = async (body, title) => {
        setConnectErr(null)
        try {
          const r = await rpc("open", Object.assign({ cols: 80, rows: 24 }, body))
          if (!r.ok) throw new Error(r.error || "open failed")
          const sess = { id: r.id, title: r.title || title || "ssh" }
          setSessions((prev) => prev.concat(sess))
          setActiveId(sess.id)
          setShowForm(false)
          return sess
        } catch (err) {
          setConnectErr(String(err.message || err))
          return null
        }
      }

      const openSsh = (e) => {
        e.preventDefault()
        if (!form.host.trim()) return
        open({ kind: "ssh", host: form.host.trim(), user: form.user.trim() || undefined, port: Number(form.port) || 22, key: form.key.trim() || undefined }, form.host)
      }
      const openShell = () => open({ kind: "shell" }, "local shell")
      const openAxTask = (task) => {
        setShowForm(false)
        open({ kind: "ax", task }, "ax ssh " + task)
      }
      if (props.exposeSsh) {
        props.exposeSsh.current = {
          openAx: openAxTask,
          openShell: openShell,
          runCmd: function (cmd, title) { return open({ kind: "cmd", cmd: cmd }, title || cmd) },
        }
      }

      const closeSess = async (id) => {
        const s = holders.current.get(id)
        if (s) { if (s.timer) clearInterval(s.timer); try { s.term.dispose() } catch {} holders.current.delete(id) }
        await rpc("close", { id }).catch(() => {})
        setSessions((prev) => prev.filter((x) => x.id !== id))
        if (activeId === id) {
          const next = sessions.find((x) => x.id !== id)
          setActiveId(next ? next.id : null)
          if (!next) setShowForm(true)
        }
      }

      // Mount / unmount xterm for the active session
      useEffect(() => {
        if (!activeId) return
        if (holders.current.has(activeId)) {
          const s = holders.current.get(activeId)
          if (s.el) {
            s.el.hidden = false
            const host = termHostRef.current
            if (host && s.el.parentElement !== host) host.append(s.el)
          }
          requestAnimationFrame(() => { try { s.fit && s.fit.fit() } catch {} })
          return
        }
        let cancelled = false
        const el = document.createElement("div")
        el.style.height = "100%"
        el.style.minHeight = "0"
        const host = termHostRef.current
        if (!host) return
        host.append(el)
        ensureXterm().then(({ Terminal, FitAddon }) => {
          if (cancelled) return
          const term = new Terminal({
            cursorBlink: true,
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: 13,
            theme: { background: "#0d1117", foreground: "#e6e8ee", cursor: "#1a73e8" },
            scrollback: 4000,
          })
          const fit = FitAddon ? new FitAddon() : null
          if (fit) term.loadAddon(fit)
          term.open(el)
          if (fit) { try { fit.fit() } catch {} }
          const rec = { term, fit, from: 0, timer: null, el }
          holders.current.set(activeId, rec)
          term.onData((d) => { rpc("write", { id: activeId, data: d }).catch(() => {}) })
          const poll = async () => {
            const r = await rpc("read", { id: activeId, from: rec.from }).catch(() => null)
            if (!r || !r.ok) return
            if (r.chunk) { term.write(r.chunk); rec.from = r.next }
            if (r.lossy) term.write("\r\n\x1b[90m[scrollback trimmed]\r\n")
            if (r.closed) term.write("\r\n\x1b[90m[session closed]\r\n")
          }
          poll()
            rec.timer = setInterval(poll, 150)
        }).catch((err) => {
          el.textContent = String(err.message || err)
        })
        return () => {
          cancelled = true
          const s = holders.current.get(activeId)
          if (s && s.el) s.el.hidden = true
        }
      }, [activeId])

      // ResizeObserver on the host
      useEffect(() => {
        const host = termHostRef.current
        if (!host) return
        const ro = new ResizeObserver(() => {
          const s = holders.current.get(activeRef.current)
          if (!s || !s.fit) return
          try {
            s.fit.fit()
            rpc("resize", { id: activeRef.current, cols: s.term.cols, rows: s.term.rows }).catch(() => {})
          } catch {}
        })
        ro.observe(host)
        return () => ro.disconnect()
      }, [])

      useEffect(() => {
        if (!props.visible) return
        const s = holders.current.get(activeRef.current)
        if (s && s.fit) requestAnimationFrame(function () { try { s.fit.fit() } catch {} })
      }, [props.visible])

      const hostNames = useMemo(() => hosts.map((x) => x.host), [hosts])
      return h("div", { style: css.termWrap },
        h("div", { style: css.termBar },
          h("button", { style: css.btn, onClick: openShell }, "Local shell"),
          h("button", { style: css.btn, onClick: () => setShowForm((v) => !v) }, showForm ? "Hide connect" : "SSH host"),
          sessions.map((s) => h("span", {
            key: s.id,
            onClick: () => setActiveId(s.id),
            style: { ...css.chip, cursor: "pointer", opacity: s.id === activeId ? 1 : 0.6 },
            title: s.title,
          }, s.title, " ", h("span", { onClick: (e) => { e.stopPropagation(); closeSess(s.id) }, style: { marginLeft: 4 } }, "x"))),
        ),
        showForm ? h("form", { onSubmit: openSsh, style: { ...css.grid, padding: "0 8px 8px" } },
          h("label", { style: css.label }, "Host",
            h("input", { style: css.input, list: "ax-ssh-hosts", value: form.host, onChange: (e) => setForm({ ...form, host: e.target.value }), placeholder: "192.168.1.10 or ~/.ssh/config alias", required: true })),
          h("datalist", { id: "ax-ssh-hosts" }, hostNames.map((n) => h("option", { key: n, value: n }))),
          h("label", { style: css.label }, "User",
            h("input", { style: css.input, value: form.user, onChange: (e) => setForm({ ...form, user: e.target.value }), placeholder: "root" })),
          h("label", { style: { ...css.label, maxWidth: 90 } }, "Port",
            h("input", { style: css.input, type: "number", value: form.port, onChange: (e) => setForm({ ...form, port: e.target.value }) })),
          h("label", { style: css.label }, "Identity file",
            h("input", { style: css.input, value: form.key, onChange: (e) => setForm({ ...form, key: e.target.value }), placeholder: "~/.ssh/id_ed25519" })),
          h("button", { style: css.btnPrimary, type: "submit" }, "Connect"),
        ) : null,
        connectErr ? h("div", { style: css.err }, connectErr) : null,
        !sessions.length && !connectErr ? h("div", { style: { ...css.empty, padding: 18 } },
          h("div", { style: { fontWeight: 650, marginBottom: 6 } }, "No terminal yet"),
          h("div", null, "Click Local shell to try it on this Mac, or type a host and press Connect."),
          h("div", { style: { marginTop: 4, opacity: 0.75 } },
            "Hosts from ~/.ssh/config appear as you type. Passwords and keys are handled by the real ssh process."),
        ) : null,
        h("div", { style: css.termHost, ref: (el) => { termHostRef.current = el } }),
      )
    }

    function AboutView() {
      const [st, setSt] = useState(null)
      const [readme, setReadme] = useState("")
      const [busy, setBusy] = useState(false)
      const [msg, setMsg] = useState(null)
      const load = useCallback(async () => {
        const s = await rpc("status")
        setSt(s)
        const rm = await rpc("readme")
        if (rm && rm.ok) setReadme(rm.text || "")
      }, [])
      useEffect(() => { load() }, [load])
      const local = async (action) => {
        setBusy(true)
        setMsg(null)
        try {
          const r = await rpc("local", { action })
          setMsg(r && r.ok ? (action + " accepted") : ((r && r.error) || "failed"))
          await load()
        } catch (err) { setMsg(String(err.message || err)) }
        setBusy(false)
      }
      const clusterUp = st && st.local && (st.local.state === "Running" || st.local.state === "Ready")
      return h("div", null,
        h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10 } },
          h(Dot, { on: Boolean(st && st.version && st.version.ok) }),
          h("span", { style: css.title }, "google/ax"),
          h("span", { style: css.chip }, (st && st.version && st.version.line) || "ax not found"),
          h("span", { style: css.sub }, (st && st.axPath) || ""),
        ),
        h("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 } },
          h("button", { style: css.btnPrimary, onClick: () => local("start"), disabled: busy }, "Start local cluster"),
          h("button", { style: css.btn, onClick: () => local("stop"), disabled: busy }, "Stop"),
          h("button", { style: css.btn, onClick: () => local("status"), disabled: busy }, "Status"),
          h("a", { href: "https://github.com/google/ax", target: "_blank", rel: "noreferrer" },
            h("button", { style: css.btn }, "github.com/google/ax"))),
        msg ? h("div", { style: css.ok }, msg) : null,
        st && st.local ? h("div", { style: css.row },
          h("div", { style: { flex: 1 } },
            h("div", { style: { fontWeight: 600 } }, "Local cluster: " + (st.local.state || st.local.error || "unknown")),
            h("div", { style: { fontSize: 12, opacity: 0.65, marginTop: 2 } },
              "substrate=" + (st.local.substrateStatus || "?") + "  ax=" + (st.local.axStatus || "?")),
          ),
          h(Dot, { on: Boolean(clusterUp) }),
        ) : null,
        st ? h("div", { style: { ...css.sub, marginBottom: 8 } },
          "PTY " + (st.hasPty ? "available" : "fallback") + " sessions " + st.sessions,
        ) : null,
        h("div", { style: css.sub }, "Embedded from github.com/google/ax — Agent Executor. This panel drives the CLI and ax ssh."),
        readme ? h("pre", { style: { ...css.pre, marginTop: 10, maxHeight: 360, overflow: "auto" } }, readme.slice(0, 8000)) : null,
      )
    }
    function AxSshPage() {
      const [tab, setTab] = useState("tasks")
      const exposeSsh = useRef(null)
      const [status, setStatus] = useState(null)
      useEffect(() => {
        let live = true
        rpc("status").then(function (r) { if (live) setStatus(r) }).catch(function () {})
        return function () { live = false }
      }, [])
      const tabs = [
        ["tasks", "Tasks"],
        ["term", "Terminal"],
        ["apply", "Apply"],
        ["ax", "AX"],
      ]
      const onSsh = function (task) {
        setTab("term")
        setTimeout(function () {
          if (exposeSsh.current && exposeSsh.current.openAx) exposeSsh.current.openAx(task)
        }, 80)
      }
      const onCmd = function (cmd, title) {
        setTab("term")
        setTimeout(function () {
          if (exposeSsh.current && exposeSsh.current.runCmd) exposeSsh.current.runCmd(cmd, title)
        }, 80)
      }
      const onTerminal = function () { setTab("term") }
      const ver = status && status.version && status.version.line
      const up = Boolean(status && status.local && (status.local.state === "Running" || status.local.state === "Ready"))
      return h("div", { style: css.page },
        h("div", { style: css.header },
          h(Icon, { size: 22 }),
          h("div", null,
            h("div", { style: css.title }, "AX SSH"),
            h("div", { style: css.sub }, "google/ax Agent Executor + SSH"),
          ),
          h("div", { style: { display: "flex", gap: 8, alignItems: "center", marginLeft: "auto", flexWrap: "wrap" } },
            h("span", { style: css.chip }, ver || "ax …"),
            h("span", { style: { display: "flex", alignItems: "center", gap: 6, fontSize: 12, opacity: 0.75 } },
              h(Dot, { on: up }),
              up ? "cluster up" : "cluster down",
            ),
          ),
        ),
        h("div", { style: css.tabbar },
          tabs.map(function (t) {
            return h("button", {
              key: t[0],
              style: Object.assign({}, css.tab, tab === t[0] ? css.tabActive : {}),
              onClick: function () { setTab(t[0]) },
            }, t[1])
          }),
        ),
        h("div", { style: { flex: 1, minHeight: 0, position: "relative" } },
          h("div", { style: { position: "absolute", inset: 0, overflow: "auto", padding: "12px 16px", display: tab === "tasks" ? "block" : "none" } },
            h(TasksView, { onSsh: onSsh, onCmd: onCmd, onTerminal: onTerminal })),
          h("div", { style: { position: "absolute", inset: 0, display: tab === "term" ? "flex" : "none", flexDirection: "column" } },
            h(TermView, { exposeSsh: exposeSsh, visible: tab === "term" })),
          h("div", { style: { position: "absolute", inset: 0, overflow: "auto", padding: "12px 16px", display: tab === "apply" ? "block" : "none" } },
            h(ApplyView)),
          h("div", { style: { position: "absolute", inset: 0, overflow: "auto", padding: "12px 16px", display: tab === "ax" ? "block" : "none" } },
            h(AboutView)),
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(function () {
          return ctx.slots.inject('sidebar.panellist', function () {
            return ctx.slots.register({
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 9,
              label: 'AX SSH',
            }, PanelIcon)
          })
        }, "ax-ssh: panellist")
        ctx.effect(function () {
          return ctx.slots.inject('main', function () {
            return ctx.slots.register({
              name: 'main',
              key: PANEL_ID,
            }, AxSshPage)
          })
        }, "ax-ssh: main")
      },
    }
  },
})
