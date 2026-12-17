/**
 * Browser half of the REA bundle.
 *
 * Registers the left-sidebar REA entry and the matching `main` console.
 * The console prepares an investigation prompt and hands it to a new
 * Session through `uiWorkspace.startSession`. REA work itself runs on
 * the Host through `mcp__rea__*` tools mounted by the bundle's MCP row.
 */
window.__ModuleLoader__.load({
  id: '@local/rea',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'rea.console'
    const PANEL_ID = 'rea'

    const KINDS = ['app', 'binary', 'website', 'dotnet', 'android', 'firmware', 'other']

    const en = {
      panel: 'REA',
      title: 'REA',
      subtitle: 'Reverse Engineer Anything',
      tagline:
        'See a feature you like. Understand how it works, down to the binary level. '
        + 'REA inspects local targets and returns evidence the agent can use to explain or rebuild the behavior.',
      startTitle: 'New investigation',
      targetLabel: 'Target path or URL',
      targetPlaceholder: '/Applications/Notes.app, ~/bins/demo, or https://example.com',
      kindLabel: 'What are you analyzing?',
      kindApp: 'App / Electron',
      kindBinary: 'Native binary',
      kindWebsite: 'Website',
      kindDotnet: '.NET assembly',
      kindAndroid: 'Android',
      kindFirmware: 'Firmware',
      kindOther: 'Other',
      goalLabel: 'What do you want to understand?',
      goalPlaceholder: 'Understand how search works, show the evidence, and build a similar feature.',
      start: 'Start investigation',
      startHint: 'Opens a new session with a REA prompt. Send it to run the analysis.',
      needTarget: 'Add a target path or URL first.',
      examples: 'Example investigations',
      example1: 'Understand how search works in the Notes app, show the evidence, and build a similar feature.',
      example2: 'Trace how this Electron app writes to the clipboard, from the renderer through IPC.',
      example3: 'Recover the routine at the entry point and compare it to my C reconstruction.',
      how: 'How it works',
      how1: 'Pick a local target and the question you care about.',
      how2: 'REA opens a session. The agent calls mcp__rea__* tools on your machine.',
      how3: 'Findings come with evidence, limitations, and unknowns — not a guess.',
      mcpTitle: 'REA MCP tools',
      mcpBody:
        'The agent calls REA as mcp__rea__* tools. First use may download rea-agents and start a local '
        + 'analysis engine (Hopper, Ghidra, IDA, or Kuna) if one is configured. Static JavaScript and .NET '
        + 'inspection need no native engine. Edit the command in Plugins → REA MCP if you installed REA elsewhere.',
      lawful: 'Analyze only software you own or are authorized to examine.',
      back: 'Back to chat',
      copy: 'Copy prompt',
      copied: 'Copied',
      copyFailed: 'Copy failed',
      docs: 'rea.tools',
      defaultGoalApp: 'Explain how the main user-facing feature works, with evidence, and list what remains unknown.',
      defaultGoalBinary: 'Recover the purpose of the key routines, with pseudocode or assembly evidence.',
      defaultGoalWebsite: 'Trace how the page produces the behavior I care about, including network and storage.',
      defaultGoalDotnet: 'List assemblies, types, and the method that implements the feature I named.',
      defaultGoalAndroid: 'Identify the component that implements the feature and the evidence for that claim.',
      defaultGoalFirmware: 'Identify the image layout and the code that implements the feature I named.',
      defaultGoalOther: 'Inspect the target and explain how the named feature works, with evidence.',
    }

    const zh = {
      panel: 'REA 逆向',
      title: 'REA',
      subtitle: '逆向工程任意目标',
      tagline:
        '看到一个想要的特性，就把它弄明白，直到二进制层。REA 在本地检查目标，'
        + '并把证据交给智能体去解释或重建行为。',
      startTitle: '新建调查',
      targetLabel: '目标路径或 URL',
      targetPlaceholder: '/Applications/Notes.app、~/bins/demo 或 https://example.com',
      kindLabel: '你要分析什么？',
      kindApp: '应用 / Electron',
      kindBinary: '原生二进制',
      kindWebsite: '网站',
      kindDotnet: '.NET 程序集',
      kindAndroid: 'Android',
      kindFirmware: '固件',
      kindOther: '其他',
      goalLabel: '你想弄清楚什么？',
      goalPlaceholder: '理解搜索是怎么实现的，给出证据，并做一个类似的功能。',
      start: '开始调查',
      startHint: '会打开一个带 REA 提示的新会话。发送该提示即开始分析。',
      needTarget: '请先填写目标路径或 URL。',
      examples: '示例调查',
      example1: '理解备忘录应用的搜索是怎么实现的，给出证据，并做一个类似的功能。',
      example2: '追踪这个 Electron 应用如何写剪贴板，从渲染进程到 IPC。',
      example3: '恢复入口处的例程，并与我的 C 重建比较。',
      how: '工作方式',
      how1: '选择本地目标和你在意的问题。',
      how2: 'REA 打开一个会话。智能体在本机调用 mcp__rea__* 工具。',
      how3: '结论附带证据、限制和未知项，而不是猜测。',
      mcpTitle: 'REA MCP 工具',
      mcpBody:
        '智能体通过 mcp__rea__* 调用 REA。首次使用可能下载 rea-agents，并启动已配置的本地分析引擎'
        + '（Hopper、Ghidra、IDA 或 Kuna）。静态 JavaScript 与 .NET 检查无需原生引擎。'
        + '如果 REA 安装在其他位置，可在 插件 → REA MCP 修改命令。',
      lawful: '只分析你拥有或被授权检查的软件。',
      back: '返回对话',
      copy: '复制提示',
      copied: '已复制',
      copyFailed: '复制失败',
      docs: 'rea.tools',
      defaultGoalApp: '解释主要用户特性是如何实现的，附证据，并列出仍未知的部分。',
      defaultGoalBinary: '恢复关键例程的用途，附伪代码或汇编证据。',
      defaultGoalWebsite: '追踪页面如何产生我在意的行为，包括网络与存储。',
      defaultGoalDotnet: '列出程序集、类型，以及实现我所命名特性的方法。',
      defaultGoalAndroid: '找出实现该特性的组件，并给出支持这一判断的证据。',
      defaultGoalFirmware: '识别镜像布局，以及实现我所命名特性的代码。',
      defaultGoalOther: '检查目标并解释所命名特性如何工作，附证据。',
    }

    const dictionaries = { en, zh }

    const KIND_KEY = {
      app: 'kindApp',
      binary: 'kindBinary',
      website: 'kindWebsite',
      dotnet: 'kindDotnet',
      android: 'kindAndroid',
      firmware: 'kindFirmware',
      other: 'kindOther',
    }

    const DEFAULT_GOAL_KEY = {
      app: 'defaultGoalApp',
      binary: 'defaultGoalBinary',
      website: 'defaultGoalWebsite',
      dotnet: 'defaultGoalDotnet',
      android: 'defaultGoalAndroid',
      firmware: 'defaultGoalFirmware',
      other: 'defaultGoalOther',
    }

    const css = `
.rea-page{display:flex;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-size:14px;line-height:1.6}
.rea-scroll{flex:1;min-height:0;overflow:auto;scrollbar-gutter:stable;--dsh-scrollbar-width:9px;--dsh-scrollbar-thumb-border:2px}
.rea-content{max-width:calc(880px + 2 * clamp(24px,4vw,48px));margin:0 auto;padding:0 clamp(24px,4vw,48px) 48px;display:flex;flex-direction:column;box-sizing:border-box;min-height:100%}
.rea-heading{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;padding-top:28px;margin-bottom:20px}
.rea-heading h1{flex:0 1 auto;min-width:0;margin:0;font-size:20px;line-height:28px;font-weight:500}
.rea-brand-row{display:flex;align-items:center;gap:10px;min-width:0}
.rea-brand-mark{flex:none;display:block;color:var(--dsw-alias-brand-primary)}
.rea-back{height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;cursor:pointer}
.rea-back:hover{background:var(--dsw-alias-bg-layer-2)}
.rea-back:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.rea-sub{margin:0 0 6px;font-size:13px;line-height:20px;color:var(--dsw-alias-brand-primary);font-weight:500}
.rea-tagline{margin:0 0 24px;max-width:64ch;color:var(--dsw-alias-label-secondary)}
.rea-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:20px;margin-bottom:20px}
.rea-card h2{margin:0 0 14px;font-size:15px;line-height:22px;font-weight:500}
.rea-field{display:grid;gap:6px;margin-bottom:16px}
.rea-field label{font-size:13px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.rea-input,.rea-textarea{width:100%;box-sizing:border-box;padding:8px 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:22px}
.rea-input::placeholder,.rea-textarea::placeholder{color:var(--dsw-alias-label-secondary)}
.rea-input:focus-visible,.rea-textarea:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px;border-color:var(--dsw-alias-brand-primary)}
.rea-textarea{min-height:72px;resize:vertical}
.rea-chips{display:flex;flex-wrap:wrap;gap:8px}
.rea-chip{height:30px;padding:0 12px;border-radius:15px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px;line-height:18px;cursor:pointer}
.rea-chip:hover{background:var(--dsw-alias-bg-layer-2)}
.rea-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.rea-chip[data-on='true']{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}
.rea-actions{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-top:4px}
.rea-primary{height:36px;padding:0 16px;border-radius:8px;border:0;background:var(--dsw-alias-brand-primary);color:#fff;font-size:14px;line-height:20px;font-weight:500;cursor:pointer}
.rea-primary:hover{filter:brightness(1.06)}
.rea-primary:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.rea-primary:disabled{opacity:.5;cursor:not-allowed}
.rea-ghost{height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:transparent;color:var(--dsw-alias-label-primary);font-size:13px;cursor:pointer}
.rea-ghost:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.rea-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.rea-warn{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-state-warn-primary)}
.rea-examples{display:grid;gap:8px}
.rea-example{width:100%;text-align:left;padding:10px 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;cursor:pointer}
.rea-example:hover{background:var(--dsw-alias-bg-layer-2)}
.rea-example:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.rea-steps{margin:0;padding:0;list-style:none;display:grid;gap:10px}
.rea-steps li{display:flex;gap:10px;align-items:flex-start}
.rea-step-n{flex:none;width:22px;height:22px;border-radius:11px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:12px;line-height:22px;text-align:center;font-weight:500}
.rea-foot{margin-top:auto;padding-top:8px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.rea-foot a{color:var(--dsw-alias-brand-primary);text-decoration:none}
.rea-foot a:hover{text-decoration:underline}
@media (max-width:767px){.rea-content{padding-inline:20px}}
`

    function kindLabel(t, kind) {
      const key = KIND_KEY[kind]
      return key ? t(key) : kind
    }

    function buildPrompt(t, target, kind, goal) {
      const question = (goal || '').trim() || t(DEFAULT_GOAL_KEY[kind] || 'defaultGoalOther')
      return [
        'Use REA to investigate this target.',
        '',
        'Target: ' + target.trim(),
        'Kind: ' + kindLabel(t, kind),
        'Goal: ' + question,
        '',
        'Prefer the REA MCP tools (names starting with mcp__rea__). Open a session with binary_session or the matching inventory/producer tool before deep analysis. Keep evidence with each finding, list unknowns separately, and do not invent decompilation, symbols, or behavior you did not observe.',
        '',
        'Analyze only software you own or are authorized to examine.',
      ].join('\n')
    }

    function ReaMark({ size }) {
      return h('svg', {
        className: 'rea-brand-mark',
        width: size,
        height: size,
        viewBox: '0 0 36 36',
        fill: 'none',
        'aria-hidden': true,
      },
        h('rect', { x: 6, y: 6, width: 16, height: 16, rx: 4, stroke: 'currentColor', strokeWidth: 2.4 }),
        h('path', {
          d: 'M11 6V3M17 6V3M11 25v-3M17 25v-3M6 11H3M6 17H3M25 11h-3M25 17h-3',
          stroke: 'currentColor',
          strokeWidth: 2.2,
          strokeLinecap: 'round',
        }),
        h('circle', { cx: 14, cy: 14, r: 2.4, fill: 'currentColor' }),
        h('circle', { cx: 23.5, cy: 23.5, r: 7, stroke: 'currentColor', strokeWidth: 2.4 }),
        h('path', { d: 'M28.6 28.6 32.4 32.4', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' }),
      )
    }

    /** Decorative sidebar glyph; the row owns the accessible name. */
    function ReaIcon({ size }) {
      return h(ReaMark, { size: size || 18 })
    }

    /**
     * REA console: investigation form, examples, and MCP notes.
     * @param {object} props - main-slot runtime props, locale, and injected actions.
     */
    function ReaPage(props) {
      const { t, onStart, onBack } = props
      const [target, setTarget] = React.useState('')
      const [kind, setKind] = React.useState('app')
      const [goal, setGoal] = React.useState('')
      const [copyState, setCopyState] = React.useState('idle')
      const [touched, setTouched] = React.useState(false)
      const targetRef = React.useRef(null)
      const copyTimer = React.useRef(null)

      React.useEffect(() => () => {
        if (copyTimer.current !== null) window.clearTimeout(copyTimer.current)
      }, [])

      const trimmedTarget = target.trim()
      const canStart = trimmedTarget.length > 0
      const prompt = canStart ? buildPrompt(t, trimmedTarget, kind, goal) : ''

      const start = () => {
        setTouched(true)
        if (!canStart) {
          if (targetRef.current) targetRef.current.focus()
          return
        }
        onStart(prompt)
      }

      const flashCopy = (next) => {
        setCopyState(next)
        if (copyTimer.current !== null) window.clearTimeout(copyTimer.current)
        copyTimer.current = window.setTimeout(() => setCopyState('idle'), 1600)
      }

      const copyPrompt = () => {
        setTouched(true)
        if (!canStart) {
          if (targetRef.current) targetRef.current.focus()
          return
        }
        if (typeof navigator === 'undefined' || !navigator.clipboard) {
          flashCopy('failed')
          return
        }
        navigator.clipboard.writeText(prompt).then(
          () => flashCopy('copied'),
          () => flashCopy('failed'),
        )
      }

      return h('div', { className: 'rea-page' },
        h('style', null, css),
        h('div', { className: 'rea-scroll' },
          h('div', { className: 'rea-content' },
            h('header', { className: 'rea-heading' },
              h('h1', null,
                h('span', { className: 'rea-brand-row' },
                  h(ReaMark, { size: 22 }),
                  t('title'),
                ),
              ),
              h('button', { type: 'button', className: 'rea-back', onClick: onBack }, t('back')),
            ),
            h('p', { className: 'rea-sub' }, t('subtitle')),
            h('p', { className: 'rea-tagline' }, t('tagline')),
            h('section', { className: 'rea-card', 'aria-labelledby': 'rea-start-heading' },
              h('h2', { id: 'rea-start-heading' }, t('startTitle')),
              h('div', { className: 'rea-field' },
                h('label', { htmlFor: 'rea-target' }, t('targetLabel')),
                h('input', {
                  id: 'rea-target',
                  ref: targetRef,
                  className: 'rea-input',
                  type: 'text',
                  value: target,
                  placeholder: t('targetPlaceholder'),
                  onChange: (event) => { setTarget(event.target.value); setTouched(false) },
                  onKeyDown: (event) => { if (event.key === 'Enter') start() },
                  spellCheck: false,
                  'aria-invalid': touched && !canStart ? true : undefined,
                  'aria-describedby': touched && !canStart ? 'rea-target-error' : undefined,
                }),
                touched && !canStart
                  ? h('p', { id: 'rea-target-error', className: 'rea-warn', role: 'alert' }, t('needTarget'))
                  : null,
              ),
              h('div', { className: 'rea-field' },
                h('span', { id: 'rea-kind-label' }, t('kindLabel')),
                h('div', { className: 'rea-chips', role: 'group', 'aria-labelledby': 'rea-kind-label' },
                  KINDS.map((item) => h('button', {
                    key: item,
                    type: 'button',
                    className: 'rea-chip',
                    'aria-pressed': kind === item,
                    'data-on': kind === item ? 'true' : 'false',
                    onClick: () => setKind(item),
                  }, kindLabel(t, item))),
                ),
              ),
              h('div', { className: 'rea-field' },
                h('label', { htmlFor: 'rea-goal' }, t('goalLabel')),
                h('textarea', {
                  id: 'rea-goal',
                  className: 'rea-textarea',
                  value: goal,
                  placeholder: t('goalPlaceholder'),
                  onChange: (event) => setGoal(event.target.value),
                }),
              ),
              h('div', { className: 'rea-actions' },
                h('button', {
                  type: 'button',
                  className: 'rea-primary',
                  onClick: start,
                }, t('start')),
                h('button', {
                  type: 'button',
                  className: 'rea-ghost',
                  onClick: copyPrompt,
                }, copyState === 'copied' ? t('copied') : copyState === 'failed' ? t('copyFailed') : t('copy')),
              ),
              h('p', { className: 'rea-hint', 'aria-live': 'polite' },
                touched && !canStart ? t('needTarget') : t('startHint'),
              ),
            ),
            h('section', { className: 'rea-card', 'aria-labelledby': 'rea-examples-heading' },
              h('h2', { id: 'rea-examples-heading' }, t('examples')),
              h('div', { className: 'rea-examples' },
                ['example1', 'example2', 'example3'].map((key) => h('button', {
                  key,
                  type: 'button',
                  className: 'rea-example',
                  onClick: () => { setGoal(t(key)); setTouched(false) },
                }, t(key))),
              ),
            ),
            h('section', { className: 'rea-card', 'aria-labelledby': 'rea-how-heading' },
              h('h2', { id: 'rea-how-heading' }, t('how')),
              h('ol', { className: 'rea-steps' },
                ['how1', 'how2', 'how3'].map((key, index) => h('li', { key },
                  h('span', { className: 'rea-step-n', 'aria-hidden': true }, String(index + 1)),
                  h('span', null, t(key)),
                )),
              ),
            ),
            h('section', { className: 'rea-card', 'aria-labelledby': 'rea-mcp-heading' },
              h('h2', { id: 'rea-mcp-heading' }, t('mcpTitle')),
              h('p', { style: { margin: 0, color: 'var(--dsw-alias-label-secondary)' } }, t('mcpBody')),
            ),
            h('p', { className: 'rea-foot' },
              t('lawful'),
              ' · ',
              h('a', { href: 'https://rea.tools/', target: '_blank', rel: 'noreferrer noopener' }, t('docs')),
            ),
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'locale', 'layout', 'uiWorkspace'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, dictionaries), 'rea: dictionaries')
        const t = ctx.locale.bind(NS)

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 8,
          locale: NS,
          label: () => t('panel'),
        }, ReaIcon))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({
            onStart(prompt) {
              ctx.uiWorkspace.startSession(undefined, { prompt, whenDraftExists: 'replace' })
            },
            onBack() {
              ctx.layout.selectPanel(null)
            },
          }),
        }, ReaPage))
      },
    }
  },
})
