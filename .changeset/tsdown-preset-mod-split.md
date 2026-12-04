---
"@kwitsch/tsdown-preset-claude-code": minor
---

`pluginConfig` accepts `modSplit: true` and forwards it to each mod build, which then splits the mod into `.js` chunks with a 60000-byte target of module source each; a chunk that still renders above the mod size limit fails the build.
