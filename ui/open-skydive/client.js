window.__ModuleLoader__.load({
  id: '@local/open-skydive',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const THEMES = {
      sea: { bg: '#cfe8ff', accent: '#1f6fd6', label: 'Sky / 海蓝' },
      dusk: { bg: '#ffd9a8', accent: '#c96a12', label: 'Sunset / 日落' },
      forest: { bg: '#cfe8d2', accent: '#2c7a45', label: 'Forest / 松林' },
    };

    function useLocal(key, initial) {
      const [value, setValue] = React.useState(() => {
        try {
          const raw = window.localStorage.getItem('open-skydive:' + key);
          return raw === null ? initial : JSON.parse(raw);
        } catch {
          return initial;
        }
      });
      const set = React.useCallback((next) => {
        setValue(next);
        try {
          window.localStorage.setItem('open-skydive:' + key, JSON.stringify(next));
        } catch {}
      }, [key]);
      return [value, set];
    }

    function parseLocalCommand(text, state) {
      const s = String(text || '').trim();
      if (!s) return { error: 'empty' };
      const withdrawn = /(?:算了|等等|先别|不要|别点|取消|停一下|never ?mind|don't|cancel|stop)/i.test(s);
      const plan = [];
      const color = /红|\bred\b/i.test(s) ? 'red' : /绿|\bgreen\b/i.test(s) ? 'green' : /黄|橙|amber/i.test(s) ? 'amber' : 'blue';
      const themeMatch = /(?:sunset|日落|dusk|orange|海蓝|sky|sea|blue|森林|forest|green|松林)/i.exec(s);
      if (/reset|还原|重置/i.test(s)) plan.push({ name: 'reset' });
      if (/favou?rite|收藏|star/i.test(s)) plan.push({ name: 'favorite', on: !/un|取消|remove/i.test(s) });
      const title = s.match(/(?:title\s+(?:to\s+)?|改成|改为|写上)["“]?([^"”]{1,40})/i);
      if (title) plan.push({ name: 'type', text: title[1] });
      if (themeMatch) {
        const t = /sunset|日落|dusk|orange/i.test(themeMatch[0]) ? 'dusk'
          : /森林|forest|green|松林/i.test(themeMatch[0]) ? 'forest' : 'sea';
        plan.push({ name: 'click', target: t });
      }
      const point = /(-?\d+)\s*[,， ]\s*(-?\d+)/.exec(s);
      if (point && /圈|标注|mark|circle|highlight|click|点击/i.test(s)) {
        plan.push({ name: 'mark', x: Number(point[1]), y: Number(point[2]), color });
      }
      if (/scroll (?:down|up)|向下|向上/i.test(s)) {
        plan.push({ name: 'scroll', dy: /up|上/i.test(s) ? -380 : 380 });
      }
      if (!plan.length) return { error: 'unsupported', hint: 'try: switch to sunset / favorite / title to "Chasing light" / 圈出 500,300' };
      if (withdrawn) return { error: 'withdrawn', plan };
      return { plan };
    }

    function Poster({ state, marks }) {
      const theme = THEMES[state.selected] ?? THEMES.sea;
      return h('div', {
        style: {
          position: 'relative',
          borderRadius: 10,
          height: 168,
          background: `linear-gradient(160deg, ${theme.bg}, ${theme.accent}22)`,
          border: '1px solid var(--dsw-alias-border, rgba(127,127,127,.25))',
          overflow: 'hidden',
        },
      },
        h('div', {
          style: {
            position: 'absolute', top: 14, left: 16, right: 56,
            fontSize: 15, fontWeight: 650, color: theme.accent,
            letterSpacing: '-0.01em',
          },
        }, state.currentTitle || 'Above it all'),
        h('div', {
          style: {
            position: 'absolute', top: 38, left: 16,
            fontSize: 11, color: theme.accent, opacity: 0.75,
          },
        }, 'Moon Beat · practice canvas'),
        h('div', {
          style: {
            position: 'absolute', left: 16, bottom: 14,
            display: 'flex', gap: 8,
          },
        },
          Object.entries(THEMES).map(([id, t]) =>
            h('button', {
              key: id,
              title: t.label,
              onClick: () => {},
              style: {
                width: 22, height: 22, borderRadius: 11,
                background: t.bg,
                border: state.selected === id ? `2px solid ${t.accent}` : '1px solid rgba(0,0,0,.12)',
                cursor: 'pointer',
              },
            })),
        ),
        h('div', {
          style: {
            position: 'absolute', top: 10, right: 12,
            fontSize: 18, filter: state.favorite ? 'none' : 'grayscale(1) opacity(.4)',
          },
        }, '★'),
        ...marks.map((m, i) =>
          h('div', {
            key: i,
            style: {
              position: 'absolute',
              left: `calc(${Math.max(0, Math.min(100, m.x / 10))}% - 14px)`,
              top: `calc(${Math.max(0, Math.min(100, m.y / 10))}% - 14px)`,
              width: 28, height: 28, borderRadius: 14,
              border: `2px solid ${m.color || '#3964FE'}`,
              pointerEvents: 'none',
            },
          })),
      );
    }

    function Dock() {
      const [open, setOpen] = useLocal('open', true);
      const [state, setState] = useLocal('poster', { selected: 'sea', currentTitle: 'Above it all', favorite: false, resetVersion: 0 });
      const [marks, setMarks] = React.useState([]);
      const [cmd, setCmd] = React.useState('');
      const [parsed, setParsed] = React.useState(null);
      const [busy, setBusy] = React.useState(false);
      const [notice, setNotice] = React.useState('');

      const applyPlan = React.useCallback((plan) => {
        let next = { ...state };
        const nextMarks = [];
        for (const a of plan) {
          if (a.name === 'reset') {
            next = { selected: 'sea', currentTitle: 'Above it all', favorite: false, resetVersion: next.resetVersion + 1 };
          } else if (a.name === 'favorite') {
            next.favorite = a.on !== false;
          } else if (a.name === 'click' && THEMES[a.target]) {
            next.selected = a.target;
          } else if (a.name === 'type') {
            next.currentTitle = a.text;
          } else if (a.name === 'mark') {
            nextMarks.push(a);
          }
        }
        setState(next);
        setMarks(nextMarks);
      }, [state, setState]);

      const runCommand = React.useCallback(() => {
        const result = parseLocalCommand(cmd, state);
        setParsed(result);
        if (result.plan) applyPlan(result.plan);
      }, [cmd, state, applyPlan]);

      const callTool = React.useCallback(async (name, args) => {
        setBusy(true);
        setNotice('');
        try {
          // Prefer the host tool surface when the agent loop exposes it via window.
          if (typeof window.__DSH_INVOKE_TOOL__ === 'function') {
            const res = await window.__DSH_INVOKE_TOOL__(name, args);
            setNotice(typeof res === 'string' ? res.slice(0, 240) : 'ok');
          } else {
            setNotice('Ask the agent to call ' + name + ' — the dock cannot invoke Host tools from this page.');
          }
        } catch (e) {
          setNotice(e?.message || 'failed');
        } finally {
          setBusy(false);
        }
      }, []);

      const styles = {
        wrap: {
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          padding: '10px 12px',
          margin: '0 0 8px',
          borderRadius: 12,
          background: 'var(--dsw-alias-surface, var(--dsw-alias-bg, rgba(127,127,127,.06)))',
          border: '1px solid var(--dsw-alias-border, rgba(127,127,127,.18))',
          fontSize: 13,
          color: 'var(--dsw-alias-fg, inherit)',
        },
        head: { display: 'flex', alignItems: 'center', gap: 8 },
        title: { fontWeight: 650, letterSpacing: '-0.01em' },
        pill: {
          fontSize: 11,
          padding: '2px 8px',
          borderRadius: 999,
          background: 'var(--dsw-alias-accent-weak, rgba(57,100,254,.12))',
          color: 'var(--dsw-alias-accent, #3964FE)',
        },
        btn: {
          fontSize: 12,
          padding: '4px 10px',
          borderRadius: 8,
          border: '1px solid var(--dsw-alias-border, rgba(127,127,127,.25))',
          background: 'var(--dsw-alias-surface, transparent)',
          color: 'inherit',
          cursor: 'pointer',
        },
        input: {
          flex: 1,
          fontSize: 13,
          padding: '6px 10px',
          borderRadius: 8,
          border: '1px solid var(--dsw-alias-border, rgba(127,127,127,.25))',
          background: 'var(--dsw-alias-bg, transparent)',
          color: 'inherit',
          outline: 'none',
        },
        row: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
        hint: { fontSize: 11, opacity: 0.7 },
      };

      return h('div', { style: styles.wrap },
        h('div', { style: styles.head },
          h('span', { style: styles.title }, 'Open Skydive'),
          h('span', { style: styles.pill }, 'v0.4.0 · Full feature surface'),
          h('span', { style: { flex: 1 } }),
          h('button', { style: styles.btn, disabled: busy, onClick: () => callTool('skydive_observe', { include_ocr: true }) }, 'Observe'),
          h('button', { style: styles.btn, disabled: busy, onClick: () => callTool('skydive_doctor', {}) }, 'Doctor'),
          h('button', { style: styles.btn, onClick: () => setOpen(!open) }, open ? 'Hide canvas' : 'Canvas'),
        ),
        open && h(React.Fragment, null,
          h(Poster, { state, marks }),
          h('div', { style: styles.row },
            h('button', { style: styles.btn, onClick: () => applyPlan([{ name: 'click', target: 'sea' }]) }, 'Sky'),
            h('button', { style: styles.btn, onClick: () => applyPlan([{ name: 'click', target: 'dusk' }]) }, 'Sunset'),
            h('button', { style: styles.btn, onClick: () => applyPlan([{ name: 'click', target: 'forest' }]) }, 'Forest'),
            h('button', { style: styles.btn, onClick: () => applyPlan([{ name: 'favorite', on: !state.favorite }]) }, state.favorite ? '★ Favorite' : '☆ Favorite'),
            h('button', { style: styles.btn, onClick: () => applyPlan([{ name: 'reset' }]) }, 'Reset'),
          ),
          h('div', { style: styles.row },
            h('input', {
              style: styles.input,
              value: cmd,
              placeholder: 'Make the poster butter yellow, move the date to August 24… or 圈出 500,500',
              onChange: (e) => setCmd(e.target.value),
              onKeyDown: (e) => { if (e.key === 'Enter') runCommand(); },
            }),
            h('button', { style: styles.btn, onClick: runCommand }, 'Parse'),
          ),
          parsed && h('div', { style: styles.hint },
            parsed.error
              ? 'Local parser: ' + parsed.error + (parsed.hint ? ' — ' + parsed.hint : '')
              : 'Plan: ' + parsed.plan.map((a) => a.name + (a.target ? ':' + a.target : '')).join(' → ') + '. Use skydive_act for the real desktop.',
          ),
          notice && h('div', { style: styles.hint }, notice),
          h('div', { style: styles.hint },
            'Tools: skydive_observe · locate · decide · annotate · act · stop · plan · goal_check · command · transcribe · voice_intent · doctor · status · connect · canvas · config. Live clicks require approval. Esc ×2 exits desktop control in the Open Skydive app.',
          ),
        ),
      );
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'open-skydive',
          order: 20,
        }, Dock));
      },
    };
  },
});
