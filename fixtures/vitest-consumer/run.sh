#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/../.." && pwd)
catalog() { sed -n "s/^  $1: //p" "$root/pnpm-workspace.yaml"; }

vt=$(catalog vitest)
vi=$(catalog vite)
[ -n "$vt" ] && [ -n "$vi" ] || { echo 'catalog lookup failed' >&2; exit 1; }

made=""
C=$(mktemp -d)
trap 'rm -rf "$C" "$made"' EXIT

if [ $# -ge 1 ]; then
  T=$(cd "$1" && pwd)
else
  T=$(mktemp -d)
  made=$T
  (cd "$root" && pnpm --filter "@kwitsch/vitest-plugin-claude-code-mod..." build)
  for p in core vitest-plugin-claude-code-mod; do
    (cd "$root/packages/$p" && pnpm pack --pack-destination "$T")
  done
fi

cp -r "$here/project/." "$C/"
printf '%s\n' '{"name":"vitest-consumer","private":true,"type":"module"}' > "$C/package.json"
cat > "$C/pnpm-workspace.yaml" <<EOF
overrides:
  "@kwitsch/claude-code-plugin-core": "file:$(ls "$T"/kwitsch-claude-code-plugin-core-*.tgz)"
EOF

cd "$C"
pnpm add -D "$(ls "$T"/kwitsch-vitest-plugin-claude-code-mod-*.tgz)" "vitest@$vt" "vite@$vi"
pnpm exec vitest run
