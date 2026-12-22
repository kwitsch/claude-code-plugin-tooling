---
"@kwitsch/claude-code-plugin-core": patch
---

`validateManifest` now reports a wrong value type of `experimental.themes` or `experimental.monitors` as `field-type`, and an `experimental.monitors` path that does not end with `.json` as `path-invalid`.
