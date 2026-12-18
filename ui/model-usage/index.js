/**
 * Model usage for DeepSeek Harness.
 *
 * Scans durable session logs (session.v4.jsonl.zstd / .jsonl) for
 * assistant/message usage + model source, then serves ZCode-style
 * per-model / per-day / per-session totals to a sidebar panel and a tool.
 *
 * Read-only. No prices are hardcoded. Cache-read tokens are shown separately
 * so 1M-context cache hits are not mistaken for uncached spend.
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { zstdDecompress } from 'node:zlib'
import { promisify } from 'node:util'

const zstd = promisify(zstdDecompress)
const SESSIONS_DIR = join(homedir(), '.dsh', 'sessions')

export const name = 'model-usage'
export const inject = ['tools']

const DEFAULTS = Object.freeze({
  daysDefault: 7,
  maxSessions: 400,
  maxFileBytes: 64 * 1024 * 1024,
})

function defineTool(options) {
  const properties = {}
  const required = []
  for (const [name, spec] of Object.entries(options.parameters ?? {})) {
    const prop = { type: spec.type, description: spec.description }
    if (spec.enum) prop.enum = spec.enum
    if (spec.default !== undefined) prop.default = spec.default
    properties[name] = prop
    if (spec.required) required.push(name)
  }
  return {
    name: options.name,
    description: options.description,
    parameters: { type: 'object', properties, required, additionalProperties: false },
    output: {
      schema: { type: 'object' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    timeoutMs: options.timeoutMs,
    async execute(args, exec) {
      return options.execute(args, exec)
    },
  }
}

function emptyTotals() {
  return {
    requests: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    peakPromptTokens: 0,
    peakTotalTokens: 0,
  }
}

function addUsage(target, usage) {
  const input = num(usage.inputTokens)
  const cacheRead = num(usage.cacheReadTokens)
  const cacheWrite = num(usage.cacheWriteTokens)
  const output = num(usage.outputTokens)
  const total = num(usage.totalTokens) || (input + cacheRead + cacheWrite + output)
  target.requests += 1
  target.inputTokens += input
  target.cacheReadTokens += cacheRead
  target.cacheWriteTokens += cacheWrite
  target.outputTokens += output
  target.totalTokens += total
  const prompt = input + cacheRead + cacheWrite
  if (prompt > target.peakPromptTokens) target.peakPromptTokens = prompt
  if (total > target.peakTotalTokens) target.peakTotalTokens = total
}

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function bucket(map, key) {
  let row = map.get(key)
  if (row === undefined) {
    row = { key, ...emptyTotals(), firstTime: Infinity, lastTime: 0 }
    map.set(key, row)
  }
  return row
}

function touchTime(row, time) {
  if (time < row.firstTime) row.firstTime = time
  if (time > row.lastTime) row.lastTime = time
}

function dayKey(ms) {
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function projectFromDir(dirName) {
  // --Users-d-Documents-Projects-MAC~0020Engineering-- -> MAC Engineering
  const raw = String(dirName || '').replace(/^--+|--+$/g, '')
  const decoded = (() => {
    try {
      return decodeURIComponent(raw.replaceAll('~0020', ' ').replaceAll('--', '/'))
    } catch {
      return raw.replaceAll('~0020', ' ')
    }
  })()
  const parts = decoded.split('/').filter(Boolean)
  return parts.slice(-2).join('/') || parts.at(-1) || '(unknown)'
}

/** One assistant usage row, already filtered to model sources. */
function rowFromEvent(ev, sessionFile) {
  const data = ev?.data
  if (data === null || typeof data !== 'object') return null
  const usage = data.usage
  if (usage === null || typeof usage !== 'object') return null
  const message = data.message
  const source = message?.source
  if (source === null || typeof source !== 'object' || source.kind !== 'model') return null
  const model = typeof source.model === 'string' && source.model ? source.model : 'unknown'
  const provider = typeof source.provider === 'string' && source.provider ? source.provider : 'unknown'
  if (!num(usage.inputTokens) && !num(usage.outputTokens) && !num(usage.cacheReadTokens) && !num(usage.totalTokens)) return null
  const time = typeof ev.time === 'number' ? ev.time : Date.parse(ev.time)
  return {
    time: Number.isFinite(time) ? time : 0,
    turn: typeof data.turn === 'number' ? data.turn : 0,
    step: typeof data.step === 'number' ? data.step : 0,
    provider,
    model,
    usage,
    sessionId: sessionFile.sessionId,
    project: sessionFile.project,
    title: sessionFile.title,
  }
}

function titleFromFirstUser(events) {
  for (const ev of events) {
    if (ev?.type !== 'user/message') continue
    const content = ev?.data?.content
    if (!Array.isArray(content)) continue
    for (const block of content) {
      if (block?.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
        const text = block.text.replace(/\s+/g, ' ').trim()
        if (text.length >= 4 && !text.startsWith('<system-reminder')) {
          return text.slice(0, 90)
        }
      }
    }
  }
  return ''
}

function parseNdjson(buf) {
  const events = []
  const text = buf.toString('utf8')
  let title = ''
  for (const line of text.split('\n')) {
    if (!line || line[0] !== '{') continue
    let ev
    try {
      ev = JSON.parse(line)
    } catch {
      continue
    }
    if (ev?.type === 'user/message' && !title) title = titleFromFirstUser([ev]) || title
    events.push(ev)
  }
  return { events, title }
}

async function decompressSession(file, signal) {
  const raw = await readFile(file.path, { signal })
  if (file.kind === 'zstd') {
    const buf = await zstd(raw)
    return buf
  }
  return raw
}

class UsageStore {
  #cache = new Map()
  #scanning = null
  #lastScan = 0
  #snapshot = null

  constructor(cfg) {
    this.cfg = cfg
  }

  async listSessionFiles(signal) {
    const out = []
    let projectDirs = []
    try {
      projectDirs = await readdir(SESSIONS_DIR, { withFileTypes: true })
    } catch {
      return out
    }
    for (const ent of projectDirs) {
      if (!ent.isDirectory()) continue
      const project = projectFromDir(ent.name)
      const projectPath = join(SESSIONS_DIR, ent.name)
      let children
      try {
        children = await readdir(projectPath, { withFileTypes: true })
      } catch {
        continue
      }
      for (const child of children) {
        if (!child.isDirectory()) continue
        const dir = join(projectPath, child.name)
        const sessionId = child.name.replace(/^session-/, '')
        for (const kind of ['zstd', 'plain']) {
          const name = kind === 'zstd' ? 'session.v4.jsonl.zstd' : 'session.v4.jsonl'
          const path = join(dir, name)
          try {
            const st = await stat(path)
            if (!st.isFile()) continue
            if (st.size > this.cfg.maxFileBytes) continue
            out.push({
              path,
              kind,
              sessionId,
              project,
              mtimeMs: st.mtimeMs,
              size: st.size,
            })
            break
          } catch {}
        }
        if (signal?.aborted) return out
      }
    }
    out.sort((a, b) => b.mtimeMs - a.mtimeMs)
    return out.slice(0, this.cfg.maxSessions)
  }

  async scan(signal) {
    if (this.#scanning) return this.#scanning
    this.#scanning = this.#scan(signal).finally(() => {
      this.#scanning = null
      this.#lastScan = Date.now()
    })
    return this.#scanning
  }

  async #scan(signal) {
    const files = await this.listSessionFiles(signal)
    const rows = []
    const sessions = new Map()
    let scanned = 0
    let skipped = 0
    for (const file of files) {
      signal?.throwIfAborted()
      const cached = this.#cache.get(file.path)
      if (cached && cached.mtimeMs === file.mtimeMs && cached.size === file.size) {
        rows.push(...cached.rows)
        sessions.set(cached.session.key, cached.session)
        scanned++
        continue
      }
      try {
        if (signal?.aborted) break
        const buf = await decompressSession(file, signal)
        const { events, title } = parseNdjson(buf)
        const fileRows = []
        let firstTime = Infinity
        let lastTime = 0
        let requests = 0
        for (const ev of events) {
          const row = rowFromEvent(ev, {
            sessionId: file.sessionId,
            project: file.project,
            title,
          })
          if (row === null) continue
          fileRows.push(row)
          requests++
          if (row.time) {
            if (row.time < firstTime) firstTime = row.time
            if (row.time > lastTime) lastTime = row.time
          }
        }
        const session = {
          key: file.sessionId,
          sessionId: file.sessionId,
          project: file.project,
          title: title || file.sessionId.slice(0, 12),
          path: file.path,
          mtimeMs: file.mtimeMs,
          rows: fileRows,
          requests,
          firstTime: Number.isFinite(firstTime) ? firstTime : 0,
          lastTime: Number.isFinite(lastTime) ? lastTime : file.mtimeMs,
          ...emptyTotals(),
        }
        for (const row of fileRows) addUsage(session, row.usage)
        this.#cache.set(file.path, {
          mtimeMs: file.mtimeMs,
          size: file.size,
          rows: fileRows,
          session,
        })
        rows.push(...fileRows)
        sessions.set(session.key, session)
        scanned++
      } catch (error) {
        skipped++
        if (signal?.aborted) break
      }
    }
    this.#snapshot = { rows, sessions, scanned, skipped, finishedAt: Date.now() }
    return this.#snapshot
  }

  peek() {
    return this.#snapshot
  }

  /** Force a refresh if the last scan is older than ttlMs. */
  async ensure(signal, ttlMs = 15_000) {
    if (this.#snapshot && Date.now() - this.#lastScan < ttlMs) return this.#snapshot
    return this.scan(signal)
  }
}

function inRange(time, fromMs) {
  return fromMs === 0 || time >= fromMs
}

function rangeStart(days) {
  if (!Number.isFinite(days) || days <= 0) return 0
  return Date.now() - days * 86_400_000
}

function summarize(rows, fromMs) {
  const totals = emptyTotals()
  const models = new Map()
  const days = new Map()
  const sessions = new Map()
  const providers = new Map()
  let firstTime = Infinity
  let lastTime = 0
  for (const row of rows) {
    if (!inRange(row.time, fromMs)) continue
    addUsage(totals, row.usage)
    if (row.time) {
      if (row.time < firstTime) firstTime = row.time
      if (row.time > lastTime) lastTime = row.time
    }
    const modelKey = `${row.provider}/${row.model}`
    const m = bucket(models, modelKey)
    addUsage(m, row.usage)
    m.provider = row.provider
    m.model = row.model
    touchTime(m, row.time)
    const d = bucket(days, dayKey(row.time || Date.now()))
    addUsage(d, row.usage)
    touchTime(d, row.time || Date.now())
    const s = bucket(sessions, row.sessionId)
    addUsage(s, row.usage)
    s.project = row.project
    s.title = row.title
    touchTime(s, row.time)
    const p = bucket(providers, row.provider)
    addUsage(p, row.usage)
    touchTime(p, row.time)
  }
  const sortTotals = (a, b) => b.totalTokens - a.totalTokens || b.requests - a.requests
  const pick = (map) =>
    [...map.values()]
      .map((r) => ({
        ...r,
        firstTime: Number.isFinite(r.firstTime) ? r.firstTime : 0,
      }))
      .sort(sortTotals)
  return {
    totals,
    models: pick(models),
    days: pick(days).sort((a, b) => b.key.localeCompare(a.key)),
    sessions: pick(sessions),
    providers: pick(providers),
    firstTime: Number.isFinite(firstTime) ? firstTime : 0,
    lastTime,
  }
}

function publicSnapshot(snap, days) {
  const fromMs = rangeStart(days)
  const core = summarize(snap.rows, fromMs)
  return {
    generatedAt: Date.now(),
    days: days > 0 ? days : 0,
    scanned: snap.scanned,
    skipped: snap.skipped,
    finishedAt: snap.finishedAt,
    ...core,
    sessions: core.sessions.slice(0, 40),
    sessionCount: core.sessions.length,
    modelCount: core.models.length,
  }
}

export function apply(ctx, config = {}) {
  const cfg = { ...DEFAULTS, ...config }
  const store = new UsageStore(cfg)

  async function report(days, signal) {
    const snap = await store.ensure(signal)
    return publicSnapshot(snap, days ?? cfg.daysDefault)
  }

  const tools = []
  function register(tool) {
    const disposer = ctx.effect
      ? ctx.effect(() => ctx.tools.register(tool), `model-usage:${tool.name}`)
      : ctx.tools.register(tool)
    tools.push(disposer)
  }

  register(defineTool({
    name: 'usage_report',
    description:
      'Aggregate DeepSeek Harness token usage from local session logs: per model, per day, and totals. Cache-read tokens are separate. No cloud, no prices unless configured.',
    parameters: {
      days: { type: 'number', description: 'Look-back window in days. 0 = all time. Default 7.' },
    },
    timeoutMs: 30000,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const days = typeof args.days === 'number' ? args.days : cfg.daysDefault
      const snap = await store.ensure(exec.signal, 5_000)
      const out = publicSnapshot(snap, days)
      // Keep the tool result bounded.
      out.sessions = out.sessions.slice(0, 15)
      out.days = out.days.slice(0, 31)
      out.models = out.models.slice(0, 20)
      return out
    },
  }))

  register(defineTool({
    name: 'usage_refresh',
    description: 'Force a rescan of DSH session logs and return the all-time model usage totals.',
    parameters: {},
    timeoutMs: 60000,
    async execute(_args, exec) {
      const snap = await store.scan(exec.signal)
      return publicSnapshot(snap, 0)
    },
  }))

  // HTTP API for the sidebar and Settings pages.
  // Handlers never reject: the /api last-resort guard would turn a throw into HTTP 400.
  const connection = ctx.get?.('connection')
  if (connection?.fetch?.register !== undefined) {
    const json = (value, status = 200) =>
      new Response(JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? Number(v) : v)), {
        status,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      })
    const emptyView = (error) => ({
      generatedAt: Date.now(),
      days: 7,
      scanned: 0,
      skipped: 0,
      finishedAt: Date.now(),
      totals: emptyTotals(),
      models: [],
      days: [],
      sessions: [],
      providers: [],
      sessionCount: 0,
      modelCount: 0,
      firstTime: 0,
      lastTime: 0,
      error,
    })
    const daysFromRequest = (request) => {
      try {
        const url = new URL(request.url)
        const raw = url.searchParams.get('days')
        const n = raw === null || raw === '' ? cfg.daysDefault : Number(raw)
        return Number.isFinite(n) ? n : cfg.daysDefault
      } catch {
        return cfg.daysDefault
      }
    }
    ctx.effect(
      () =>
        connection.fetch.register({
          path: '/api/model-usage/ping',
          methods: ['GET', 'POST'],
          requestBody: 'buffered',
          fetch: async () => json({ ok: true, at: Date.now() }),
        }),
      'model-usage: ping route',
    )
    ctx.effect(
      () =>
        connection.fetch.register({
          path: '/api/model-usage/summary',
          methods: ['GET', 'POST'],
          requestBody: 'buffered',
          fetch: async (request) => {
            try {
              const days = daysFromRequest(request)
              const snap = await store.ensure(undefined, 10_000)
              return json(publicSnapshot(snap, days))
            } catch (error) {
              return json(emptyView(String(error?.stack || error?.message || error).slice(0, 1200)))
            }
          },
        }),
      'model-usage: summary route',
    )
    ctx.effect(
      () =>
        connection.fetch.register({
          path: '/api/model-usage/refresh',
          methods: ['GET', 'POST'],
          requestBody: 'buffered',
          fetch: async () => {
            try {
              const snap = await store.scan()
              return json(publicSnapshot(snap, 0))
            } catch (error) {
              return json(emptyView(String(error?.stack || error?.message || error).slice(0, 1200)))
            }
          },
        }),
      'model-usage: refresh route',
    )
  }

  return {
    dispose() {
      for (const d of tools) d?.()
    },
  }
}
