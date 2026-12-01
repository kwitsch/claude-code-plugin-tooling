---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/rolldown-plugin-claude-code": minor
"@kwitsch/tsdown-preset-claude-code": minor
"@kwitsch/claude-code-plugin-cli": minor
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

Removed the dependency on `es-module-lexer` and replaced it with `oxc-parser` for parsing JavaScript modules. The `init()` function from `es-module-lexer` is no longer needed, and the code has been updated to use `parseSync` from `oxc-parser` instead.
