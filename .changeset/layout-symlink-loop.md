---
"@kwitsch/claude-code-plugin-core": patch
---

`validateLayout` now reports a path that runs into a symbolic link loop as `path-missing` instead of rejecting with `ELOOP`.
