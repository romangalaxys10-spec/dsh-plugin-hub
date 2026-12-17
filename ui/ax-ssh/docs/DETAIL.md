# AX SSH

Left-sidebar panel for DeepSeek Harness that turns the GUI into an SSH console for [google/ax](https://github.com/google/ax) (Agent Executor) and ordinary SSH hosts.

## What it does

- **Tasks** — list AX tasks, resume / suspend / delete, open `ax ssh` into a running sandbox.
- **Terminal** — xterm.js over a Host PTY. Targets: `ax ssh <task>`, `ssh user@host`, or a local login shell.
- **Apply** — paste `ax.io/v1alpha1` YAML and `ax apply -f -`.
- **AX** — CLI version, local cluster start/stop/status, README from github.com/google/ax.

AX CLI is expected at `~/.ax/bin/ax` (override with the `axPath` config). Plain SSH uses `~/.ssh/config` for host completion. Passwords and keys are handled by the real `ssh` / `ax ssh` process in the PTY — the plugin never stores credentials.

## First run

AX local cluster is usually down until you start it:

```bash
ax local start
```

Or press **Start local cluster** on the AX tab. `ax get tasks` fails with a deadline error until the cluster is up; that is expected.

## Limitations

- One Host, loopback GUI only; remote DSH peers cannot drive your local `ax` / `ssh`.
- Terminal is a fresh PTY per tab; it does not attach to DSH's built-in session terminals.
- AX Studio (separate app) is not embedded; this panel is the CLI console.
