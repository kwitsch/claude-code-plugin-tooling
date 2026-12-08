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

one() { # one <glob>: print the single matching tarball or fail naming it
  local m=("$T"/$1)
  [ ${#m[@]} -eq 1 ] && [ -e "${m[0]}" ] || { echo "expected exactly one $1 in $T, found: ${m[*]}" >&2; exit 1; }
  printf '%s' "${m[0]}"
}
core_tgz=$(one 'kwitsch-claude-code-plugin-core-*.tgz')
plugin_tgz=$(one 'kwitsch-vitest-plugin-claude-code-mod-*.tgz')

cp -r "$here/project/." "$C/"
printf '%s\n' '{"name":"vitest-consumer","private":true,"type":"module"}' > "$C/package.json"
cat > "$C/pnpm-workspace.yaml" <<EOF
overrides:
  "@kwitsch/claude-code-plugin-core": "file:$core_tgz"
EOF

cd "$C"
ts=$(catalog typescript)
[ -n "$ts" ] || { echo 'catalog lookup failed' >&2; exit 1; }
mkdir -p .claude-plugin/types/claude-code
cp "$root/types/claude-code.d.ts" .claude-plugin/types/claude-code/index.d.ts
printf '%s\n' '{"compilerOptions":{"module":"nodenext","strict":true,"noEmit":true,"skipLibCheck":true,"types":[]},"include":["src/typed.ts",".claude-plugin/types/claude-code/index.d.ts"]}' > tsconfig.json
pnpm add -D "$plugin_tgz" "vitest@$vt" "vite@$vi" "typescript@$ts"
pnpm exec vitest run
pnpm exec tsc -p .
