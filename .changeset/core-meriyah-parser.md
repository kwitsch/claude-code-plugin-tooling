---
"@kwitsch/claude-code-plugin-core": minor
"@kwitsch/rolldown-plugin-claude-code": minor
"@kwitsch/tsdown-preset-claude-code": minor
"@kwitsch/claude-code-plugin-cli": minor
"@kwitsch/vitest-plugin-claude-code-mod": minor
---

BREAKING: `checkMod` and `freeNames` parse with the pure-JavaScript `meriyah` instead of the native `oxc-parser` and read JavaScript only: a TypeScript source (a `.ts` name, types, enums, namespaces) is reported as `cannot be read as an ES module`. `claudeCodeMod` therefore checks a TypeScript mod after Vite has transpiled it, so the line of a message is a line of the transpiled JavaScript. The size and nesting limits are unchanged.
