# AX SSH

Left-sidebar **AX SSH** panel for DeepSeek Harness.

## First 60 seconds

1. Refresh this GUI (Cmd+R) so the sidebar picks up the panel.
2. Click **AX SSH** in the left sidebar.
3. Click **Local shell** — a real terminal on this Mac. That is the it-works moment.
4. To SSH somewhere: type a host (autocomplete from ~/.ssh/config) and press **Connect**.
   Password and key prompts appear in the terminal. Nothing is stored by the plugin.

## AX tasks

Tasks and ax ssh <task> need a running AX cluster.

- If Tasks says cluster isn't running, that is normal on a Mac without Docker/OrbStack/Colima.
- Click **Start local cluster** (opens Terminal and runs ax local start), or start Docker Desktop first.
- Plain SSH does **not** need the cluster.

## Tabs

| Tab | Use it for |
|---|---|
| Tasks | List AX tasks; resume / suspend / delete; SSH into a task |
| Terminal | ax ssh, plain ssh, local shell |
| Apply | Paste ax.io/v1alpha1 YAML and ax apply |
| AX | Version, cluster start/stop, README from github.com/google/ax |

Default CLI: ~/.ax/bin/ax. Override axPath / sshPath in the bundle config if needed.
Installed as @local/ax-ssh in the web profile.
