/**
 * Host half of Visual Browser.
 *
 * Serves the local agent-browser dashboard under `/agent-browser` on the
 * Harness web origin, so the Client iframe is same-origin. The dashboard
 * refuses cross-origin stream provenance, which is why a direct
 * `http://localhost:4848` iframe showed “No browser connected” in the
 * desktop WebView. Absolute `/_next/` and `/api/` paths in the dashboard
 * are rewritten to the prefix; WebSocket upgrades on the prefix are piped
 * to the dashboard. The Client still offers a standalone `http://localhost:4848`
 * tab as a fallback.
 */
import http from 'node:http'
import { execFile } from 'node:os'
import { join } from 'node:path'
import { createConnection } from 'node:child_process'

const TARGET_HOST = '127.0.0.1'
const TARGET_PORT = 4848
const TARGET_ORIGIN = `http://localhost:${TARGET_PORT}`
const PREFIX = '/agent-browser'
const STREAM_PORT = 9223

/** Rewrite dashboard text so absolute asset and API paths ride the prefix. */
function rewriteDashboardText(buffer, contentType) {
  const type = String(contentType || '')
  if (!/html|javascript|application\/json|text\//i.test(type)) return buffer
  const source = buffer.toString('utf8')
  const next = source
    .split('"/_next/').join('"/agent-browser/_next/')
    .split("'/_next/").join("'/agent-browser/_next/")
    .split('`/_next/').join('`/agent-browser/_next/')
    .split('"/api/').join('"/agent-browser/api/')
    .split("'\"/api/").join("'\"/agent-browser/api/")
    .split('`/api/').join('`/agent-browser/api/')
    // The Harness upgrade router matches exact paths only, so send the
    // per-session stream through one fixed upgrade endpoint.
    .split('`/agent-browser/api/session/').join('`/agent-browser/ws?session=')
    .split('"/favicon').join('"/agent-browser/favicon')
  if (next === source) return buffer
  return Buffer.from(next, 'utf8')
}

/** Drop a cookie Domain so it lands on the Harness origin the browser used. */
function rewriteSetCookie(value) {
  return String(value)
    .split(/;\s*/i)
    .filter((part) => !/^domain=/i.test(part) && !/^secure$/i.test(part))
    .join('; ')
}

function targetHeaders(extra) {
  return {
    host: `localhost:${TARGET_PORT}`,
    'accept-encoding': 'identity',
    ...extra,
  }
}

/** Prefix `/agent-browser/...` to the dashboard path that the request names. */
function dashboardPath(url) {
  const raw = String(url || '/')
  if (raw === PREFIX || raw === `${PREFIX}/`) return '/'
  if (raw.startsWith(`${PREFIX}/`)) return raw.slice(PREFIX.length)
  return raw
}

const VIEWPORT_ARGS = {
  phone: ['set', 'device', 'iPhone 14'],
  tablet: ['set', 'device', 'iPad Air'],
  desktop: ['set', 'viewport', '1440', '900', '1'],
}

function runAgentBrowser(args) {
  const candidates = [
    process.env.AGENT_BROWSER_BIN,
    'agent-browser',
    process.env.HOME + '/.local/node-v24/bin/agent-browser',
  ].filter(Boolean)
  return new Promise((resolve) => {
    let at = 0
    const tryNext = () => {
      if (at >= candidates.length) {
        resolve({ ok: false, stdout: '', stderr: 'agent-browser not found' })
        return
      }
      const bin = candidates[at]
      at += 1
      execFile(bin, args, { timeout: 10_000 }, (error, stdout, stderr) => {
        if (error && error.code === 'ENOENT') tryNext()
        else resolve({ ok: !error, stdout: stdout || '', stderr: stderr || error?.message || '' })
      })
    }
    tryNext()
  })
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')) }
      catch { resolve({}) }
    })
    req.on('error', () => resolve({}))
  })
}

async function handleViewport(req, res) {
  const body = await readJsonBody(req)
  const mode = String(body.mode || 'desktop')
  const args = VIEWPORT_ARGS[mode]
  if (!args) {
    res.writeHead(400, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: false, error: 'unknown mode' }))
    return
  }
  // Device/viewport is session-scoped; apply to every running session so the
  // one the dashboard is mirroring is included.
  const applied = []
  const listing = await runAgentBrowser(['session', 'list', '--json'])
  let names = []
  try {
    const rows = JSON.parse(listing.stdout || '[]')
    if (Array.isArray(rows)) names = rows.map((row) => row?.session).filter(Boolean)
  } catch { names = [] }
  if (names.length === 0) names = ['default']
  for (const name of names) {
    applied.push(await runAgentBrowser(['--session', name, ...args]))
  }
  const ok = applied.some((result) => result.ok)
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ ok, mode, sessions: names, stderr: applied.map((r) => r.stderr).filter(Boolean).join('; ') }))
}

async function handleStreamInfo(req, res) {
  const listing = await runAgentBrowser(['stream', 'status', '--json'])
  let port = STREAM_PORT
  try {
    const parsed = JSON.parse(listing.stdout || '{}')
    const value = parsed?.data?.port ?? parsed?.port
    if (Number.isFinite(value) && value > 0) port = value
  } catch {
    // keep pinned port
  }
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ ok: true, port }))
}

function proxyRequest(req, res) {
  const path = dashboardPath(req.url)
  if (req.method === 'POST' && (path === '/viewport' || path === '/api/viewport')) {
    handleViewport(req, res)
    return
  }
  if (req.method === 'GET' && (path === '/stream-info' || path === '/api/stream-info')) {
    handleStreamInfo(req, res)
    return
  }
  const headers = targetHeaders({ ...req.headers })
  const upstream = http.request({
    host: TARGET_HOST,
    port: TARGET_PORT,
    method: req.method,
    path,
    headers,
  }, (upRes) => {
    const type = upRes.headers['content-type'] || ''
    if (!/html|javascript|application\/json|text\//i.test(type)) {
      const out = { ...upRes.headers }
      if (out['set-cookie']) {
        out['set-cookie'] = (Array.isArray(out['set-cookie']) ? out['set-cookie'] : [out['set-cookie']])
          .map(rewriteSetCookie)
      }
      res.writeHead(upRes.statusCode ?? 502, out)
      upRes.pipe(res)
      return
    }
    const chunks = []
    let size = 0
    upRes.on('data', (chunk) => {
      chunks.push(chunk)
      size += chunk.length
      if (size > 8 * 1024 * 1024) upRes.destroy()
    })
    upRes.on('end', () => {
      const body = rewriteDashboardText(Buffer.concat(chunks), type)
      const out = { ...upRes.headers }
      delete out['content-length']
      delete out['content-encoding']
      if (out['set-cookie']) {
        out['set-cookie'] = (Array.isArray(out['set-cookie']) ? out['set-cookie'] : [out['set-cookie']])
          .map(rewriteSetCookie)
      }
      out['content-length'] = String(body.length)
      res.writeHead(upRes.statusCode ?? 502, out)
      res.end(body)
    })
    upRes.on('error', () => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' })
      res.end('visual-browser: dashboard read failed')
    })
  })
  upstream.on('error', (error) => {
    const message = error?.code === 'ECONNREFUSED'
      ? 'agent-browser dashboard is not running. Start it with: agent-browser dashboard start'
      : `dashboard proxy failed: ${error?.message ?? error}`
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' })
    res.end(message)
  })
  req.pipe(upstream)
}

/**
 * Pipe /agent-browser-stream to the agent-browser live stream.
 * The stream server rejects a WebSocket whose Origin authority differs from
 * Host. Keep the caller's Host (the DSH origin) so the check passes.
 */
function proxyStreamUpgrade(req, socket, head) {
  handleStreamInfo(
    { on: () => {}, resume: () => {} },
    {
      writeHead: () => {},
      end: (body) => {
        let port = STREAM_PORT
        try {
          const parsed = JSON.parse(String(body))
          if (Number.isFinite(parsed?.port)) port = parsed.port
        } catch { /* pinned */ }
        const incoming = new URL(req.url ?? '/agent-browser-stream', 'http://x')
        const headers = { ...req.headers }
        delete headers['content-length']
        const upstream = http.request({
          host: '127.0.0.1',
          port,
          method: 'GET',
          path: incoming.pathname + incoming.search,
          headers,
          setHost: false,
        })
        upstream.end()
        let settled = false
        upstream.on('upgrade', (upRes, upSock, upHead) => {
          settled = true
          const lines = ['HTTP/1.1 101 Switching Protocols']
          for (const [name, value] of Object.entries(upRes.headers)) {
            if (value === undefined) continue
            if (name.toLowerCase() === 'transfer-encoding') continue
            lines.push(`${name}: ${Array.isArray(value) ? value.join(', ') : value}`)
          }
          socket.write(`${lines.join('\r\n')}\r\n\r\n`)
          if (upHead.length > 0) socket.write(upHead)
          upSock.pipe(socket)
          socket.pipe(upSock)
          const close = () => {
            upSock.destroy()
            socket.destroy()
          }
          socket.on('close', close)
          upSock.on('close', close)
          socket.on('error', close)
          upSock.on('error', close)
        })
        upstream.on('response', (upRes) => {
          const body = []
          upRes.on('data', (chunk) => body.push(chunk))
          upRes.on('end', () => {
            socket.write(`HTTP/1.1 ${upRes.statusCode ?? 502} ${upRes.statusMessage ?? 'Upstream'}\r\n`)
            for (const [name, value] of Object.entries(upRes.headers)) {
              if (value === undefined) continue
              socket.write(`${name}: ${Array.isArray(value) ? value.join(', ') : value}\r\n`)
            }
            socket.write('\r\n')
            socket.end(Buffer.concat(body))
          })
        })
        upstream.on('error', (error) => {
          settled = true
          socket.write('HTTP/1.1 502 Bad Gateway\r\ncontent-type: text/plain\r\n\r\n')
          socket.end(`visual-browser stream failed: ${error?.message ?? error}`)
        })
        socket.on('error', () => { if (!settled) upstream.destroy() })
      },
    },
  )
}

/** Pipe a WebSocket upgrade from `/agent-browser/ws?session=...` to the dashboard stream. */
function proxyUpgrade(req, socket, head) {
  const incoming = new URL(req.url ?? '/agent-browser/ws', 'http://x')
  const session = incoming.searchParams.get('session')
  const path = session
    ? `/api/session/${session}`
    : dashboardPath(incoming.pathname)
  const headers = targetHeaders({ ...req.headers })
  delete headers['content-length']
  const upstream = http.request({
    host: TARGET_HOST,
    port: TARGET_PORT,
    method: 'GET',
    path,
    headers,
  })
  upstream.end()
  let settled = false
  upstream.on('upgrade', (upRes, upSock, upHead) => {
    settled = true
    const lines = ['HTTP/1.1 101 Switching Protocols']
    for (const [name, value] of Object.entries(upRes.headers)) {
      if (value === undefined) continue
      if (name.toLowerCase() === 'transfer-encoding') continue
      lines.push(`${name}: ${Array.isArray(value) ? value.join(', ') : value}`)
    }
    socket.write(`${lines.join('\r\n')}\r\n\r\n`)
    if (upHead.length > 0) socket.write(upHead)
    upSock.pipe(socket)
    socket.pipe(upSock)
    const close = () => {
      upSock.destroy()
      socket.destroy()
    }
    socket.on('close', close)
    upSock.on('close', close)
    socket.on('error', close)
    upSock.on('error', close)
  })
  upstream.on('response', (upRes) => {
    // Dashboard answered the upgrade as ordinary HTTP (origin refusal, 404).
    const body = []
    upRes.on('data', (chunk) => body.push(chunk))
    upRes.on('end', () => {
      const out = { ...upRes.headers }
      delete out['transfer-encoding']
      socket.write(`HTTP/1.1 ${upRes.statusCode ?? 502} ${upRes.statusMessage ?? 'Upstream'}\r\n`)
      for (const [name, value] of Object.entries(out)) {
        if (value === undefined) continue
        socket.write(`${name}: ${Array.isArray(value) ? value.join(', ') : value}\r\n`)
      }
      socket.write('\r\n')
      socket.end(Buffer.concat(body))
    })
  })
  upstream.on('error', (error) => {
    settled = true
    socket.write('HTTP/1.1 502 Bad Gateway\r\ncontent-type: text/plain\r\n\r\n')
    socket.end(`visual-browser upgrade failed: ${error?.message ?? error}`)
  })
  socket.on('error', () => { if (!settled) upstream.destroy() })
}

export function apply(ctx) {
  ctx.inject(['webServer'], (webCtx) => {
    const webServer = webCtx.webServer
    if (webServer === undefined) return
    const disposeRoute = webServer.register({
      kind: 'prefix',
      path: PREFIX,
      auth: 'required',
      handler: proxyRequest,
    })
    const disposeUpgrade = webServer.registerUpgrade({
      path: `${PREFIX}/ws`,
      auth: 'required',
      handler: proxyUpgrade,
    })
    const disposeStream = webServer.registerUpgrade({
      path: '/agent-browser-stream',
      auth: 'required',
      handler: proxyStreamUpgrade,
    })
    webCtx.effect(() => () => {
      disposeRoute()
      disposeUpgrade()
      disposeStream()
    }, 'visual-browser: dashboard proxy')
  })
}
