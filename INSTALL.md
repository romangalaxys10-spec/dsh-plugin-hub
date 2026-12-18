# Install

DeepSeek Harness loads two kinds of plugins. This hub has both.

- **Tools** are a single .mjs file. They register agent tools via defineTool.
  DSH finds them from cordis.patch.yml (name: points at the file).
- **UI bundles** are a folder with package.json (dsh.client), index.js, and client.js.
  They are linked into the profile's node_modules and inject sidebar / chat surfaces.

Pick GitHub or GitLab. They are mirrors.

## Clone

GitHub:

    git clone https://github.com/romangalaxys10-spec/dsh-plugin-hub.git

GitLab:

    git clone https://gitlab.com/ryzen.advanced/dsh-plugin-hub.git

    cd dsh-plugin-hub
    ./install.sh

install.sh copies tools into ~/.dsh/profiles/web/plugins/, symlinks UI packs into
~/.dsh/profiles/web/node_modules/@local/ (visual-browser as @dsh-local/dsh-visual-browser),
and prints a secret-free Cordis patch to paste.

Then restart DSH (dsh web, or quit and reopen the Desktop app) so Cordis mounts them.

## Manual install, tools

    HUB=~/.dsh-plugin-hub
    DEST=~/.dsh/profiles/web/plugins
    mkdir -p "$DEST"
    cp "$HUB"/tools/blender-bridge/blender-bridge.mjs         "$DEST/"
    cp "$HUB"/tools/laya-router/laya-router.mjs               "$DEST/"
    cp "$HUB"/tools/media-tools/media-tools.mjs               "$DEST/"
    cp "$HUB"/tools/token-budget-guard/token-budget-guard.mjs "$DEST/"
    cp "$HUB"/tools/zcode-bridge/zcode-bridge.mjs             "$DEST/"

Add the matching block from sample/cordis.patch.example.yml
to ~/.dsh/profiles/web/cordis.patch.yml.

## Manual install, UI

    HUB=~/.dsh-plugin-hub
    NM=~/.dsh/profiles/web/node_modules/@local
    mkdir -p "$NM"
    ln -sfn "$HUB/ui/zcode-sidebar"  "$NM/zcode-sidebar"
    ln -sfn "$HUB/ui/ax-ssh"         "$NM/ax-ssh"
    ln -sfn "$HUB/ui/open-skydive"   "$NM/open-skydive"
    ln -sfn "$HUB/ui/rea"            "$NM/rea"
    ln -sfn "$HUB/ui/turn-continue"  "$NM/turn-continue"
    ln -sfn "$HUB/ui/model-usage"    "$NM/model-usage"
    mkdir -p ~/.dsh/profiles/web/node_modules/@dsh-local
    ln -sfn "$HUB/ui/visual-browser" ~/.dsh/profiles/web/node_modules/@dsh-local/dsh-visual-browser

visual-browser also needs agent-browser on PATH (or ~/.local/node-v24/bin/agent-browser):

    npm i -g agent-browser
    agent-browser install

## Laya CLI

laya-router calls ~/.dsh/laya-router/laya_cli.py. That file is not in this hub
(it is a thin wrapper around the local MLX model). If you already have Laya,
keep your CLI. If not, the plugin is still safe to enable. Tools will fail
until the CLI exists.

## Token budget

token-budget-guard needs budgetTokens in the Cordis config. Example: 2000000
output-side tokens per session. The ledger lives in ~/.dsh/token-budget-ledger/.

## Restart

    # web
    pkill -f "dsh.*web" && dsh web --host 127.0.0.1 --port 3080 --no-open
    # or quit and reopen the Desktop app
