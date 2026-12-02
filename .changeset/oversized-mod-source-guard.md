---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/rolldown-plugin-claude-code": minor
---

BREAKING: `checkMod` now reports a mod source longer than 65536 characters as a `syntax` issue instead of crashing the process in the parser, so a built mod over that size now fails the build.
