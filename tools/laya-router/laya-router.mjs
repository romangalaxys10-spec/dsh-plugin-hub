// dsh laya-router plugin — local typed-decision tools (MLX) for the harness.
//
// Laya (aac6fef/laya-mlx) answers TYPED questions about text in ~10 ms of
// inference, fully local on Apple silicon — no text generation, no cloud.
// Great for: ticket triage/routing, urgency/escalation checks, language or
// intent classification, scaled ratings. Use it instead of an LLM call when
// the question is a classification, not a generation.
//
// Tools (mirrors the laya_mcp MCP server shapes):
//   laya_choose { text, options[2..20], instruction? } -> { choice, confidence, probabilities }
//   laya_score  { text, scale[2..20], instruction? }   -> { score, legend, probabilities }
//   laya_bool   { text, instruction? }                 -> { probability_true, verdict, confidence }
//   laya_decide { text, questions[{id,type,instructions,criteria}] } -> { answers }
//   triage_ticket { text, categories? } — one-shot support-ticket triage:
//     department choice + urgency bool + severity score + security bool in ONE call.
//
// Config:
//   python?: string   default ~/.venvs/laya-mlx/bin/python
//   cliPath?: string  default ~/.dsh/laya-router/laya_cli.py
//   model?: string    default aac6fef/laya-mlx
//
// Install in a profile patch:
//   - insert:
//       - id: laya-router
//         name: '~/.dsh/profiles/web/plugins/laya-router.mjs'
import { defineTool } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const name = 'laya-router'
export const inject = ['tools']

export const Config = z.object({
  python: z.string().default(join(os.homedir(), '.venvs/laya-mlx/bin/python')),
  cliPath: z.string().default(join(os.homedir(), '.dsh/laya-router/laya_cli.py')),
  model: z.string().default('aac6fef/laya-mlx'),
})

export function apply(ctx, config) {
  const py = config.python ?? join(os.homedir(), '.venvs/laya-mlx/bin/python')
  const cliPath = config.cliPath ?? join(os.homedir(), '.dsh/laya-router/laya_cli.py')
  const model = config.model ?? 'aac6fef/laya-mlx'

  // Run one CLI job; the CLI prints a JSON object or {"error": ...} (exit 1).
  function runLaya(job) {
    const workdir = mkdtempSync(join(tmpdir(), 'laya-'))
    const jobFile = join(workdir, 'job.json')
    writeFileSync(jobFile, JSON.stringify({ model, ...job }))
    const stdout = execFileSync(py, [cliPath, jobFile], {
      timeout: 120000,
      maxBuffer: 1 << 20,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).toString()
    return JSON.parse(stdout)
  }

  ctx.tools.register(
    defineTool({
      name: 'laya_choose',
      description:
        'Route/classify text into exactly one of 2-20 categories with the LOCAL Laya model (~10 ms inference, no cloud, no generation). Use for department/intent/topic routing. Returns { choice, confidence, probabilities, latency_ms }.',
      parameters: {
        text: { type: 'string', required: true, description: 'The text to classify (ticket, email, message...)' },
        options: { type: 'array', required: true, description: '2-20 candidate labels, e.g. ["billing","technical","sales"]' },
        instruction: { type: 'string', description: 'What the choice represents' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
      },
      async execute(args) {
        return runLaya({ tool: 'choose', ...args })
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'laya_score',
      description:
        'Rate text on an ordered scale (e.g. poor/ok/great) with the LOCAL Laya model. Returns { score (0..N-1 expectation), legend, probabilities, latency_ms }.',
      parameters: {
        text: { type: 'string', required: true, description: 'The text to rate' },
        scale: { type: 'array', required: true, description: '2-20 ordered labels, e.g. ["poor","ok","great"]' },
        instruction: { type: 'string', description: 'The rating question' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
      },
      async execute(args) {
        return runLaya({ tool: 'score', ...args })
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'laya_bool',
      description:
        'Yes/no judgement about text with the LOCAL Laya model: is this urgent? a security concern? refund-related? Returns { probability_true, verdict, confidence, latency_ms }.',
      parameters: {
        text: { type: 'string', required: true, description: 'The text to judge' },
        instruction: { type: 'string', description: 'The yes/no question (default "Is this true?")' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
      },
      async execute(args) {
        return runLaya({ tool: 'bool', ...args })
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'laya_decide',
      description:
        'Batch 1-20 typed questions (choice/score/noul) about ONE text in a single LOCAL Laya call. question = { id, type: "choice"|"score"|"noul", instructions, criteria: [labels] or {false:...,true:...} }. Returns { answers, latency_ms }.',
      parameters: {
        text: { type: 'string', required: true, description: 'The input text' },
        questions: { type: 'array', required: true, description: 'List of typed question objects' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_a, v) => [{ type: 'text', text: JSON.stringify(v) }],
      },
      async execute(args) {
        return runLaya({ tool: 'decide', ...args })
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'triage_ticket',
      description:
        'One-shot support-ticket triage with the LOCAL Laya model: department routing + urgency + severity (1-5) + security-escalation flag, all in one call. Returns { department, confidence, urgent, severity, security, latency_ms }. Prefer this over an LLM call for plain routing.',
      parameters: {
        text: { type: 'string', required: true, description: 'The ticket/request text' },
        categories: { type: 'array', description: 'Department labels; default ["billing","technical","sales","account","other"]' },
      },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_a, v) => [
          {
            type: 'text',
            text: `${v.department} (conf ${(v.confidence * 100).toFixed(0)}%) · urgent=${v.urgent} · severity=${v.severity}/5 · security=${v.security} · ${v.latency_ms} ms`,
          },
        ],
      },
      async execute(args) {
        const categories = Array.isArray(args.categories) && args.categories.length >= 2
          ? args.categories
          : ['billing', 'technical', 'sales', 'account', 'other']
        const r = runLaya({
          tool: 'decide',
          text: args.text,
          questions: [
            { id: 'department', type: 'choice', instructions: 'Which department should handle this?', criteria: categories },
            { id: 'urgent', type: 'noul', instructions: 'Is this urgent (outage, money at risk, deadline today)?', criteria: { false: 'routine', true: 'urgent' } },
            { id: 'severity', type: 'score', instructions: 'How severe is the issue?', criteria: ['trivial', 'minor', 'moderate', 'major', 'critical'] },
            { id: 'security', type: 'noul', instructions: 'Does this mention a security concern (breach, leak, injection, auth bypass)?', criteria: { false: 'no', true: 'yes' } },
          ],
        })
        const a = r.answers ?? {}
        const dept = a.department ?? {}
        const urg = a.urgent ?? {}
        const sev = a.severity ?? {}
        const sec = a.security ?? {}
        return {
          department: dept.choice,
          confidence: dept.confidence,
          urgent: (urg.noul ?? 0) >= 0.5,
          severity: Math.round((sev.score ?? 0)) + 1,
          security: (sec.noul ?? 0) >= 0.5,
          latency_ms: r.latency_ms,
        }
      },
    }),
  )

  ctx.logger?.info?.(`laya-router: model=${model} python=${py} cli=${cliPath}`)
}
