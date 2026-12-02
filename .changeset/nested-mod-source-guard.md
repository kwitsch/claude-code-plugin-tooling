---
"@kwitsch/claude-code-plugin-core": patch
"@kwitsch/rolldown-plugin-claude-code": patch
"@kwitsch/claude-code-plugin-cli": patch
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

`checkMod` now reports a mod source nested deeper than 128 brackets, parens or braces as a `syntax` issue instead of crashing the process in the parser.
