---
"@kwitsch/tsdown-preset-claude-code": patch
---

`pluginConfig` now refuses an `outDir` that contains the assets folder, the hooks template or the MCP template, or lies inside the assets folder, instead of deleting it.
