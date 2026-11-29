#!/usr/bin/env bash
f=$(jq -r '.tool_input.file_path // empty')
case "$f" in
  */fixtures/*/expected/* | */pnpm-lock.yaml)
    echo "Blocked: $f is generated. Use the refresh-goldens skill for goldens or pnpm install for the lockfile." >&2
    exit 2
    ;;
esac
