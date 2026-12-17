/**
 * Host half of the REA bundle.
 *
 * The MCP row in `cordis.patch.yml` mounts `rea-agents mcp` through the
 * shipped MCP client, so the model sees `mcp__rea__*` tools. This module
 * adds investigation guidance and a connection probe; the Client module
 * owns the left-sidebar entry and the REA console.
 */

export const inject = ['systemPrompt', 'tools']

/**
 * Register REA prompt guidance and a lightweight connection tool.
 * @param {import('@deepseek-ai/cordis').Context} ctx - plugin context.
 */
export function apply(ctx) {
  const text = [
    'REA (Reverse Engineer Anything) tools, when connected, use the server-qualified names `mcp__rea__<tool>`.',
    'For a native binary, JavaScript/Electron app, website, .NET assembly, Android app, or firmware investigation:',
    '- Call the session or discovery tool first (typically `binary_session`; use `inspect_artifact` or the JavaScript application producer when that matches the target).',
    '- Prefer retained Evidence ids and paging views over repeating expensive analysis.',
    '- Report observed evidence and residual unknowns; never invent decompilation, symbols, or behavior.',
    '- Deep native analysis may start Hopper, Ghidra, IDA, or Kuna. Static JavaScript and .NET inspection usually need no native engine.',
    'If no `mcp__rea__` tool is available, say REA is not connected. Do not simulate REA output.',
    'Analyze only software the user owns or is authorized to examine.',
  ].join('\n')

  ctx.effect(
    () => ctx.systemPrompt.section({
      name: 'rea-investigation',
      order: 3150,
      text,
      retirement: 'REA investigation guidance is no longer registered.',
    }),
    'rea: investigation guidance',
  )

  try {
    ctx.tools.register({
      name: 'rea_connection',
      description:
        'Report whether REA MCP tools (`mcp__rea__*`) are registered for this agent. '
        + 'Use this before a reverse-engineering task when the REA tools appear missing.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {},
        required: [],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['available', 'toolCount', 'tools'],
          properties: {
            available: { type: 'boolean' },
            toolCount: { type: 'integer' },
            tools: { type: 'array', items: { type: 'string' } },
          },
        },
        render(_args, value) {
          const body = value.available
            ? `REA MCP is available with ${value.toolCount} tool(s).`
            : 'No mcp__rea__ tools are registered. The REA MCP server may still be starting, or it failed to connect.'
          return [{ type: 'text', text: body + (value.tools?.length ? ` Sample: ${value.tools.slice(0, 12).join(', ')}` : '') }]
        },
      },
      async execute() {
        const names = ctx.tools.getAll()
          .map((tool) => tool?.name)
          .filter((name) => typeof name === 'string' && name.startsWith('mcp__rea__'))
        return { available: names.length > 0, toolCount: names.length, tools: names }
      },
      presentCall() {
        return { card: 'generic', title: 'Check REA connection', kind: 'read' }
      },
    })
  } catch (error) {
    ctx.logger?.warn?.('rea: could not register rea_connection', error)
  }
}
