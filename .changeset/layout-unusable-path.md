---
"@kwitsch/claude-code-plugin-core": patch
---

`validateLayout` now reports a manifest path that is too long or contains a null byte as `path-missing` instead of rejecting.
