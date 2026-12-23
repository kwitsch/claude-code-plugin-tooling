---
"@kwitsch/rolldown-plugin-claude-code": patch
---

`loadProject` now reports a `hooksTemplate`, `mcpTemplate`, `assets`, `hookTypes` or `files` path that cannot be used as `path-missing` or `hook-types-stale` instead of rejecting.
