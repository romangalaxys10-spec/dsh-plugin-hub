/** AX SSH — Host half. google/ax CLI, SSH hosts, and PTY sessions for the sidebar. */
import { readFile } from "node:fs/promises"
import { existsSync } from "node:fs"
import { homedir, platform } from "node:os"
import { join } from "node:path"
import { randomUUID } from "node:crypto"
import { spawn as nodeSpawn } from "node:child_process"
import { fileURLToPath } from "node:url"

export const inject = ["connection", "subprocess"]

const API = "/api/ax-ssh"
const MAX_SESSIONS = 8
const RING_MAX = 512 * 1024
const HERE = fileURLToPath(new URL(".", import.meta.url))

function expandHome(p) {
  if (typeof p !== "string" || p.length === 0) return p
  if (p === "~") return homedir()
  if (p.startsWith("~/")) return join(homedir(), p.slice(2))
  return p
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  })
}

function parseSshConfig() {
  const file = join(homedir(), ".ssh", "config")
  return readFile(file, "utf8").then((text) => {
    const hosts = []
    let cur = null
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim()
      if (!t || t.startsWith("#")) continue
      const m = t.match(/^(\S+)\s+(.*)$/)
      if (!m) continue
      const key = m[1].toLowerCase()
      const val = m[2].trim()
      if (key === "host") {
        if (cur) hosts.push(cur)
        cur = { host: val, hostname: val, user: "", port: 22, identityfile: "" }
      } else if (cur) {
        if (key === "hostname") cur.hostname = val
        else if (key === "user") cur.user = val
        else if (key === "port") cur.port = Number(val) || 22
        else if (key === "identityfile") cur.identityfile = val
      }
    }
    if (cur) hosts.push(cur)
    return hosts.filter((h) => h.host && !h.host.includes("*"))
  }).catch(() => [])
}

function parseTaskTable(text) {
  const lines = String(text || "").split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (lines.length === 0) return []
  const body = /^name\b/i.test(lines[0].trim()) ? lines.slice(1) : lines
  const tasks = []
  for (const line of body) {
    const cols = line.trim().split(/\s{2,}/)
    if (cols.length < 3) continue
    tasks.push({ name: cols[0], atespace: cols[1] ?? "", state: cols[2] ?? "", actor: cols[3] ?? "", age: cols[4] ?? "" })
  }
  return tasks
}

export function apply(ctx, config = {}) {
  const axPath = expandHome(config.axPath || join(homedir(), ".ax", "bin", "ax"))
  const sshPath = expandHome(config.sshPath || "ssh")
  const cwd = expandHome(config.cwd || "~")
  const sessions = new Map()
  const childEnv = () => {
    const env = { HOME: homedir() }
    const keep = ["PATH", "USER", "LOGNAME", "SSH_AUTH_SOCK", "LANG", "LC_ALL", "TMPDIR", "XDG_CONFIG_HOME"]
    for (const k of keep) {
      if (process.env[k]) env[k] = process.env[k]
    }
    const axBin = axPath.slice(0, axPath.lastIndexOf("/"))
    if (axBin && !String(env.PATH || "").includes(axBin)) {
      env.PATH = axBin + ":" + String(env.PATH || "/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin")
    }
    if (!env.PATH) env.PATH = "/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:" + axBin
    return env
  }
  let versionCache = null
  let versionAt = 0
  const hasSp = Boolean(ctx.subprocess?.spawn)
  const hasPty = Boolean(ctx.subprocess?.spawnTerminal)
  ctx.logger?.info?.("ax-ssh: ax=" + axPath + " subprocess=" + hasSp + " pty=" + hasPty)

  async function run(argv, opts = {}) {
    const input = opts.input
    const timeoutMs = opts.timeoutMs ?? 20000
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), timeoutMs)
    try {
      if (ctx.subprocess?.spawn) {
        const handle = ctx.subprocess.spawn({
          argv, cwd,
          env: childEnv(),
          stdio: {
            stdin: input != null ? { data: input } : "ignore",
            stdout: { maxBytes: 2000000 },
            stderr: { maxBytes: 256000 },
          },
          graceMs: 2000,
          signal: ac.signal,
        })
        let outcome
        try { outcome = await handle.done }
        catch (error) { return { code: null, stdout: "", stderr: String(error?.message ?? error) } }
        const stdout = handle.collected?.stdout?.readFrom(0)?.text ?? ""
        const stderr = handle.collected?.stderr?.readFrom(0)?.text ?? ""
        return { code: outcome.exitCode, signal: outcome.signal, stdout, stderr }
      }
      return await new Promise((resolve, reject) => {
        const child = nodeSpawn(argv[0], argv.slice(1), { cwd, env: childEnv(), stdio: ["pipe", "pipe", "pipe"] })
        let stdout = ""
        let stderr = ""
        child.stdout.on("data", (d) => { stdout += d })
        child.stderr.on("data", (d) => { stderr += d })
        child.on("error", reject)
        child.on("close", (code, signal) => resolve({ code, signal, stdout, stderr }))
        if (input != null) child.stdin.end(input)
        else child.stdin.end()
      })
    } finally { clearTimeout(timer) }
  }

  function ringPush(sess, text) {
    sess.chunks.push({ seq: sess.seq, text })
    sess.seq += 1
    sess.bytes += text.length
    while (sess.bytes > RING_MAX && sess.chunks.length > 1) {
      const first = sess.chunks[0]
      sess.bytes -= first.text.length
      sess.chunks.shift()
      sess.lossy = true
    }
  }

  function trackSession(handle, meta) {
    const id = randomUUID()
    const sess = { id, handle, meta, chunks: [], seq: 0, bytes: 0, closed: false, exit: null, lossy: false }
    sessions.set(id, sess)
    const ondata = (chunk) => {
      const text = typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8")
      ringPush(sess, text)
    }
    const onend = () => { sess.closed = true }
    try {
      handle.output.on("data", ondata)
      handle.output.on("end", onend)
      handle.output.on("close", onend)
    } catch (error) {
      ringPush(sess, "\r\n\x1b[31moutput attach failed: " + (error?.message ?? error) + "\x1b[0m\r\n")
      sess.closed = true
    }
    if (handle.done?.then) {
      handle.done.then(
        (outcome) => { sess.exit = outcome ?? null; sess.closed = true },
        (error) => { sess.exit = { error: String(error?.message ?? error) }; sess.closed = true },
      )
    }
    while (sessions.size > MAX_SESSIONS) {
      const oldest = sessions.keys().next().value
      if (oldest === id) break
      const s = sessions.get(oldest)
      try { s?.handle?.terminate?.() } catch { }
      sessions.delete(oldest)
    }
    return sess
  }

  async function openPty(argv, cols = 80, rows = 24, meta = {}) {
    if (ctx.subprocess?.spawnTerminal) {
      const handle = await ctx.subprocess.spawnTerminal({
        argv, cwd, cols, rows,
        env: childEnv(),
        terminalType: "xterm-256color",
        graceMs: 3000,
      })
      return trackSession(handle, { ...meta, argv: argv.slice(0, 3).concat("...") })
    }
    if (platform() === "darwin") {
      const child = nodeSpawn("/usr/bin/script", ["-q", "/dev/null", ...argv], {
        cwd,
        env: Object.assign(childEnv(), { TERM: "xterm-256color" }),
        stdio: ["pipe", "pipe", "pipe"],
      })
      const handle = {
        pid: child.pid,
        output: child.stdout,
        done: new Promise((resolve) => child.on("close", (exitCode, signal) => resolve({ exitCode, signal }))),
        write: async (data) => { child.stdin.write(data) },
        resize: async () => { },
        terminate: async () => { child.kill("SIGHUP") },
      }
      return trackSession(handle, { ...meta, pty: "script" })
    }
    throw new Error("No PTY provider: ctx.subprocess.spawnTerminal is unavailable")
  }

  function readSession(id, from) {
    const s = sessions.get(id)
    if (!s) return { error: "session not found" }
    const parts = []
    for (const c of s.chunks) {
      if (c.seq >= from) parts.push(c.text)
    }
    return { id, title: s.meta?.title ?? "", chunk: parts.join(""), next: s.seq, closed: s.closed, exit: s.exit, lossy: s.lossy }
  }

  async function taskList() {
    if (!existsSync(axPath)) {
      return { ok: false, clusterDown: true, error: "ax CLI not found at " + axPath + ". Set axPath in the plugin config, or install AX: curl -fsSL https://github.com/google/ax/releases/latest/download/install.sh | sh", tasks: [] }
    }
    const r = await run([axPath, "get", "tasks"], { timeoutMs: 12000 })
    if (r.code !== 0 || !r.stdout.trim()) {
      const raw = (r.stderr || r.stdout || ("ax get tasks exited " + r.code + " with no output")).slice(0, 800)
      const clusterDown = /deadline|container engine|NotFound|unavailable|connection refused|no running/i.test(raw)
      return {
        ok: false,
        clusterDown: true,
        error: "AX local cluster is not running (or ax could not list tasks). Plain SSH still works. Detail: " + raw,
        raw,
        tasks: [],
      }
    }
    return { ok: true, tasks: parseTaskTable(r.stdout), raw: r.stdout.slice(0, 4000) }
  }

  async function localStatus() {
    const r = await run([axPath, "local", "status", "-o", "json"], { timeoutMs: 15000 })
    let parsed = null
    try { parsed = JSON.parse(r.stdout) } catch { }
    return {
      ok: r.code === 0,
      parsed: parsed ?? null,
      state: parsed?.state ?? null,
      axStatus: parsed?.axStatus ?? null,
      substrateStatus: parsed?.substrateStatus ?? null,
      error: r.code !== 0 ? (r.stderr || r.stdout).slice(0, 800) : null,
      raw: (r.stdout || r.stderr).slice(0, 2000),
    }
  }

  async function version() {
    if (versionCache && Date.now() - versionAt < 60000) return versionCache
    const r = await run([axPath, "version"], { timeoutMs: 8000 })
    versionCache = { ok: r.code === 0, line: (r.stdout || r.stderr).trim().slice(0, 200) || "ax (no output)", exists: r.code === 0 }
    versionAt = Date.now()
    return versionCache
  }

  function sshArgv(body) {
    const host = String(body.host || "").trim()
    if (!host) throw new Error("host is required")
    const args = [sshPath]
    const port = Number(body.port) || 22
    if (port !== 22) args.push("-p", String(port))
    if (body.key) args.push("-i", expandHome(body.key))
    if (body.extra && Array.isArray(body.extra)) args.push(...body.extra.map(String))
    const user = String(body.user || "").trim()
    args.push(user ? user + "@" + host : host)
    if (body.cmd) args.push(String(body.cmd))
    return args
  }

  async function rpc(op, body) {
    switch (op) {
      case "status": {
        const [ver, local] = await Promise.all([version(), localStatus()])
        return { ok: true, axPath, hasSubprocess: hasSp, hasPty, sessions: sessions.size, version: ver, local }
      }
      case "tasks":
        return taskList()
      case "taskAction": {
        const name = String(body.name || "").trim()
        const action = String(body.action || "")
        const allowed = new Set(["resume", "suspend", "delete", "describe"])
        if (!name || !allowed.has(action)) return { ok: false, error: "name and action (resume|suspend|delete|describe) required" }
        const r = await run([axPath, action, "task", name], { timeoutMs: 20000 })
        return { ok: r.code === 0, stdout: r.stdout.slice(0, 8000), stderr: r.stderr.slice(0, 4000), code: r.code }
      }
      case "apply": {
        const yaml = String(body.yaml || "")
        if (!yaml.trim()) return { ok: false, error: "yaml is required" }
        const r = await run([axPath, "apply", "-f", "-"], { input: yaml, timeoutMs: 30000 })
        return { ok: r.code === 0, stdout: r.stdout.slice(0, 8000), stderr: r.stderr.slice(0, 4000), code: r.code }
      }
      case "local": {
        const action = String(body.action || "status")
        if (action === "status") return localStatus()
        if (action === "start" || action === "stop" || action === "delete") {
          const argv = [axPath, "local", action]
          if (ctx.subprocess?.spawn) {
            ctx.subprocess.spawn({
              argv, cwd,
              stdio: { stdin: "ignore", stdout: { maxBytes: 64000 }, stderr: { maxBytes: 64000 } },
              graceMs: 5000,
            })
            return { ok: true, started: action }
          }
          const child = nodeSpawn(argv[0], argv.slice(1), { cwd, detached: true, stdio: "ignore" })
          child.unref()
          return { ok: true, started: action }
        }
        return { ok: false, error: "action must be start|stop|status|delete" }
      }
      case "sshHosts":
        return { ok: true, hosts: await parseSshConfig() }
      case "readme": {
        try {
          const res = await fetch("https://raw.githubusercontent.com/google/ax/main/README.md", { signal: AbortSignal.timeout(10000) })
          const text = await res.text()
          return { ok: res.ok, text: text.slice(0, 40000) }
        } catch (error) {
          return { ok: false, error: String(error?.message ?? error), text: "" }
        }
      }
      case "open": {
        const kind = String(body.kind || "shell")
        let argv
        let title
        if (kind === "ax") {
          const task = String(body.task || "").trim()
          if (!task) return { ok: false, error: "task is required" }
          argv = [axPath, "ssh", task]
          if (body.cmd) argv.push("--", String(body.cmd))
          title = "ax ssh " + task
        } else if (kind === "ssh") {
          argv = sshArgv(body)
          title = body.user ? body.user + "@" + body.host : String(body.host)
        } else if (kind === "shell") {
          argv = [process.env.SHELL || "/bin/zsh", "-l"]
          title = "local shell"
        } else if (kind === "cmd") {
          const cmd = String(body.cmd || "").trim()
          if (!cmd) return { ok: false, error: "cmd is required" }
          argv = [process.env.SHELL || "/bin/zsh", "-lc", cmd]
          title = cmd.slice(0, 60)
        } else {
          return { ok: false, error: "kind must be ax|ssh|shell|cmd" }
        }
        const sess = await openPty(argv, Number(body.cols) || 80, Number(body.rows) || 24, { title, kind })
        return { ok: true, id: sess.id, title: sess.meta.title, pty: hasPty }
      }
      case "read": {
        const s = readSession(String(body.id || ""), Number(body.from) || 0)
        if (s.error) return { ok: false, error: s.error }
        return { ok: true, ...s }
      }
      case "write": {
        const s = sessions.get(String(body.id || ""))
        if (!s) return { ok: false, error: "session not found" }
        await s.handle.write(String(body.data ?? ""))
        return { ok: true }
      }
      case "resize": {
        const s = sessions.get(String(body.id || ""))
        if (!s) return { ok: false, error: "session not found" }
        await s.handle.resize(Number(body.cols) || 80, Number(body.rows) || 24)
        return { ok: true }
      }
      case "close": {
        const s = sessions.get(String(body.id || ""))
        if (!s) return { ok: true, closed: true }
        try { await s.handle.terminate?.() } catch { }
        sessions.delete(String(body.id))
        return { ok: true }
      }
      case "ping":
        return { ok: true, pong: Date.now() }
      default:
        return { ok: false, error: "unknown op " + op }
    }
  }

  async function serveVendor(file, type) {
    try {
      const data = await readFile(join(HERE, "vendor", file))
      return new Response(data, { headers: { "content-type": type, "cache-control": "public, max-age=86400" } })
    } catch (error) {
      return new Response(String(error?.message ?? error), { status: 404 })
    }
  }

  ctx.effect(
    () => ctx.connection.fetch.register({
      path: API + "/rpc",
      methods: ["GET", "POST"],
      fetch: async (request) => {
        try {
          let body = {}
          if (request.method === "POST") {
            const text = await request.text()
            body = text ? JSON.parse(text) : {}
          } else {
            const url = new URL(request.url)
            body = { op: url.searchParams.get("op") }
          }
          return json(await rpc(String(body.op || ""), body))
        } catch (error) {
          return json({ ok: false, error: String(error?.message ?? error) }, 500)
        }
      },
    }),
    "ax-ssh: rpc route",
  )

  ctx.effect(
    () => ctx.connection.fetch.register({ path: API + "/xterm.js", methods: ["GET"], fetch: () => serveVendor("xterm.js", "text/javascript; charset=utf-8") }),
    "ax-ssh: xterm.js",
  )
  ctx.effect(
    () => ctx.connection.fetch.register({ path: API + "/xterm.css", methods: ["GET"], fetch: () => serveVendor("xterm.css", "text/css; charset=utf-8") }),
    "ax-ssh: xterm.css",
  )
  ctx.effect(
    () => ctx.connection.fetch.register({ path: API + "/fit.js", methods: ["GET"], fetch: () => serveVendor("addon-fit.js", "text/javascript; charset=utf-8") }),
    "ax-ssh: fit.js",
  )

  ctx.effect(
    () => () => {
      for (const s of sessions.values()) {
        try { s.handle?.terminate?.() } catch { }
      }
      sessions.clear()
    },
    "ax-ssh: reap ptys",
  )

  ctx.logger?.info?.("ax-ssh: api on " + API)
}
