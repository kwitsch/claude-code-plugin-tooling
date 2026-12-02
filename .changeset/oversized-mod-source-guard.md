---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/rolldown-plugin-claude-code": minor
"@kwitsch/claude-code-plugin-cli": minor
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: `checkMod` now reports a mod source longer than 65536 characters as a `syntax` issue instead of crashing the process in the parser, so a built mod over that size now fails the build, the CLI check and the vitest plugin.
