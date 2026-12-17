// dsh zcode-bridge — work on the same ZCode sessions/projects in DeepSeek Harness.
//
// ZCode (Z.ai desktop) stores its live session corpus in SQLite at
// ~/.zcode/cli/db/db.sqlite (session / message / part). This plugin opens that
// DB READ-ONLY and exposes:
//
//   zcode_projects        list ZCode project directories
//   zcode_sessions        list sessions (filter by project / title / cwd)
//   zcode_read_session    render one session as a readable transcript
//   zcode_import_session  import one session as a real stored DSH Session
//   zcode_import_sessions batch-import a project's sessions
//
// Imported sessions keep the original cwd, title, createdAt, and conversation
// history (user/assistant text, reasoning, tool calls + results). They land in
// the matching DSH workspace (created if needed) so you can continue the work
// in this GUI against the same files. ZCode's own DB is never written.
//
// Install in a profile patch:
//   - insert:
//       - id: zcode-bridge
//         name: '~/.dsh/profiles/web/plugins/zcode-bridge.mjs'

import { defineTool } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import os from 'node:os'
import { realpath, stat } from 'node:fs/promises'
import { brandNumber, brandString } from '@deepseek-ai/dsh-brand'
import {
  SESSION_FORMAT_VERSION,
  validateSessionLog,
} from '@deepseek-ai/dsh-session'
import { normalizeSessionTitle } from '@deepseek-ai/dsh-session-title'

export const name = 'zcode-bridge'
export const inject = ['tools', 'sessionPersistence', 'workspaceRegistry', 'connection']

const API_BASE = '/api/zcode-bridge'

export const Config = z.object({
  dbPath: z.string().default(join(os.homedir(), '.zcode/cli/db/db.sqlite')),
  maxToolOutputChars: z.number().default(12_000),
  maxReasoningChars: z.number().default(20_000),
  maxTranscriptChars: z.number().default(48_000),
  defaultImportLimit: z.number().default(25),
  autoWorkspace: z.boolean().default(true),
})

// ---------------------------------------------------------------------------
// ZCode SQLite access (read-only)
// ---------------------------------------------------------------------------

/** Open the live ZCode DB read-only. WAL + existing -shm make this safe. */
export function openZcodeDb(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true })
  db.exec('PRAGMA query_only = 1')
  return db
}

function reopen(db, dbPath) {
  try { db.close() } catch { /* already closed */ }
  return openZcodeDb(dbPath)
}

/** Run a prepared query; the boxed handle is reopened by `withDb` on failure. */
function query(db, dbPath, sql, params = []) {
  return db.prepare(sql).all(...params)
}

const SESSION_COLS = `
  s.id, s.project_id, s.directory, s.title, s.task_type,
  s.time_created, s.time_updated, s.time_archived, s.time_deleted,
  s.summary_additions, s.summary_deletions, s.summary_files
`

function mapSession(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    directory: row.directory,
    title: row.title,
    taskType: row.task_type,
    timeCreated: row.time_created,
    timeUpdated: row.time_updated,
    timeArchived: row.time_archived ?? null,
    deleted: row.time_deleted != null,
    additions: row.summary_additions ?? null,
    deletions: row.summary_deletions ?? null,
    files: row.summary_files ?? null,
  }
}

/** List distinct ZCode projects with session counts, most recently active first. */
export function listProjects(db, dbPath) {
  const rows = query(db, dbPath, `
    SELECT
      project_id,
      MIN(directory) AS directory,
      COUNT(*) AS sessions,
      SUM(CASE WHEN task_type = 'interactive' THEN 1 ELSE 0 END) AS interactive,
      MAX(time_updated) AS time_updated
    FROM session
    WHERE time_deleted IS NULL
    GROUP BY project_id
    ORDER BY time_updated DESC
  `)
  return rows.map(row => ({
    projectId: row.project_id,
    directory: row.directory,
    sessions: Number(row.sessions ?? 0),
    interactive: Number(row.interactive ?? 0),
    lastUpdated: row.time_updated,
  }))
}

/**
 * List ZCode sessions, most recently updated first.
 * @param opts - project, directory, q (title/directory LIKE), taskType, limit, offset
 */
export function listSessions(db, dbPath, opts = {}) {
  const where = ['s.time_deleted IS NULL']
  const params = []
  if (opts.projectId) {
    where.push('s.project_id = ?')
    params.push(opts.projectId)
  }
  if (opts.directory) {
    where.push('s.directory = ?')
    params.push(opts.directory)
  }
  if (opts.q) {
    where.push('(s.title LIKE ? OR s.directory LIKE ?)')
    const like = `%${opts.q}%`
    params.push(like, like)
  }
  if (opts.taskType) {
    where.push('s.task_type = ?')
    params.push(opts.taskType)
  } else if (!opts.includeSubagents) {
    where.push("s.task_type NOT IN ('subagent_child')")
  }
  const limit = Math.max(1, Math.min(200, opts.limit ?? 40))
  const offset = Math.max(0, opts.offset ?? 0)
  const rows = query(
    db, dbPath,
    `SELECT ${SESSION_COLS},
       (SELECT COUNT(*) FROM message m WHERE m.session_id = s.id) AS message_count
     FROM session s
     WHERE ${where.join(' AND ')}
     ORDER BY s.time_updated DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  )
  return rows.map(row => ({
    ...mapSession(row),
    messageCount: Number(row.message_count ?? 0),
  }))
}

/** Load one ZCode session row, or undefined. */
export function getZcodeSession(db, dbPath, id) {
  const rows = query(
    db, dbPath,
    `SELECT ${SESSION_COLS},
       (SELECT COUNT(*) FROM message m WHERE m.session_id = s.id) AS message_count
     FROM session s WHERE s.id = ?`,
    [id],
  )
  if (rows.length === 0) return undefined
  return { ...mapSession(rows[0]), messageCount: Number(rows[0].message_count ?? 0) }
}

/**
 * Load messages + parts for one session, ordered by insert time.
 * Parts are grouped by message id.
 */
export function loadSessionMessages(db, dbPath, sessionId) {
  const messages = query(
    db, dbPath,
    `SELECT id, data, time_created, sequence
     FROM message
     WHERE session_id = ?
     ORDER BY time_created, rowid`,
    [sessionId],
  )
  const parts = query(
    db, dbPath,
    `SELECT message_id, data, time_created
     FROM part
     WHERE session_id = ?
     ORDER BY time_created, rowid`,
    [sessionId],
  )
  const parsedMessages = []
  const byMessageId = new Map()
  for (const row of messages) {
    let data
    try { data = JSON.parse(row.data) } catch { continue }
    const role = data?.role
    if (role !== 'user' && role !== 'assistant') continue
    const msg = {
      id: row.id,
      role,
      data,
      timeCreated: data?.time?.created ?? row.time_created,
      modelId: data?.modelID ?? data?.model?.modelID ?? null,
      providerId: data?.providerID ?? data?.providerId ?? null,
      semantics: data?.semantics ?? null,
      parts: [],
    }
    parsedMessages.push(msg)
    byMessageId.set(msg.id, msg)
  }
  for (const row of parts) {
    const owner = byMessageId.get(row.message_id)
    if (owner === undefined) continue
    let data
    try { data = JSON.parse(row.data) } catch { continue }
    if (data && typeof data === 'object') owner.parts.push(data)
  }
  return { messages: parsedMessages, partsByMessage: byMessageId }
}

// ---------------------------------------------------------------------------
// ZCode → DSH session-log conversion
// ---------------------------------------------------------------------------

function clip(text, max, label) {
  const s = typeof text === 'string' ? text : String(text ?? '')
  if (s.length <= max) return s
  return `${s.slice(0, max)}\n\n[${label} truncated; ${s.length - max} chars omitted]`
}

function isRealUser(msg) {
  const origin = msg.semantics?.origin
  if (origin === 'system' || origin === 'tool' || origin === 'model') return false
  const kind = msg.semantics?.kind
  if (kind === 'timeline_event') return false
  return true
}

function userTextParts(msg) {
  const lines = []
  const files = []
  for (const part of msg.parts) {
    if (part?.type === 'text' && typeof part.text === 'string') {
      if (part.text.trim().length > 0) lines.push(part.text)
    } else if (part?.type === 'file') {
      const name = part.filename ?? part.url ?? 'file'
      const path = part.url ?? part.source?.path ?? ''
      files.push(path ? `[attached file: ${name} — ${path}]` : `[attached file: ${name}]`)
    }
  }
  return { text: lines.join('\n'), files }
}

function toolStateOf(part) {
  const state = part?.state ?? {}
  const input = state.input ?? {}
  const output = typeof state.output === 'string'
    ? state.output
    : state.output == null ? '' : JSON.stringify(state.output)
  const status = state.status ?? 'completed'
  return { input, output, status }
}

/**
 * Convert a loaded ZCode session into a DSH seed log.
 * Pure aside from id minting. Returns { title, createdAt, events, turns, dropped }.
 */
export function convertZcodeSession(zc, opts = {}) {
  const maxToolOutputChars = opts.maxToolOutputChars ?? 12_000
  const maxReasoningChars = opts.maxReasoningChars ?? 20_000
  const maxMessages = opts.maxMessages ?? 400
  const maxTitleBytes = opts.maxTitleBytes ?? 80
  const createId = opts.createId ?? randomUUID

  // Keep only messages that carry model-visible content.
  const useful = []
  for (const msg of zc.messages) {
    if (msg.role === 'user') {
      if (!isRealUser(msg)) continue
      const { text, files } = userTextParts(msg)
      if (text.trim().length === 0 && files.length === 0) continue
      useful.push(msg)
    } else {
      const hasContent = msg.parts.some(p =>
        p?.type === 'text' || p?.type === 'reasoning' || p?.type === 'tool' || p?.type === 'file',
      )
      if (!hasContent) continue
      useful.push(msg)
    }
  }

  const selected = useful.length > maxMessages ? useful.slice(-maxMessages) : useful

  // Pair user prompts with the assistant steps that follow. A user immediately
  // followed by another user is treated as an edit/resend: keep the newer one.
  const turns = []
  for (const msg of selected) {
    if (msg.role === 'user') {
      const last = turns[turns.length - 1]
      if (last !== undefined && last.assistants.length === 0) {
        last.user = msg
      } else {
        turns.push({ user: msg, assistants: [] })
      }
    } else {
      const last = turns[turns.length - 1]
      if (last === undefined) continue
      last.assistants.push(msg)
    }
  }

  const events = []
  let time = 0
  let droppedAssistants = 0

  const add = (event, msgTime) => {
    if (typeof msgTime === 'number' && Number.isFinite(msgTime) && msgTime > 0) {
      time = Math.max(time, msgTime)
    }
    const { seq: _omit, time: _omitTime, ...rest } = event
    events.push({ ...rest, seq: events.length, time })
  }

  const id = () => brandString(createId())

  let turn = 0
  for (const pair of turns) {
    turn += 1
    let step = 1
    const userTime = pair.user.timeCreated
    add({ type: 'turn/start', data: { turn } }, userTime)
    add({ type: 'step/start', data: { turn, step } }, userTime)
    if (turn === 1) {
      // Empty system head holds surface node 0 so a resumed Agent replaces it.
      const head = {
        id: id(),
        role: 'system',
        content: [],
        source: { kind: 'system-prompt' },
      }
      add({ type: 'system/message', data: { turn, step, message: head }, surfaceOp: 'append' }, userTime)
    }

    const { text, files } = userTextParts(pair.user)
    const content = []
    for (const file of files) content.push({ type: 'text', text: file })
    content.push({ type: 'text', text: text.trim().length > 0 ? text : '' })
    const userMessage = {
      id: id(),
      role: 'user',
      content,
      source: { kind: 'user' },
    }
    add({ type: 'user/message', data: userMessage, surfaceOp: 'append' }, userTime)

    if (turn === 1) {
      const rawTitle = typeof zc.session?.title === 'string' ? zc.session.title : text
      const title = normalizeSessionTitle(rawTitle ?? '', maxTitleBytes)
      if (title.length > 0) {
        add({ type: 'session/title', data: { title, messageSeqs: [], source: { kind: 'user' } } }, userTime)
      }
    }

    if (pair.assistants.length === 0) {
      add({ type: 'step/end', data: { turn, step } }, userTime)
      add({
        type: 'turn/end',
        data: {
          turn,
          reason: { kind: 'error', error: { code: 'ZCODE_IMPORT_NO_REPLY', message: 'The original ZCode turn has no assistant reply.' } },
        },
      }, userTime)
      continue
    }

    let emittedStep = false
    for (let index = 0; index < pair.assistants.length; index++) {
      const assistant = pair.assistants[index]
      const assistantTime = assistant.timeCreated
      if (emittedStep) {
        step += 1
        add({ type: 'step/start', data: { turn, step } }, assistantTime)
      }
      emittedStep = true

      const reasoning = []
      const texts = []
      const tools = []
      for (const part of assistant.parts) {
        if (part?.type === 'reasoning' && typeof part.text === 'string' && part.text.trim()) {
          reasoning.push(clip(part.text, maxReasoningChars, 'reasoning'))
        } else if (part?.type === 'text' && typeof part.text === 'string' && part.text.trim()) {
          texts.push(part.text)
        } else if (part?.type === 'tool' && typeof part.callID === 'string') {
          tools.push(part)
        } else if (part?.type === 'file') {
          const path = part.url ?? ''
          texts.push(path ? `[file: ${part.filename ?? path}]` : `[file: ${part.filename ?? 'attachment'}]`)
        }
      }

      const content = []
      for (const item of reasoning) content.push({ type: 'reasoning', text: item })
      for (const item of texts) content.push({ type: 'text', text: item })
      const callBlocks = tools.map(part => ({
        type: 'tool-call',
        id: brandString(part.callID),
        name: String(part.tool ?? part.name ?? 'tool'),
        arguments: JSON.stringify(toolStateOf(part).input ?? {}),
      }))
      const assistantMessage = {
        id: id(),
        role: 'assistant',
        content: [...content, ...callBlocks],
        source: {
          kind: 'model',
          provider: 'zcode-import',
          model: assistant.modelId ?? 'zcode',
        },
      }
      add({
        type: 'assistant/message',
        data: { turn, step, message: assistantMessage, stream: [] },
        surfaceOp: 'append',
      }, assistantTime)

      for (const part of tools) {
        const { input, output, status } = toolStateOf(part)
        const callId = brandString(part.callID)
        add({
          type: 'tool/call',
          data: { turn, step, callId, name: String(part.tool ?? 'tool'), arguments: JSON.stringify(input ?? {}) },
        }, assistantTime)
        const ok = status === 'completed' || status === 'success'
        const body = clip(
          ok ? (output || 'Tool call completed with no textual output.')
             : `Tool status: ${status}\n${output}`,
          maxToolOutputChars,
          'tool output',
        )
        const toolMessage = {
          id: id(),
          role: 'tool',
          content: [{ type: 'text', text: body }],
          isError: !ok,
          source: { kind: 'tool', callId },
          toolCallId: callId,
        }
        add({
          type: 'tool/result',
          data: { turn, step, message: toolMessage },
          surfaceOp: 'append',
          sourceEventSeqs: [events.length - 1],
        }, assistantTime)
      }

      add({ type: 'step/end', data: { turn, step } }, assistantTime)
    }

    add({ type: 'turn/end', data: { turn, reason: { kind: 'completed' } } }, pair.assistants.at(-1)?.timeCreated)
  }

  if (events.length === 0) {
    throw new Error('ZCode session has no importable user/assistant messages')
  }

  return {
    title: normalizeSessionTitle(zc.session?.title ?? '', maxTitleBytes) || null,
    createdAt: events[0]?.time ?? Date.now(),
    events,
    turns,
    droppedMessages: useful.length - selected.length,
  }
}

// ---------------------------------------------------------------------------
// Import into DSH persistence + workspace
// ---------------------------------------------------------------------------

async function writeImportedSession(ctx, conversion, cwd, signal, preferredId) {
  const id = brandString(preferredId ?? randomUUID())
  const header = {
    version: SESSION_FORMAT_VERSION,
    id,
    createdAt: conversion.createdAt,
    cwd,
    isSeeded: false,
  }
  validateSessionLog(header, conversion.events)
  signal.throwIfAborted()
  const handle = await ctx.sessionPersistence.create(header, { signal })
  try {
    await handle.append(conversion.events)
    await handle.flush()
  } finally {
    await handle.close()
  }
  const projectionCache = ctx.get('sessionProjectionCache')
  projectionCache?.coldSnapshot?.(header, brandNumber(0), conversion.events)
  return id
}

async function ensureWorkspace(ctx, cwd, auto) {
  const registry = ctx.workspaceRegistry
  let canonical = cwd
  try { canonical = await realpath(cwd) } catch { /* keep spelling */ }
  let info
  try { info = await stat(canonical) } catch { return undefined }
  if (!info.isDirectory()) return undefined
  const existing = registry.list().find(ws => ws.path === canonical)
  if (existing !== undefined) return existing
  if (!auto) return undefined
  try {
    return await registry.create(canonical)
  } catch (error) {
    ctx.logger?.warn?.(`zcode-bridge: could not create workspace at ${canonical}: ${String(error)}`)
    return undefined
  }
}

// ---------------------------------------------------------------------------
// Transcript rendering
// ---------------------------------------------------------------------------

function fmtTime(ms) {
  if (!Number.isFinite(ms)) return ''
  try {
    return new Date(ms).toISOString().replace('T', ' ').slice(0, 19)
  } catch {
    return String(ms)
  }
}

export function renderTranscript(zc, opts = {}) {
  const maxChars = opts.maxChars ?? 48_000
  const includeTools = opts.includeTools !== false
  const maxToolOutputChars = opts.maxToolOutputChars ?? 2_000
  const lines = []
  const header = zc.session ?? {}
  lines.push(`# ${header.title ?? '(untitled)'}`)
  lines.push(`- id: ${header.id}`)
  lines.push(`- directory: ${header.directory}`)
  lines.push(`- updated: ${fmtTime(header.timeUpdated)}`)
  lines.push(`- messages: ${zc.messages.length}`)
  lines.push('')
  for (const msg of zc.messages) {
    if (msg.role === 'user' && !isRealUser(msg)) continue
    const stamp = fmtTime(msg.timeCreated)
    if (msg.role === 'user') {
      const { text, files } = userTextParts(msg)
      if (text.trim().length === 0 && files.length === 0) continue
      lines.push(`## USER  ${stamp}`)
      if (files.length > 0) lines.push(...files)
      if (text.trim()) lines.push(text.trim())
      lines.push('')
    } else {
      const hasContent = msg.parts.some(p =>
        p?.type === 'text' || p?.type === 'reasoning' || p?.type === 'tool' || p?.type === 'file',
      )
      if (!hasContent) continue
      const model = msg.modelId ? ` (${msg.modelId})` : ''
      lines.push(`## ASSISTANT${model}  ${stamp}`)
      for (const part of msg.parts) {
        if (part?.type === 'reasoning' && typeof part.text === 'string' && part.text.trim()) {
          lines.push('<thinking>')
          lines.push(clip(part.text.trim(), 4_000, 'thinking'))
          lines.push('</thinking>')
        } else if (part?.type === 'text' && typeof part.text === 'string' && part.text.trim()) {
          lines.push(part.text.trim())
        } else if (part?.type === 'tool' && includeTools) {
          const { input, output, status } = toolStateOf(part)
          const args = Object.entries(input ?? {})
            .map(([k, v]) => `${k}=${typeof v === 'string' ? JSON.stringify(v).slice(0, 200) : JSON.stringify(v)}`)
            .join(' ')
          lines.push(`tool ${part.tool ?? ''} ${args}`.trim())
          if (output) lines.push(clip(output, maxToolOutputChars, 'tool output'))
          if (status !== 'completed') lines.push(`status: ${status}`)
        }
      }
      lines.push('')
    }
  }
  let transcript = lines.join('\n')
  let truncated = false
  if (transcript.length > maxChars) {
    transcript = `${transcript.slice(0, maxChars)}\n\n[transcript truncated at ${maxChars} chars]`
    truncated = true
  }
  return { transcript, truncated }
}

// ---------------------------------------------------------------------------
// Tool registration
// ---------------------------------------------------------------------------

/** Object items in an output array: the schema DSL requires explicit additionalProperties. */
const OBJ = { type: 'object', additionalProperties: true }

export function apply(ctx, config) {
  const dbPath = config.dbPath ?? join(os.homedir(), '.zcode/cli/db/db.sqlite')
  const maxToolOutputChars = config.maxToolOutputChars ?? 12_000
  const maxReasoningChars = config.maxReasoningChars ?? 20_000
  const maxTranscriptChars = config.maxTranscriptChars ?? 48_000
  const defaultImportLimit = config.defaultImportLimit ?? 25
  const autoWorkspace = config.autoWorkspace !== false

  let boxed = { db: undefined }
  const withDb = (fn) => {
    if (boxed.db === undefined) boxed.db = openZcodeDb(dbPath)
    try {
      return fn(boxed.db)
    } catch (error) {
      const retryable = /busy|locked|rollback|bad connection|closed/i.test(String(error?.message ?? ''))
        || ['SQLITE_BUSY', 'SQLITE_READONLY_ROLLBACK'].includes(error?.code ?? '')
      if (!retryable) throw error
      boxed.db = reopen(boxed.db, dbPath)
      return fn(boxed.db)
    }
  }

  ctx.tools.register(
    defineTool({
      name: 'zcode_projects',
      description:
        'List ZCode (Z.ai desktop) project directories with session counts, read-only from ~/.zcode/cli/db/db.sqlite. Use when the user wants to continue ZCode work in DeepSeek Harness.',
      parameters: {},
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            projects: { type: 'array', items: OBJ },
            count: { type: 'number' },
          },
        },
        render: (_a, v) => [{
          type: 'text',
          text: `${v.count} ZCode projects:\n${v.projects.map(p => `- ${p.directory} (${p.sessions} sessions, last ${fmtTime(p.lastUpdated)})`).join('\n')}`,
        }],
      },
      async execute(_args, exec) {
        const projects = await Promise.resolve().then(() => withDb(db => listProjects(db, dbPath)))
        exec.signal.throwIfAborted()
        return { projects, count: projects.length }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'zcode_sessions',
      description:
        'List ZCode sessions, most recently updated first. Filter by projectId, directory, or title query. Use zcode_projects first to find the project, then import or read a session.',
      parameters: {
        projectId: { type: 'string', description: 'ZCode project_id (from zcode_projects)' },
        directory: { type: 'string', description: 'Exact session cwd / project directory' },
        q: { type: 'string', description: 'Case-insensitive LIKE on title or directory' },
        includeSubagents: { type: 'boolean', description: 'Include subagent_child sessions (default false)' },
        limit: { type: 'number', description: `Max rows (1-200, default 40)` },
        offset: { type: 'number', description: 'Row offset for paging' },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            sessions: { type: 'array', items: OBJ },
            count: { type: 'number' },
          },
        },
        render: (_a, v) => [{
          type: 'text',
          text: `${v.count} sessions:\n${v.sessions.map(s =>
            `- ${s.id} | ${s.title} | ${s.directory} | ${s.messageCount} msgs | ${s.taskType} | ${fmtTime(s.timeUpdated)}`,
          ).join('\n')}`,
        }],
      },
      async execute(args, exec) {
        const sessions = withDb(db => listSessions(db, dbPath, {
          projectId: args.projectId,
          directory: args.directory,
          q: args.q,
          includeSubagents: args.includeSubagents,
          limit: args.limit,
          offset: args.offset,
        }))
        exec.signal.throwIfAborted()
        return { sessions, count: sessions.length }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'zcode_read_session',
      description:
        'Read one ZCode session as a markdown transcript (user/assistant text, thinking, tool calls). Use this to pick up context without writing a DSH session, or before importing.',
      parameters: {
        sessionId: { type: 'string', required: true, description: 'ZCode session id, e.g. sess_…' },
        maxChars: { type: 'number', description: `Transcript character cap (default ${maxTranscriptChars})` },
        includeTools: { type: 'boolean', description: 'Include tool calls/outputs (default true)' },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            sessionId: { type: 'string' },
            title: { type: 'string' },
            directory: { type: 'string' },
            transcript: { type: 'string' },
            truncated: { type: 'boolean' },
            messageCount: { type: 'number' },
          },
        },
        render: (_a, v) => [{
          type: 'text',
          text: v.transcript,
        }],
      },
      async execute(args, exec) {
        const row = withDb(db => getZcodeSession(db, dbPath, args.sessionId))
        if (row === undefined) throw new Error(`ZCode session not found: ${args.sessionId}`)
        const loaded = withDb(db => loadSessionMessages(db, dbPath, args.sessionId))
        exec.signal.throwIfAborted()
        const { transcript, truncated } = renderTranscript(
          { session: row, messages: loaded.messages },
          { maxChars: args.maxChars ?? maxTranscriptChars, includeTools: args.includeTools, maxToolOutputChars: 2_000 },
        )
        return {
          sessionId: row.id,
          title: row.title ?? '',
          directory: row.directory ?? '',
          transcript,
          truncated,
          messageCount: loaded.messages.length,
        }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'zcode_import_session',
      description:
        'Import one ZCode session into DeepSeek Harness as a real stored Session (history + original cwd), so you can continue that work in this GUI. Creates or reuses the matching workspace. Does not write to ZCode.',
      parameters: {
        sessionId: { type: 'string', required: true, description: 'ZCode session id, e.g. sess_…' },
        target: {
          type: 'string',
          description: "original (default) keeps the ZCode cwd; current uses the calling agent's cwd; or an absolute directory path",
        },
        forceNew: { type: 'boolean', description: 'Import a second copy even if this ZCode session was already imported' },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            dshSessionId: { type: 'string' },
            zcodeSessionId: { type: 'string' },
            title: { type: 'string' },
            cwd: { type: 'string' },
            workspaceId: { type: 'string' },
            workspacePath: { type: 'string' },
            turns: { type: 'number' },
            events: { type: 'number' },
            alreadyImported: { type: 'boolean' },
          },
        },
        render: (_a, v) => [{
          type: 'text',
          text: v.alreadyImported
            ? `Already imported as ${v.dshSessionId} (cwd ${v.cwd}). Open that workspace to continue.`
            : `Imported ${v.zcodeSessionId} as DSH session ${v.dshSessionId}\ncwd: ${v.cwd}\nworkspace: ${v.workspacePath ?? '(none)'}\nturns: ${v.turns}, events: ${v.events}`,
        }],
      },
      async execute(args, exec) {
        const row = withDb(db => getZcodeSession(db, dbPath, args.sessionId))
        if (row === undefined) throw new Error(`ZCode session not found: ${args.sessionId}`)
        const deterministicId = `zcode-${String(row.id).replace(/^sess_/, '')}`

        if (!args.forceNew) {
          const existing = await ctx.sessionPersistence.stat(deterministicId)
          if (existing !== undefined) {
            return {
              dshSessionId: deterministicId,
              zcodeSessionId: row.id,
              title: row.title ?? '',
              cwd: existing.header?.cwd ?? row.directory ?? '',
              workspaceId: '',
              workspacePath: row.directory ?? '',
              turns: 0,
              events: 0,
              alreadyImported: true,
            }
          }
        }

        // Resolve target cwd.
        let cwd = row.directory ?? ''
        const target = args.target ?? 'original'
        if (target === 'current') {
          cwd = exec.agent?.cwd ?? cwd
        } else if (typeof target === 'string' && target !== 'original' && target.startsWith('/')) {
          cwd = target
        }
        if (!cwd.startsWith('/')) {
          cwd = exec.agent?.cwd ?? os.homedir()
        }

        const loaded = withDb(db => loadSessionMessages(db, dbPath, row.id))
        exec.signal.throwIfAborted()
        const conversion = convertZcodeSession(
          { session: row, messages: loaded.messages },
          { maxToolOutputChars, maxReasoningChars, createId: randomUUID },
        )

        const workspace = await ensureWorkspace(ctx, cwd, autoWorkspace)
        const writeCwd = workspace?.path ?? cwd
        const dshSessionId = await writeImportedSession(
          ctx, conversion, writeCwd, exec.signal,
          args.forceNew ? undefined : deterministicId,
        )

        let workspaceId = ''
        let workspacePath = writeCwd
        if (workspace !== undefined) {
          try {
            await workspace.attachSession(dshSessionId)
            workspaceId = workspace.id
            workspacePath = workspace.path
          } catch (error) {
            ctx.logger?.warn?.(`zcode-bridge: stored ${dshSessionId} but could not attach to workspace: ${String(error)}`)
          }
        }

        ctx.logger?.info?.(`zcode-bridge: imported ${row.id} → ${dshSessionId} (${conversion.turns.length} turns, cwd ${writeCwd})`)
        return {
          dshSessionId,
          zcodeSessionId: row.id,
          title: conversion.title ?? row.title ?? '',
          cwd: writeCwd,
          workspaceId,
          workspacePath,
          turns: conversion.turns.length,
          events: conversion.events.length,
          alreadyImported: false,
        }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'zcode_import_sessions',
      description:
        'Batch-import recent ZCode sessions from one project into DeepSeek Harness. Interactive sessions only by default. Use zcode_projects / zcode_sessions first. Skips sessions already imported.',
      parameters: {
        projectId: { type: 'string', description: 'ZCode project_id (from zcode_projects)' },
        directory: { type: 'string', description: 'Or filter by exact directory' },
        limit: { type: 'number', description: `Max sessions this call writes (default ${defaultImportLimit})` },
        includeSubagents: { type: 'boolean', description: 'Include subagent_child sessions (default false)' },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            imported: { type: 'array', items: OBJ },
            skipped: { type: 'array', items: OBJ },
            failed: { type: 'array', items: OBJ },
          },
        },
        render: (_a, v) => [{
          type: 'text',
          text: `imported ${v.imported.length}, skipped ${v.skipped.length}, failed ${v.failed.length}\n`
            + v.imported.map(s => `+ ${s.zcodeSessionId} → ${s.dshSessionId} (${s.title}) cwd ${s.cwd}`).join('\n')
            + (v.failed.length ? `\nFAILURES:\n${v.failed.map(f => `! ${f.sessionId}: ${f.error}`).join('\n')}` : ''),
        }],
      },
      async execute(args, exec) {
        const limit = Math.max(1, Math.min(100, args.limit ?? defaultImportLimit))
        const rows = withDb(db => listSessions(db, dbPath, {
          projectId: args.projectId,
          directory: args.directory,
          includeSubagents: args.includeSubagents,
          limit,
        }))
        const imported = []
        const skipped = []
        const failed = []
        for (const row of rows) {
          exec.signal.throwIfAborted()
          const deterministicId = `zcode-${String(row.id).replace(/^sess_/, '')}`
          try {
            const existing = await ctx.sessionPersistence.stat(deterministicId)
            if (existing !== undefined) {
              skipped.push({ sessionId: row.id, dshSessionId: deterministicId, reason: 'already imported' })
              continue
            }
            const loaded = withDb(db => loadSessionMessages(db, dbPath, row.id))
            const conversion = convertZcodeSession(
              { session: row, messages: loaded.messages },
              { maxToolOutputChars, maxReasoningChars, createId: randomUUID },
            )
            const workspace = await ensureWorkspace(ctx, row.directory ?? '', autoWorkspace)
            const writeCwd = workspace?.path ?? row.directory ?? exec.agent?.cwd ?? os.homedir()
            const dshSessionId = await writeImportedSession(ctx, conversion, writeCwd, exec.signal, deterministicId)
            if (workspace !== undefined) {
              try { await workspace.attachSession(dshSessionId) } catch (error) {
                ctx.logger?.warn?.(`zcode-bridge: attach ${dshSessionId} failed: ${String(error)}`)
              }
            }
            imported.push({
              zcodeSessionId: row.id,
              dshSessionId,
              title: conversion.title ?? row.title ?? '',
              cwd: writeCwd,
              turns: conversion.turns.length,
            })
          } catch (error) {
            failed.push({ sessionId: row.id, error: String(error?.message ?? error) })
          }
        }
        ctx.logger?.info?.(`zcode-bridge: batch imported ${imported.length}, skipped ${skipped.length}, failed ${failed.length}`)
        return { imported, skipped, failed }
      },
    }),
  )

  // Optional HTTP API for the ZCode sidebar page. Absent connection keeps the tools.
  const connection = ctx.get('connection')
  if (connection?.fetch?.register !== undefined) {
    const json = (value, status = 200) => new Response(JSON.stringify(value), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    })
    const apiImport = async (body, signal) => {
      const row = withDb(db => getZcodeSession(db, dbPath, body?.sessionId))
      if (row === undefined) throw new Error(`ZCode session not found: ${body?.sessionId}`)
      const deterministicId = `zcode-${String(row.id).replace(/^sess_/, '')}`
      if (!body?.forceNew) {
        const existing = await ctx.sessionPersistence.stat(deterministicId)
        if (existing !== undefined) {
          return {
            dshSessionId: deterministicId,
            zcodeSessionId: row.id,
            title: row.title ?? '',
            cwd: existing.header?.cwd ?? row.directory ?? '',
            workspaceId: '',
            workspacePath: row.directory ?? '',
            turns: 0,
            events: 0,
            alreadyImported: true,
          }
        }
      }
      let cwd = row.directory ?? ''
      const target = body?.target ?? 'original'
      if (target === 'current') cwd = body?.cwd ?? cwd
      else if (typeof target === 'string' && target !== 'original' && target.startsWith('/')) cwd = target
      if (!cwd.startsWith('/')) cwd = body?.cwd ?? os.homedir()
      const loaded = withDb(db => loadSessionMessages(db, dbPath, row.id))
      const conversion = convertZcodeSession(
        { session: row, messages: loaded.messages },
        { maxToolOutputChars, maxReasoningChars, createId: randomUUID },
      )
      const workspace = await ensureWorkspace(ctx, cwd, autoWorkspace)
      const writeCwd = workspace?.path ?? cwd
      const dshSessionId = await writeImportedSession(
        ctx, conversion, writeCwd, signal,
        body?.forceNew ? undefined : deterministicId,
      )
      let workspaceId = ''
      let workspacePath = writeCwd
      if (workspace !== undefined) {
        try {
          await workspace.attachSession(dshSessionId)
          workspaceId = workspace.id
          workspacePath = workspace.path
        } catch (error) {
          ctx.logger?.warn?.(`zcode-bridge: attach ${dshSessionId} failed: ${String(error)}`)
        }
      }
      return {
        dshSessionId,
        zcodeSessionId: row.id,
        title: conversion.title ?? row.title ?? '',
        cwd: writeCwd,
        workspaceId,
        workspacePath,
        turns: conversion.turns.length,
        events: conversion.events.length,
        alreadyImported: false,
      }
    }

    ctx.effect(
      () => connection.fetch.register({
        path: `${API_BASE}/projects`,
        methods: ['GET', 'POST'],
        fetch: async () => {
          try {
            return json({ projects: withDb(db => listProjects(db, dbPath)) })
          } catch (error) {
            return json({ debugError: String(error?.message ?? error), stack: String(error?.stack ?? '').slice(0, 1500) })
          }
        },
      }),
      'zcode-bridge: projects route',
    )
    ctx.effect(
      () => connection.fetch.register({
        path: `${API_BASE}/sessions`,
        methods: ['GET', 'POST'],
        fetch: async (request) => {
          try {
            const url = new URL(request.url)
            const sessions = withDb(db => listSessions(db, dbPath, {
              projectId: url.searchParams.get('projectId') ?? undefined,
              directory: url.searchParams.get('directory') ?? undefined,
              q: url.searchParams.get('q') ?? undefined,
              includeSubagents: url.searchParams.get('subagents') === '1',
              limit: url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : 80,
              offset: url.searchParams.has('offset') ? Number(url.searchParams.get('offset')) : 0,
            }))
            return json({ sessions })
          } catch (error) {
            return json({ debugError: String(error?.message ?? error), stack: String(error?.stack ?? '').slice(0, 1500) })
          }
        },
      }),
      'zcode-bridge: sessions route',
    )
    ctx.effect(
      () => connection.fetch.register({
        path: `${API_BASE}/transcript`,
        methods: ['GET', 'POST'],
        fetch: async (request) => {
          const url = new URL(request.url)
          const sessionId = url.searchParams.get('sessionId')
          if (!sessionId) return json({ error: 'sessionId is required' }, 400)
          const row = withDb(db => getZcodeSession(db, dbPath, sessionId))
          if (row === undefined) return json({ error: 'session not found' }, 404)
          const loaded = withDb(db => loadSessionMessages(db, dbPath, sessionId))
          const { transcript, truncated } = renderTranscript(
            { session: row, messages: loaded.messages },
            { maxChars: 80_000, includeTools: true, maxToolOutputChars: 1_500 },
          )
          return json({
            sessionId: row.id,
            title: row.title ?? '',
            directory: row.directory ?? '',
            messageCount: loaded.messages.length,
            transcript,
            truncated,
          })
        },
      }),
      'zcode-bridge: transcript route',
    )
    ctx.effect(
      () => connection.fetch.register({
        path: `${API_BASE}/import`,
        methods: ['POST'],
        fetch: async (request) => {
          try {
            const body = await request.json()
            const value = await apiImport(body, request.signal ?? new AbortController().signal)
            return json({ ok: true, value })
          } catch (error) {
            return json({ ok: false, error: String(error?.message ?? error) }, 500)
          }
        },
      }),
      'zcode-bridge: import route',
    )
    ctx.logger?.info?.(`zcode-bridge: http api on ${API_BASE}`)
  }

  ctx.logger?.info?.(`zcode-bridge: ready db=${dbPath} autoWorkspace=${autoWorkspace}`)
}
