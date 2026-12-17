// dsh blender-bridge plugin — one tool to drive the live Blender Lab MCP bridge.
//
// The bridge is the Blender add-on's TCP server on 127.0.0.1:9876, speaking
// null-byte-delimited JSON:
//   request:  {"type":"execute","code":"<python>","strict_json":true}\0
//   reply:    <json>\0
// It runs arbitrary Python inside the running Blender (weak sandbox) — keep
// code reviews close when you use it for anything user-facing.
//
// Tools:
//   blender_execute — run a Python snippet in the live Blender session and get
//                     back a strict-JSON result (stringified by you on the call side).
//   blender_status  — probe the bridge (port open? responds?).
//
// Blender 5.x gotchas baked into the tool description (from first-hand production use):
//   - read_factory_settings is blocked; use read_homefile(use_empty=True, use_factory_startup=True)
//   - light .color wants RGB (3-tuple), not RGBA
//   - action.fcurves was removed; default Bezier interpolation is fine
//
// Config:
//   host?: string   default 127.0.0.1
//   port?: number   default 9876
//   timeoutMs?: number default 300000 (EEVEE renders are slow; Cycles slower)
//
// Install in a profile patch:
//   - insert:
//       - id: blender-bridge
//         name: '~/.dsh/improve/blender-bridge.mjs'
import { createConnection } from 'node:net'
import { defineTool } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'

export const name = 'blender-bridge'
export const inject = ['tools']

export const Config = z.object({
  host: z.string().default('127.0.0.1'),
  port: z.number().min(1024).default(9876),
  timeoutMs: z.number().min(1000).default(300000),
})

export function apply(ctx, config) {
  const host = config.host ?? '127.0.0.1'
  const port = Number(config.port ?? 9876)
  const timeoutMs = Number(config.timeoutMs ?? 300000)

  function executeBlender(code) {
    return new Promise((resolve, reject) => {
      const socket = createConnection({ host, port })
      const payload = Buffer.from(JSON.stringify({ type: 'execute', code, strict_json: true }) + '\0')
      let buf = Buffer.alloc(0)
      let settled = false
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        socket.destroy()
        reject(new Error(`blender-bridge timed out after ${timeoutMs} ms`))
      }, timeoutMs)
      socket.on('error', (err) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(new Error(`blender-bridge connect ${host}:${port} failed: ${err.message}`))
      })
      socket.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk])
        let idx
        while ((idx = buf.indexOf(0)) !== -1) {
          const msg = buf.subarray(0, idx).toString('utf8')
          buf = buf.subarray(idx + 1)
          if (msg === '') continue
          const parsed = JSON.parse(msg)
          if (settled) continue
          settled = true
          clearTimeout(timer)
          socket.end()
          if (parsed.error !== undefined && parsed.result === undefined) {
            reject(new Error(parsed.error))
          } else {
            resolve(parsed.result ?? parsed)
          }
        }
      })
      socket.write(payload)
    })
  }

  const BLERNDOM_HINTS = [
    'Blender 5.x: read_factory_settings is blocked — use bpy.data.read_homefile(use_empty=True, use_factory_startup=True).',
    'Light .color takes RGB (3 elements), not RGBA.',
    'action.fcurves was removed in 5.x; default Bezier interpolation is fine.',
    'EEVEE 1080p renders at 16 TAA ≈ 2.9 fps — use a separate "Blender -b" process for batch renders, keep the bridge instance free.',
  ].join(' ')

  ctx.tools.register(
    defineTool({
      name: 'blender_execute',
      description:
        'Execute a Python snippet in the live Blender session through the local MCP bridge (127.0.0.1:9876) and return its result as a strict-JSON value (return JSON-serializable results explicitly; the snippet is sandbox-weak and shares the user Blender instance). ' +
        BLERNDOM_HINTS,
      parameters: {
        code: { type: 'string', required: true, description: 'Python code to run in the running Blender' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_a, v) => [{ type: 'text', text: `Blender replied: ${JSON.stringify(v.result).slice(0, 4000)}` }],
      },
      async execute(args) {
        const result = await executeBlender(args.code)
        return { result }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'blender_status',
      description: 'Probe the Blender MCP bridge: is the port open and does it answer a trivial exec?',
      parameters: {},
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: { reachable: { type: 'boolean' }, detail: { type: 'string' } },
        },
        render: (_a, v) => [{ type: 'text', text: v.reachable ? `Bridge OK: ${v.detail}` : `Bridge down: ${v.detail}` }],
      },
      async execute() {
        try {
          const r = await executeBlender('import bpy; repr(bpy.app.version_string)')
          return { reachable: true, detail: `Blender ${r}` }
        } catch (err) {
          return { reachable: false, detail: String(err.message) }
        }
      },
    }),
  )

  ctx.logger?.info?.(`blender-bridge: ${host}:${port} timeout=${timeoutMs}ms`)
}
