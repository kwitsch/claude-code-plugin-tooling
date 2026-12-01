---
"@kwitsch/claude-code-plugin-core": patch
"@kwitsch/rolldown-plugin-claude-code": patch
"@kwitsch/tsdown-preset-claude-code": patch
"@kwitsch/claude-code-plugin-cli": patch
"@kwitsch/vitest-plugin-claude-code-mod": patch
---

Removed the dependency on `es-module-lexer` and replaced it with `oxc-parser` for parsing JavaScript modules. The `init()` function from `es-module-lexer` is no longer needed, and the code has been updated to use `parseSync` from `oxc-parser` instead.
