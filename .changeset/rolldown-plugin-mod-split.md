---
"@kwitsch/rolldown-plugin-claude-code": minor
---

`claudeCode` accepts `modSplit: true`, which splits a mod into `.js` chunks of its own folder with a 60000-byte target of module source each, and checks every chunk; a chunk that still renders above the 65536-character mod size limit fails the build.
