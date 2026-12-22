---
"@kwitsch/tsdown-preset-claude-code": patch
---

`pluginConfig` now refuses an `outDir` that holds a configured `files` source even when that source is missing or cannot be read, instead of deleting the folder.
