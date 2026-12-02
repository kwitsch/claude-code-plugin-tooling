---
"@kwitsch/claude-code-plugin-core": patch
---

`checkMod` now reports a mod source longer than 65536 characters as a `syntax` issue instead of crashing the process in the parser.
