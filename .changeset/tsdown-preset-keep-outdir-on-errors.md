---
"@kwitsch/tsdown-preset-claude-code": patch
---

`pluginConfig` now rejects with the list of problems when the project has an error, before it removes `outDir`, instead of failing only during the build.
