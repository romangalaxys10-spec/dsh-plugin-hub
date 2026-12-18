#!/usr/bin/env bash
# Rommark's DSH Plugins Hub -- copy tools, link UI.
set -euo pipefail

HUB="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST="${HOME}/.dsh/profiles/web/plugins"
NM="${HOME}/.dsh/profiles/web/node_modules/@local"
NM2="${HOME}/.dsh/profiles/web/node_modules/@dsh-local"

echo "==> Hub: $HUB"
echo "==> Tools dest: $DEST"

mkdir -p "$DEST" "$NM" "$NM2"

for f in blender-bridge laya-router media-tools token-budget-guard zcode-bridge; do
  cp "$HUB/tools/$f/$f.mjs" "$DEST/"
  echo "    copied $f.mjs"
done

link() {
  local src=$1 dst=$2 name=$3
  rm -rf "$dst"
  ln -sfn "$src" "$dst"
  echo "    linked $name"
}

link "$HUB/ui/zcode-sidebar"   "$NM/zcode-sidebar"   zcode-sidebar
link "$HUB/ui/ax-ssh"          "$NM/ax-ssh"          ax-ssh
link "$HUB/ui/open-skydive"    "$NM/open-skydive"    open-skydive
link "$HUB/ui/rea"             "$NM/rea"             rea
link "$HUB/ui/turn-continue"   "$NM/turn-continue"   turn-continue
link "$HUB/ui/model-usage"     "$NM/model-usage"     model-usage
link "$HUB/ui/visual-browser"  "$NM2/dsh-visual-browser" visual-browser

echo
echo "==> Copy the blocks you want from sample/cordis.patch.example.yml"
echo "    into ~/.dsh/profiles/web/cordis.patch.yml"
echo
echo "==> Restart DSH so Cordis mounts them."
echo '    web:   pkill -f dsh.*web && dsh web --host 127.0.0.1 --port 3080 --no-open'
echo "    desktop: quit and reopen DeepSeek Harness"
echo
echo "==> Prefer GitHub: https://github.com/romangalaxys10-spec/dsh-plugin-hub"
echo "==> Prefer GitLab: https://gitlab.com/ryzen.advanced/dsh-plugin-hub"
