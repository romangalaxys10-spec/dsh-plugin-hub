// Loopback client for a running Open Skydive desktop bridge.
// Same contract as desktop/mcp.mjs createBridgeClient.
export function createBridgeClient({ url, token, fetcher = fetch } = {}) {
  const raw = String(url || '').trim()
  const cleanToken = String(token || '').trim()
  if (!raw || !cleanToken) return null
  const base = new URL(raw)
  if (!['http:', 'https:'].includes(base.protocol)) throw Error('Bridge URL must use http or https')
  if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(base.hostname)) {
    throw Error('Bridge URL must point to localhost / 127.0.0.1 / ::1')
  }
  const origin = base.origin
  async function call(method, path, body, signal) {
    const headers = { authorization: `Bearer ${cleanToken}` }
    const init = { method, headers, signal }
    if (body !== undefined) {
      headers['content-type'] = 'application/json'
      init.body = JSON.stringify(body)
    }
    const res = await fetcher(origin + path, init)
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw Error(data.error || `Desktop bridge returned HTTP ${res.status}`)
    return data
  }
  return {
    status: (signal) => call('GET', '/v1/status', undefined, signal),
    observe: async (signal) => (await call('GET', '/v1/observe', undefined, signal)).image,
    annotate: (actions, signal) => call('POST', '/v1/annotate', { actions }, signal),
    act: (actions, goal, signal) => call('POST', '/v1/act', { actions, goal }, signal),
    submit: (command, signal) => call('POST', '/v1/act', { command }, signal),
    stop: (clear, signal) => call('POST', '/v1/stop', { clear }, signal),
  }
}
